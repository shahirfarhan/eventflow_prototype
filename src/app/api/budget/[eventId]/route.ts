import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

/**
 * PUT /api/budget/:eventId   { total: number | null, categories: [{ name, planned }] }
 * The planner sets the event's total budget and how much is planned per category.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId || session.user.role !== "ORGANIZER") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { eventId } = await params
  const event = await prisma.event.findFirst({ where: { id: eventId, organizerId: userId }, select: { id: true } })
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 })

  const body = await req.json().catch(() => null)
  const total = body?.total === null || body?.total === "" || body?.total === undefined ? null : Number(body.total)
  if (total !== null && (!Number.isFinite(total) || total < 0 || total > 100_000_000)) {
    return NextResponse.json({ error: "Enter a valid total budget" }, { status: 400 })
  }

  const raw: unknown[] = Array.isArray(body?.categories) ? body.categories.slice(0, 50) : []
  const categories = new Map<string, number>()
  for (const c of raw as Array<{ name?: unknown; planned?: unknown }>) {
    const name = typeof c?.name === "string" ? c.name.trim().slice(0, 60) : ""
    const planned = Number(c?.planned ?? 0)
    if (!name) continue
    if (!Number.isFinite(planned) || planned < 0 || planned > 100_000_000) {
      return NextResponse.json({ error: `Enter a valid amount for ${name}` }, { status: 400 })
    }
    categories.set(name, Math.round(planned * 100) / 100)
  }

  await prisma.$transaction([
    prisma.event.update({
      where: { id: eventId },
      // Whole ringgit, so it works whatever number type Event.budget uses.
      // 0 = "not set" (the event page already hides a budget of 0)
      data: { budget: total === null ? 0 : Math.round(total) },
    }),
    // Categories set to 0 are removed; the rest are created or updated
    prisma.budgetCategory.deleteMany({
      where: { eventId, name: { notIn: [...categories].filter(([, p]) => p > 0).map(([n]) => n) } },
    }),
    ...[...categories]
      .filter(([, planned]) => planned > 0)
      .map(([name, planned], i) =>
        prisma.budgetCategory.upsert({
          where: { eventId_name: { eventId, name } },
          create: { eventId, name, planned, sortOrder: i },
          update: { planned, sortOrder: i },
        })
      ),
  ])

  revalidatePath("/dashboard")
  return NextResponse.json({ ok: true })
}

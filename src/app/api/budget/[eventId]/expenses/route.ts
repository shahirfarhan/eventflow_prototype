import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

/**
 * POST /api/budget/:eventId/expenses   { name, category, amount, receiptUrl? }
 * The planner records something they paid for themselves (not booked on Gaffers).
 */
export async function POST(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId || session.user.role !== "ORGANIZER") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { eventId } = await params
  const event = await prisma.event.findFirst({ where: { id: eventId, organizerId: userId }, select: { id: true } })
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 })

  const body = await req.json().catch(() => null)
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : ""
  const category = typeof body?.category === "string" ? body.category.trim().slice(0, 60) : ""
  const amount = Number(body?.amount)
  const receiptUrl = typeof body?.receiptUrl === "string" ? body.receiptUrl.trim() : ""
  const validReceipt = !receiptUrl || ((/^https?:\/\//i.test(receiptUrl) || receiptUrl.startsWith("/")) && receiptUrl.length <= 2000)

  if (!name || !category) return NextResponse.json({ error: "Please add a name and category" }, { status: 400 })
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
    return NextResponse.json({ error: "Enter a valid amount" }, { status: 400 })
  }
  if (!validReceipt) return NextResponse.json({ error: "Invalid receipt" }, { status: 400 })

  const expense = await prisma.budgetExpense.create({
    data: {
      eventId,
      name,
      category,
      amount: Math.round(amount * 100) / 100,
      receiptUrl: receiptUrl || null,
    },
  })

  revalidatePath("/dashboard")
  return NextResponse.json({ ok: true, expense }, { status: 201 })
}

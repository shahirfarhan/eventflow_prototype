import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { notifyAdmin, preview } from "@/lib/admin-notify"

/**
 * POST /api/bookings/:bookingId/review   { rating: 1-5, comment?: string }
 * The planner reviews the vendor once the booking is COMPLETED.
 * One review per booking; sending again updates it.
 */
export async function POST(req: Request, { params }: { params: Promise<{ bookingId: string }> }) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { bookingId } = await params

  const body = await req.json().catch(() => null)
  const rating = Number(body?.rating)
  const comment = typeof body?.comment === "string" ? body.comment.trim().slice(0, 1000) : ""
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: "Please choose a rating from 1 to 5 stars" }, { status: 400 })
  }

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      status: true,
      vendorId: true,
      organizerId: true,
      event: { select: { organizerId: true, organizer: { select: { name: true } } } },
      vendor: { select: { id: true, userId: true, businessName: true } },
      service: { select: { name: true } },
    },
  })
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 })

  const plannerId = booking.event?.organizerId ?? booking.organizerId
  if (plannerId !== userId) {
    return NextResponse.json({ error: "Only the planner can review this booking" }, { status: 403 })
  }
  if (booking.status !== "COMPLETED") {
    return NextResponse.json(
      { error: "You can review the vendor once the booking is completed" },
      { status: 400 }
    )
  }

  const existing = await prisma.review.findUnique({ where: { bookingId }, select: { id: true } })

  const review = await prisma.review.upsert({
    where: { bookingId },
    create: {
      bookingId,
      vendorId: booking.vendorId,
      authorId: userId,
      rating,
      comment: comment || null,
    },
    update: { rating, comment: comment || null },
    select: { id: true, rating: true, comment: true },
  })

  // Keep the vendor's average rating (shown on their page and cards) up to date
  try {
    const agg = await prisma.review.aggregate({
      where: { vendorId: booking.vendorId },
      _avg: { rating: true },
    })
    await prisma.vendorProfile.update({
      where: { id: booking.vendorId },
      data: { rating: Number((agg._avg.rating ?? 0).toFixed(2)) },
    })
  } catch (e) {
    console.error("[REVIEW_RATING]", e)
  }

  // Tell the vendor (bell) and the Gaffers team (email) about new reviews only
  if (!existing) {
    const planner = booking.event?.organizer?.name ?? "A planner"
    try {
      if (booking.vendor?.userId) {
        await prisma.notification.create({
          data: {
            userId: booking.vendor.userId,
            bookingId,
            type: "REVIEW_RECEIVED",
            title: `New ${rating}-star review`,
            message: `${planner} reviewed ${booking.service?.name ?? "your service"}${comment ? `: "${preview(comment, 120)}"` : "."}`,
          },
        })
      }
    } catch (e) {
      console.error("[REVIEW_NOTIFY]", e)
    }

    notifyAdmin({
      subject: `New review: ${rating}★ for ${booking.vendor?.businessName ?? "vendor"}`,
      fields: [
        ["Vendor", booking.vendor?.businessName],
        ["Planner", planner],
        ["Service", booking.service?.name],
        ["Rating", `${rating} / 5`],
        ["Comment", comment],
      ],
      link: booking.vendor?.id ? `/vendors/${booking.vendor.id}` : undefined,
    })
  }

  revalidatePath("/dashboard/bookings")
  if (booking.vendor?.id) revalidatePath(`/vendors/${booking.vendor.id}`)
  return NextResponse.json({ ok: true, review })
}

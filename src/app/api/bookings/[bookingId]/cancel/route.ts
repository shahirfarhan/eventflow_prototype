import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { notifyCancelled } from "@/lib/booking-notify"
import { notifyAdmin } from "@/lib/admin-notify"

/**
 * POST /api/bookings/:bookingId/cancel   { reason?: string }
 * The vendor OR the planner cancels a booking, even after it was accepted or paid.
 * Not allowed once it's completed, declined or already cancelled.
 */
const CANCELLABLE = ["PENDING", "ACCEPTED", "PAYMENT_PENDING", "PAID"]

export async function POST(req: Request, { params }: { params: Promise<{ bookingId: string }> }) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { bookingId } = await params
  const body = await req.json().catch(() => null)
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : ""

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      status: true,
      price: true,
      organizerId: true,
      event: { select: { title: true, organizerId: true, organizer: { select: { name: true } } } },
      vendor: { select: { userId: true, businessName: true } },
      service: { select: { name: true } },
    },
  })
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 })

  const isVendor = booking.vendor?.userId === userId
  const isPlanner = (booking.event?.organizerId ?? booking.organizerId) === userId
  if (!isVendor && !isPlanner) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  if (!CANCELLABLE.includes(booking.status)) {
    return NextResponse.json(
      {
        error:
          booking.status === "COMPLETED"
            ? "Completed bookings can't be cancelled."
            : "This booking is already closed.",
      },
      { status: 400 },
    )
  }

  const by = isVendor ? "VENDOR" : "ORGANIZER"
  const wasPaid = booking.status === "PAID" || booking.status === "PAYMENT_PENDING"

  // Only cancels if nothing changed it in the meantime (e.g. both clicked at once)
  const res = await prisma.booking.updateMany({
    where: { id: bookingId, status: { in: CANCELLABLE } },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelledBy: by,
      cancelReason: reason || null,
    },
  })
  if (res.count === 0) {
    return NextResponse.json({ error: "This booking was just updated. Please refresh." }, { status: 409 })
  }

  await notifyCancelled(bookingId, by, reason)

  notifyAdmin({
    subject: `Booking cancelled by ${by === "VENDOR" ? "vendor" : "planner"}${wasPaid ? " (after payment)" : ""}`,
    fields: [
      ["Vendor", booking.vendor?.businessName],
      ["Planner", booking.event?.organizer?.name],
      ["Service", booking.service?.name],
      ["Event", booking.event?.title],
      ["Price", `RM ${Number(booking.price ?? 0).toLocaleString("en-MY")}`],
      ["Status before", booking.status],
      ["Reason", reason],
      ["Refund", wasPaid ? "Payment was made: a refund may need to be arranged" : null],
    ],
    link: "/dashboard/bookings",
  })

  revalidatePath("/dashboard/bookings")
  revalidatePath("/dashboard")
  return NextResponse.json({ ok: true, wasPaid })
}

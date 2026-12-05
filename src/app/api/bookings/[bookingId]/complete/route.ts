import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"
import { notifyAdmin } from "@/lib/admin-notify"
import { notifyMarkedComplete } from "@/lib/booking-notify"

/**
 * POST /api/bookings/[bookingId]/complete
 * The vendor or the planner confirms a PAID booking's service is done.
 * The booking only becomes COMPLETED once BOTH sides have confirmed.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ bookingId: string }> }) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { bookingId: id } = await params

  const booking = await prisma.booking.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      organizerId: true,
      event: { select: { organizerId: true } },
      vendorCompletedAt: true,
      organizerCompletedAt: true,
      vendor: { select: { userId: true, businessName: true } },
      service: { select: { name: true } },
    },
  })

  if (!booking) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 })
  }

  const isVendor = booking.vendor?.userId === userId
  const isPlanner = (booking.event?.organizerId ?? booking.organizerId) === userId
  if (!isVendor && !isPlanner) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  if (booking.status === "COMPLETED") {
    return NextResponse.json({ completed: true })
  }
  if (booking.status !== "PAID") {
    return NextResponse.json(
      { error: "A booking can only be marked complete after payment has been verified." },
      { status: 400 }
    )
  }

  const now = new Date()

  // Record this side's confirmation (keep the first time they confirmed)
  const updated = await prisma.booking.update({
    where: { id },
    data: isVendor
      ? { vendorCompletedAt: booking.vendorCompletedAt ?? now }
      : { organizerCompletedAt: booking.organizerCompletedAt ?? now },
    select: { vendorCompletedAt: true, organizerCompletedAt: true },
  })

  const bothConfirmed = Boolean(updated.vendorCompletedAt && updated.organizerCompletedAt)

  if (bothConfirmed) {
    // Only flips if it's still PAID, so two clicks at once can't clash
    const res = await prisma.booking.updateMany({
      where: { id, status: "PAID" },
      data: { status: "COMPLETED" },
    })

    if (res.count > 0) {
      await notifyMarkedComplete(id, isVendor ? "VENDOR" : "ORGANIZER", true)
      notifyAdmin({
        subject: `Booking completed: ${booking.vendor?.businessName ?? "Vendor"}`,
        fields: [
          ["Vendor", booking.vendor?.businessName],
          ["Service", booking.service?.name],
        ],
        link: "/dashboard/admin",
      })
    }

    return NextResponse.json({ completed: true })
  }

  // Only notify the first time this side confirms (not on repeat clicks)
  const alreadyConfirmed = isVendor ? booking.vendorCompletedAt : booking.organizerCompletedAt
  if (!alreadyConfirmed) {
    await notifyMarkedComplete(id, isVendor ? "VENDOR" : "ORGANIZER")
  }

  return NextResponse.json({
    completed: false,
    waitingFor: isVendor ? "ORGANIZER" : "VENDOR",
  })
}

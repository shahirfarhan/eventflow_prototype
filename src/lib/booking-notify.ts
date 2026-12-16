import { prisma } from "@/lib/prisma"
// import { emailUser } from "@/lib/user-email"

/**
 * In-app notifications (the bell) for the payment and completion steps of a booking.
 * Each function only needs the booking id: it looks up who to tell.
 * Each one also emails the same person (see user-email.ts).
 * Never throws, so it can't break the request that calls it.
 *
 *   notifyPaymentMade(bookingId)          → vendor:  planner uploaded a payment receipt
 *   notifyPaymentVerified(bookingId)      → planner: vendor verified the payment
 *   notifyMarkedComplete(bookingId, by)   → the other side: "X marked the booking complete"
 *                                           (or "booking completed" if they were second)
 */

type Party = "VENDOR" | "ORGANIZER"

async function loadBooking(bookingId: string) {
  return prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      price: true,
      organizerId: true,
      event: {
        select: {
          title: true,
          organizerId: true,
          organizer: { select: { name: true, email: true } },
        },
      },
      vendor: { select: { userId: true, businessName: true } },
      service: { select: { name: true } },
    },
  })
}

type LoadedBooking = NonNullable<Awaited<ReturnType<typeof loadBooking>>>

const plannerId = (b: LoadedBooking) => b.event?.organizerId ?? b.organizerId
const plannerName = (b: LoadedBooking) =>
  b.event?.organizer?.name ?? b.event?.organizer?.email ?? "The planner"
const vendorName = (b: LoadedBooking) => b.vendor?.businessName ?? "The vendor"
const what = (b: LoadedBooking) =>
  [b.service?.name, b.event?.title ? `for ${b.event.title}` : null].filter(Boolean).join(" ") ||
  "your booking"
const rm = (v: unknown) => `RM ${Number(v ?? 0).toLocaleString("en-MY")}`

async function send(
  bookingId: string,
  build: (b: LoadedBooking) => Array<{ userId: string | null | undefined; type: string; title: string; message: string }>
) {
  try {
    const booking = await loadBooking(bookingId)
    if (!booking) return
    const rows = build(booking).filter((r): r is typeof r & { userId: string } => Boolean(r.userId))
    if (rows.length === 0) return
    await prisma.notification.createMany({
      data: rows.map((r) => ({ ...r, bookingId })),
    })
    // Same message by email (sent in the background)
    // for (const r of rows) {
    //   emailUser({ userId: r.userId, title: r.title, message: r.message, cta: "View booking" })
    // }
  } catch (err) {
    console.error("[booking-notify]", err)
  }
}

/** Planner uploaded a receipt → tell the vendor to check it */
export function notifyPaymentMade(bookingId: string) {
  return send(bookingId, (b) => [
    {
      userId: b.vendor?.userId,
      type: "PAYMENT_MADE",
      title: "Payment received",
      message: `${plannerName(b)} has paid ${rm(b.price)} for ${what(b)}. Please check the receipt and verify the payment.`,
    },
  ])
}

/** Vendor verified the payment → tell the planner */
export function notifyPaymentVerified(bookingId: string) {
  return send(bookingId, (b) => [
    {
      userId: plannerId(b),
      type: "PAYMENT_VERIFIED",
      title: "Payment verified",
      message: `${vendorName(b)} has verified your payment of ${rm(b.price)} for ${what(b)}. Once the service is done, you can both mark the booking complete.`,
    },
  ])
}

/**
 * One side marked the booking complete → tell the OTHER side.
 * completed = true when this click was the second one (booking is now COMPLETED).
 */
export function notifyMarkedComplete(bookingId: string, by: Party, completed = false) {
  return send(bookingId, (b) => {
    const actor = by === "ORGANIZER" ? plannerName(b) : vendorName(b)
    const userId = by === "ORGANIZER" ? b.vendor?.userId : plannerId(b)
    return [
      completed
        ? {
            userId,
            type: "BOOKING_COMPLETED",
            title: "Booking completed",
            message: `${actor} has also marked ${what(b)} as complete, so the booking is now completed.`,
          }
        : {
            userId,
            type: "BOOKING_MARKED_COMPLETE",
            title: by === "ORGANIZER" ? "Planner marked booking complete" : "Vendor marked booking complete",
            message: `${actor} has marked ${what(b)} as complete. Mark it complete too to finish the booking.`,
          },
    ]
  })
}

/** A booking was cancelled → tell the OTHER side (bell + email) */
export function notifyCancelled(bookingId: string, by: Party, reason?: string | null) {
  return send(bookingId, (b) => {
    const actor = by === "ORGANIZER" ? plannerName(b) : vendorName(b)
    const userId = by === "ORGANIZER" ? b.vendor?.userId : plannerId(b)
    const why = reason?.trim() ? `\n\nReason: ${reason.trim()}` : ""
    return [
      {
        userId,
        type: "BOOKING_CANCELLED",
        title: by === "ORGANIZER" ? "Planner cancelled a booking" : "Vendor cancelled a booking",
        message: `${actor} has cancelled ${what(b)}.${why}`,
      },
    ]
  })
}

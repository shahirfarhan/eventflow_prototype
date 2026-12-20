import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { notifyPaymentVerified } from "@/lib/booking-notify"
import { paymentStage } from "@/lib/deposit"

/**
 * POST /api/bookings/:id/payment/verify   { action: "verify" | "reject" }
 * The vendor checks the planner's receipt against their bank account.
 *   Deposit  verify: PAYMENT_PENDING → ACCEPTED (deposit paid, balance now due)
 *   Balance/full verify: PAYMENT_PENDING → PAID
 *   reject: PAYMENT_PENDING → ACCEPTED (that receipt cleared, planner can pay again)
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<Record<string, string>> },
) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId || session.user.role !== "VENDOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Works whether this folder is called [id] or [bookingId]
  const p = await params
  const bookingId = p.id ?? p.bookingId
  if (!bookingId) return NextResponse.json({ error: "Missing booking id" }, { status: 400 })

  const body = await req.json().catch(() => null)
  const action = body?.action === "reject" ? "reject" : body?.action === "verify" ? "verify" : null
  if (!action) return NextResponse.json({ error: "Invalid action" }, { status: 400 })

  // Only the vendor on this booking can verify it
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, vendor: { userId } },
    select: { id: true, status: true, price: true, depositAmount: true, depositPaidAt: true },
  })
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 })

  if (booking.status !== "PAYMENT_PENDING") {
    return NextResponse.json(
      { error: "There's no payment waiting to be verified on this booking" },
      { status: 409 },
    )
  }

  const { part } = paymentStage(booking)
  const isDeposit = part === "DEPOSIT"
  const now = new Date()

  const data =
    action === "verify"
      ? isDeposit
        ? { status: "ACCEPTED" as const, depositPaidAt: now }
        : { status: "PAID" as const, paymentVerifiedAt: now }
      : isDeposit
        ? { status: "ACCEPTED" as const, depositReceiptUrl: null, depositSubmittedAt: null }
        : {
            status: "ACCEPTED" as const,
            paymentReceiptUrl: null,
            paymentSubmittedAt: null,
            paymentVerifiedAt: null,
          }

  const updated = await prisma.booking.update({
    where: { id: booking.id },
    data,
    select: { id: true, status: true },
  })

  // Tell the planner their payment went through (and what's next)
  if (action === "verify") {
    await notifyPaymentVerified(booking.id, part ?? "FULL")
  }

  revalidatePath("/dashboard/bookings")
  revalidatePath("/dashboard")
  return NextResponse.json({ ok: true, booking: updated, part })
}

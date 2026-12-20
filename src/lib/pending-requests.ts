import { prisma } from "@/lib/prisma"

/** Today's date at midnight in Malaysia time */
function startOfTodayMY() {
  const key = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" }) // "2026-12-20"
  return new Date(`${key}T00:00:00+08:00`)
}

/**
 * The number on the Bookings tab: pending requests whose date hasn't passed yet.
 * Pass the vendor PROFILE id (vendor.id). Use it on every dashboard page.
 */
export function pendingRequestCount(vendorId: string) {
  return prisma.booking.count({
    where: { vendorId, status: "PENDING", date: { gte: startOfTodayMY() } },
  })
}
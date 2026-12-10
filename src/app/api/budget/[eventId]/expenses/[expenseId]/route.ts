import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

/** DELETE /api/budget/:eventId/expenses/:expenseId — remove one of the planner's own expenses */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ eventId: string; expenseId: string }> }
) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId || session.user.role !== "ORGANIZER") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { eventId, expenseId } = await params
  // Only expenses on the planner's own event
  const res = await prisma.budgetExpense.deleteMany({
    where: { id: expenseId, eventId, event: { organizerId: userId } },
  })
  if (res.count === 0) return NextResponse.json({ error: "Expense not found" }, { status: 404 })

  revalidatePath("/dashboard")
  return NextResponse.json({ ok: true })
}

import { redirect } from "next/navigation"

/** The Budget tab lives on the dashboard: /dashboard?tab=budget */
export default async function BudgetRedirect({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>
}) {
  const { event } = await searchParams
  redirect(`/dashboard?tab=budget${event ? `&event=${encodeURIComponent(event)}` : ""}`)
}

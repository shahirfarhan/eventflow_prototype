/**
 * Malaysia's 13 states and 3 federal territories, A–Z.
 * One list for the whole app (vendor filter, service "Locations covered", sign-up),
 * so a location picked in one place always matches the others.
 */
export const MALAYSIAN_STATES = [
  "Johor",
  "Kedah",
  "Kelantan",
  "Kuala Lumpur",
  "Labuan",
  "Melaka",
  "Negeri Sembilan",
  "Pahang",
  "Perak",
  "Perlis",
  "Pulau Pinang",
  "Putrajaya",
  "Sabah",
  "Sarawak",
  "Selangor",
  "Terengganu",
] as const

export type MalaysianState = (typeof MALAYSIAN_STATES)[number]

export function isMalaysianState(value: unknown): value is MalaysianState {
  return typeof value === "string" && (MALAYSIAN_STATES as readonly string[]).includes(value)
}


const STATE_ALIASES: Record<string, MalaysianState> = {
  "pulau pinang": "Pulau Pinang",
  "pinang": "Pulau Pinang",
  "malacca": "Melaka",
  "wp kuala lumpur": "Kuala Lumpur",
  "kl": "Kuala Lumpur",
  "wp labuan": "Labuan",
  "wp putrajaya": "Putrajaya",
}


export function normalizeState(value: string | null | undefined): MalaysianState | null {
  if (!value) return null
  const v = value.trim()
  if (isMalaysianState(v)) return v
  const hit = (MALAYSIAN_STATES as readonly string[]).find((s) => s.toLowerCase() === v.toLowerCase())
  return (hit as MalaysianState | undefined) ?? STATE_ALIASES[v.toLowerCase()] ?? null
}


export function stateNames(state: MalaysianState): string[] {
  const aliases = Object.entries(STATE_ALIASES)
    .filter(([, s]) => s === state)
    .map(([alias]) => alias.replace(/\b\w/g, (c) => c.toUpperCase()))
  return [state, ...aliases]
}

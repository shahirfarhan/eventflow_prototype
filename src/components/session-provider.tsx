'use client'

import { SessionProvider as NextAuthSessionProvider } from 'next-auth/react'

export function SessionProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextAuthSessionProvider
      // Re-check the login every 5 minutes, so an expired session is noticed
      refetchInterval={5 * 60}
      // ...and whenever the user comes back to this tab
      refetchOnWindowFocus
    >
      {children}
    </NextAuthSessionProvider>
  )
}
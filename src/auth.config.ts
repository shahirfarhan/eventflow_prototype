import type { NextAuthConfig } from "next-auth"

export const authConfig = {
  pages: {
    signIn: '/login',
  },
  session: {
    strategy: "jwt",
    maxAge: 24 * 60 * 60, // 24 hours, in seconds
    updateAge: 5 * 60,   // while they're active, push the 24 hours forward (at most every 5 min)
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;

      // Define protected routes
      const protectedRoutes = ['/dashboard']
      const isProtectedRoute = protectedRoutes.some(route =>
        nextUrl.pathname.startsWith(route)
      )

      // Define auth routes (logged in users shouldn't see these)
      const authRoutes = ['/login', '/register', '/forgot-password']
      const isAuthRoute = authRoutes.some(route =>
        nextUrl.pathname.startsWith(route)
      )

      if (isProtectedRoute && !isLoggedIn) {
        // Not logged in → redirect to login
        return Response.redirect(new URL('/login', nextUrl))
      }

      if (isAuthRoute && isLoggedIn) {
        // Already logged in → redirect to home
        return Response.redirect(new URL('/', nextUrl))
      }

      return true
    },

    jwt({ token, user }) {
      if (user) {
        token.role = user.role
        token.id = user.id
      }
      return token
    },

    session({ session, token }) {
      if (token && session.user) {
        session.user.role = token.role as string
        session.user.id = token.id as string
      }
      return session
    }
  },
  providers: [], // Configured in auth.ts
} satisfies NextAuthConfig
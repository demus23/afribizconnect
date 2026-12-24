import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { User } from '@supabase/supabase-js'

/**
 * How long to wait for Supabase before giving up on a request.
 *
 * This runs in proxy.ts on almost every request. Without a bound, an
 * unreachable Supabase (paused project, DNS failure, Cloudflare 521) makes
 * every page hang for the full network timeout — around 27 seconds — so the
 * whole site looks broken rather than degraded.
 */
const AUTH_TIMEOUT_MS = 3_000

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh session — IMPORTANT: do not remove this.
  // Bounded so a Supabase outage degrades the site instead of freezing it.
  let user: User | null = null
  let authReachable = true
  let timer: ReturnType<typeof setTimeout> | undefined

  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Supabase did not answer in ${AUTH_TIMEOUT_MS}ms`)),
        AUTH_TIMEOUT_MS
      )
    })
    const { data, error } = await Promise.race([supabase.auth.getUser(), timeout])
    user = data.user

    // getUser() reports transport failures in `error` rather than throwing.
    // status 0 is a failed fetch, 5xx is Supabase itself being down; a 400
    // like "Invalid Refresh Token" is a real answer meaning "not signed in".
    const status = error?.status
    if (error && (status === undefined || status === 0 || status >= 500)) {
      authReachable = false
      console.warn('[auth] Supabase did not answer cleanly:', error.message)
    }
  } catch (error) {
    authReachable = false
    console.warn(
      '[auth] Supabase unreachable, treating this request as signed out:',
      error instanceof Error ? error.message : error
    )
  } finally {
    if (timer) clearTimeout(timer)
  }

  const { pathname } = request.nextUrl

  // Protected routes — redirect to login if not authenticated
  const protectedPaths = [
    '/dashboard', '/marketplace', '/invest', '/sourcing',
    '/logistics', '/trade', '/messages', '/network', '/settings', '/catalog', '/quote-requests',
  ]

  const isProtected = protectedPaths.some(p => pathname.startsWith(p))

  // Fail closed: if we could not verify the session, do not grant access.
  if (isProtected && !user) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('redirectTo', pathname)
    // Lets the login page explain the real problem instead of silently
    // failing when the user tries to sign in.
    if (!authReachable) url.searchParams.set('authUnavailable', '1')
    return NextResponse.redirect(url)
  }

  // Already logged in — redirect away from auth pages.
  // Only when the check actually succeeded, so an outage cannot bounce
  // someone between /login and /dashboard.
  if (authReachable && user && (pathname === '/login' || pathname === '/register')) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

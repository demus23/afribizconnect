import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'
import { buildDocumentsHtml } from '@/lib/agent/documents'
import { isAdminEmail } from '@/lib/agent/admin'

export const dynamic = 'force-dynamic'

/**
 * GET /api/agent/documents?requestId=…&rank=N
 * Printable draft document pack for one quoted (or ordered) option.
 * Visible to the buyer who requested the quote and to admins.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return NextResponse.json({ error: 'Please sign in' }, { status: 401 })

  const p = request.nextUrl.searchParams
  const requestId = p.get('requestId')
  const rank = Number(p.get('rank'))
  if (!requestId || !Number.isInteger(rank)) return NextResponse.json({ error: 'requestId and rank required' }, { status: 400 })

  const req = await prisma.agentRequest.findUnique({ where: { id: requestId } })
  const allowed = req && (req.userEmail === user.email || isAdminEmail(user.email))
  if (!req || !allowed) return NextResponse.json({ error: 'Quote not found' }, { status: 404 })

  const selected = req.selectedOption as any
  const option = selected?.rank === rank ? selected : ((req.quotes as any[]) ?? []).find(o => o?.rank === rank)
  if (!option) return NextResponse.json({ error: 'Option not found' }, { status: 404 })

  const html = buildDocumentsHtml({
    requestId: req.id,
    option,
    buyerEmail: req.userEmail,
    ordered: selected?.rank === rank,
    status: req.status,
  })
  return new NextResponse(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
  })
}

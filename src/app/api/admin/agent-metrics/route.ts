import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/agent/admin'
import { computeMetrics } from '@/lib/agent/metrics'

export const dynamic = 'force-dynamic'

/** GET ?days=30 — pilot metrics for the trade agent (admins only). */
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!isAdminEmail(user?.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const days = Math.min(365, Math.max(1, Number(request.nextUrl.searchParams.get('days')) || 30))
  const since = new Date(Date.now() - days * 864e5)
  const rows = await prisma.agentRequest.findMany({
    where: { createdAt: { gte: since } },
    select: { channel: true, status: true, latencyMs: true, userEmail: true, buyerPhone: true, createdAt: true, selectedOption: true, quotes: true },
    take: 10_000,
  })
  return NextResponse.json({ days, since: since.toISOString(), metrics: computeMetrics(rows) })
}

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/agent/admin'
import { acceptQuote, quotesWithLanded, rfqLabel } from '@/lib/rfq/sourcing'

export const dynamic = 'force-dynamic'

/**
 * Buyer side: supplier quotes on the buyer's RFQs, each priced to the door.
 * Admin with ?all=1 sees every RFQ that has quotes (to act for WhatsApp buyers).
 * POST { quoteId } accepts a quote → order request in the admin inbox.
 */

async function ctx() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return null
  const business = await prisma.business.findFirst({ where: { user: { email: user.email } }, select: { id: true } })
  return { email: user.email, admin: isAdminEmail(user.email), businessId: business?.id ?? null }
}

export async function GET(request: NextRequest) {
  const c = await ctx()
  if (!c) return NextResponse.json({ error: 'Please sign in' }, { status: 401 })
  const all = request.nextUrl.searchParams.get('all') === '1'
  if (all && !c.admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!all && !c.businessId) return NextResponse.json({ requests: [] })

  const rfqs = await prisma.rFQ.findMany({
    where: all ? { OR: [{ source: 'agent' }, { quotes: { some: {} } }] } : { businessId: c.businessId },
    orderBy: { createdAt: 'desc' },
    take: all ? 100 : 50,
    include: { business: { select: { name: true } } },
  })
  const requests = await Promise.all(
    rfqs.map(async (r: any) => ({
      id: r.id,
      label: rfqLabel(r),
      title: r.title,
      details: r.description,
      quantity: r.quantity,
      unit: r.unit,
      deliveryCountry: r.deliveryCountry,
      status: r.status,
      source: r.source,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
      invited: r.invitedBusinessIds.length,
      buyer: all ? (r.business?.name ?? r.buyerPhone ?? 'Unknown') : undefined,
      quotes: await quotesWithLanded(r),
    })),
  )
  return NextResponse.json({ requests })
}

export async function POST(request: NextRequest) {
  const c = await ctx()
  if (!c) return NextResponse.json({ error: 'Please sign in' }, { status: 401 })
  const { quoteId } = await request.json().catch(() => ({}))
  const quote = quoteId ? await prisma.rFQQuote.findUnique({ where: { id: String(quoteId) }, include: { rfq: { select: { businessId: true } } } }) : null
  if (!quote) return NextResponse.json({ error: 'Quote not found' }, { status: 404 })
  const owner = !!c.businessId && quote.rfq.businessId === c.businessId
  if (!owner && !c.admin) return NextResponse.json({ error: 'Quote not found' }, { status: 404 })

  const result = await acceptQuote(quote.id)
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.status })
  return NextResponse.json({ ok: true, orderId: result.orderId })
}

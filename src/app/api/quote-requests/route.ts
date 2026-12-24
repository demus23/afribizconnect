import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { businessForEmail } from '@/lib/rfq/accounts'
import { quotesWithLanded, rfqLabel, validateQuote } from '@/lib/rfq/sourcing'
import { sendRfqResponseEmail } from '@/lib/email/sender'
import { sendText } from '@/lib/agent/whatsapp'

export const dynamic = 'force-dynamic'

/**
 * Supplier side of sourcing requests. GET lists open requests this supplier was
 * invited to or that match its categories, with its own quote if sent. POST
 * sends or updates a quote. Buyers' names and phone numbers are never shown.
 */

async function supplier() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return { error: NextResponse.json({ error: 'Please sign in' }, { status: 401 }) }
  const business = await businessForEmail(user.email)
  if (!business) return { error: NextResponse.json({ error: 'Create your business profile first to quote.', needsProfile: true }, { status: 403 }) }
  return { business }
}

export async function GET() {
  const ctx = await supplier()
  if ('error' in ctx) return ctx.error
  const b = ctx.business

  const rfqs = await prisma.rFQ.findMany({
    where: {
      status: { in: ['OPEN', 'IN_REVIEW'] },
      expiresAt: { gt: new Date() },
      OR: [{ businessId: null }, { businessId: { not: b.id } }],
      AND: [{ OR: [{ invitedBusinessIds: { has: b.id } }, ...(b.categories.length ? [{ category: { in: b.categories } }] : [])] }],
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true, title: true, description: true, category: true, quantity: true, unit: true, deliveryCountry: true,
      deliveryDate: true, targetPrice: true, expiresAt: true, createdAt: true, invitedBusinessIds: true,
      quotes: { where: { supplierBusinessId: b.id } },
      _count: { select: { quotes: true } },
    },
  })
  return NextResponse.json({
    business: { id: b.id, name: b.name },
    requests: rfqs.map((r: any) => ({
      id: r.id, title: r.title, details: r.description, category: r.category, quantity: r.quantity, unit: r.unit,
      deliveryCountry: r.deliveryCountry, deliveryDate: r.deliveryDate, targetPrice: r.targetPrice, expiresAt: r.expiresAt,
      createdAt: r.createdAt, invited: r.invitedBusinessIds.includes(b.id), quoteCount: r._count.quotes,
      myQuote: r.quotes[0] ?? null,
    })),
  })
}

export async function POST(request: NextRequest) {
  const ctx = await supplier()
  if ('error' in ctx) return ctx.error
  const b = ctx.business

  const body = await request.json().catch(() => ({}))
  const rfq = await prisma.rFQ.findUnique({ where: { id: String(body?.rfqId ?? '') }, include: { business: { select: { name: true, user: { select: { email: true, name: true } } } } } })
  if (!rfq || rfq.businessId === b.id) return NextResponse.json({ error: 'Request not found' }, { status: 404 })
  if (!['OPEN', 'IN_REVIEW'].includes(rfq.status) || new Date(rfq.expiresAt) < new Date()) {
    return NextResponse.json({ error: 'This request is closed' }, { status: 409 })
  }
  const allowed = rfq.invitedBusinessIds.includes(b.id) || b.categories.includes(rfq.category)
  if (!allowed) return NextResponse.json({ error: 'This request is not open to your business' }, { status: 403 })

  const v = validateQuote(body)
  if (!v.ok) return NextResponse.json({ error: 'Check the highlighted fields', fields: v.errors }, { status: 422 })
  const q = v.value
  const data = {
    unitPriceUsd: q.unitPriceUsd, moq: q.moq, leadTimeDays: q.leadTimeDays, weightKgPerUnit: q.weightKgPerUnit,
    notes: q.notes || null, validUntil: new Date(Date.now() + (q.validDays ?? 14) * 86_400_000),
  }

  const existing = await prisma.rFQQuote.findUnique({ where: { rfqId_supplierBusinessId: { rfqId: rfq.id, supplierBusinessId: b.id } } })
  if (existing && existing.status !== 'SUBMITTED') return NextResponse.json({ error: 'The buyer already decided on this request' }, { status: 409 })
  const quote = existing
    ? await prisma.rFQQuote.update({ where: { id: existing.id }, data })
    : await prisma.rFQQuote.create({ data: { ...data, rfqId: rfq.id, supplierBusinessId: b.id } })
  const count = await prisma.rFQQuote.count({ where: { rfqId: rfq.id } })
  await prisma.rFQ.update({ where: { id: rfq.id }, data: { responseCount: count } })

  // Tell the buyer on a new quote (not on edits).
  if (!existing) {
    const buyer = rfq.business?.user
    if (buyer?.email) await sendRfqResponseEmail(buyer.email, buyer.name || rfq.business!.name, rfqLabel(rfq), b.name).catch(() => {})
    if (rfq.buyerPhone && process.env.WHATSAPP_ACCESS_TOKEN) {
      const [priced] = (await quotesWithLanded(rfq)).filter(x => x.id === quote.id)
      const l = priced?.landed
      const price = l
        ? `${l.local_currency} ${l.landed_total_local.toLocaleString('en-US')} (USD ${l.landed_total_usd.toLocaleString('en-US')}) delivered, about ${l.transit_days[0]}–${l.transit_days[1]} days after dispatch`
        : `USD ${q.unitPriceUsd} per ${rfq.unit}`
      await sendText(
        rfq.buyerPhone,
        `New quote for ${rfqLabel(rfq)}:\n${b.name}: ${price}. Ready in ${q.leadTimeDays} days. Estimate only; our team will confirm.\nReply here if you want to order it.`,
      ).catch(() => {})
    }
  }
  return NextResponse.json({ quote, created: !existing })
}

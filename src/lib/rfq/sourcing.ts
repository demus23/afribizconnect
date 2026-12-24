import { prisma } from '@/lib/prisma'
import { landedCost } from '@/lib/agent/tools'
import { DESTINATIONS, resolveCountry } from '@/lib/agent/rates'
import { ORDER_PENDING } from '@/lib/agent/order'
import { sendQuoteAcceptedEmail, sendQuoteRequestEmail } from '@/lib/email/sender'
import type { BuyerRequest } from '@/lib/agent/run'
import { rfqLabel } from './quote-input'

export { rfqLabel, validateQuote, QUOTE_VALID_DAYS } from './quote-input'

/**
 * Sourcing requests: when the catalog has nothing (or the buyer wants more
 * options), the request goes to matching suppliers as an RFQ. Suppliers answer
 * with a price, the buyer sees each quote as a landed cost and accepts one,
 * which becomes an order request in the admin inbox.
 */

export const RFQ_DAYS = 14
const MAX_INVITES = 8

/**
 * Suppliers to ask: businesses that sell this category (listed on their profile
 * or in their live price list). Demo businesses are skipped. Verified first, then trust score.
 */
export async function matchSuppliers(category: string, excludeBusinessId?: string | null) {
  const rows = await prisma.business.findMany({
    where: {
      type: { in: ['SUPPLIER', 'DISTRIBUTOR'] },
      verificationStatus: { not: 'REJECTED' },
      ...(excludeBusinessId ? { id: { not: excludeBusinessId } } : {}),
      NOT: { catalogItems: { some: { isDemo: true } } },
      OR: [
        { categories: { has: category } },
        { catalogItems: { some: { category, isActive: true, isDemo: false } } },
      ],
    },
    select: { id: true, name: true, verificationStatus: true, trustScore: true, user: { select: { email: true, name: true } } },
    orderBy: { trustScore: 'desc' },
    take: 30,
  })
  return rows
    .sort((a: any, b: any) => Number(b.verificationStatus === 'VERIFIED') - Number(a.verificationStatus === 'VERIFIED') || b.trustScore - a.trustScore)
    .slice(0, MAX_INVITES)
}

async function notifySuppliers(suppliers: { name: string; user: { email: string | null; name: string | null } | null }[], label: string) {
  await Promise.allSettled(
    suppliers
      .filter(s => s.user?.email)
      .map(s => sendQuoteRequestEmail(s.user!.email!, s.user!.name || s.name, label)),
  )
}

/** Creates the RFQ for an agent request (once per agent request) and invites matching suppliers. */
export async function createSourcingRequest(opts: {
  request: BuyerRequest
  agentRequestId?: string
  buyerBusinessId?: string | null
  buyerPhone?: string | null
}) {
  const { request } = opts
  const code = resolveCountry(String(request.destination_country ?? ''))
  if (!code) return { ok: false as const, message: `We don't deliver to ${request.destination_country} yet.` }
  const qty = Math.floor(Number(request.quantity))
  if (!(qty > 0) || !request.product?.trim()) return { ok: false as const, message: 'Product and quantity are needed.' }

  if (opts.agentRequestId) {
    const existing = await prisma.rFQ.findFirst({ where: { agentRequestId: opts.agentRequestId } })
    if (existing) return { ok: true as const, rfq: existing, invited: existing.invitedBusinessIds.length, created: false }
  }

  const suppliers = await matchSuppliers(request.category, opts.buyerBusinessId)
  const rfq = await prisma.rFQ.create({
    data: {
      businessId: opts.buyerBusinessId ?? null,
      buyerPhone: opts.buyerPhone ?? null,
      title: request.product.trim().slice(0, 140),
      description: request.details?.trim().slice(0, 1000) ?? '',
      category: request.category,
      quantity: String(qty),
      unit: request.unit?.trim() || 'piece',
      deliveryCountry: code,
      requirements: [],
      status: 'OPEN',
      source: 'agent',
      agentRequestId: opts.agentRequestId ?? null,
      invitedBusinessIds: suppliers.map((s: any) => s.id),
      expiresAt: new Date(Date.now() + RFQ_DAYS * 86_400_000),
    },
  })
  await notifySuppliers(suppliers, rfqLabel(rfq))
  return { ok: true as const, rfq, invited: suppliers.length, created: true }
}

/** Invites suppliers for an RFQ posted on RFQ Desk. */
export async function inviteSuppliersForRfq(rfqId: string) {
  const rfq = await prisma.rFQ.findUnique({ where: { id: rfqId } })
  if (!rfq) return 0
  const suppliers = await matchSuppliers(rfq.category, rfq.businessId)
  const fresh = suppliers.filter((s: any) => !rfq.invitedBusinessIds.includes(s.id))
  if (!fresh.length) return 0
  await prisma.rFQ.update({ where: { id: rfqId }, data: { invitedBusinessIds: [...rfq.invitedBusinessIds, ...fresh.map((s: any) => s.id)] } })
  await notifySuppliers(fresh, rfqLabel(rfq))
  return fresh.length
}

const QUOTE_INCLUDE = { supplier: { select: { id: true, name: true, city: true, country: true, verificationStatus: true, trustScore: true } } } as const

/** Quotes on an RFQ, each priced to the buyer's door, cheapest landed total first. */
export async function quotesWithLanded(rfq: { id: string; title: string; category: string; quantity: string; unit: string; deliveryCountry: string }) {
  const quotes = await prisma.rFQQuote.findMany({ where: { rfqId: rfq.id }, include: QUOTE_INCLUDE })
  const qty = Math.max(1, parseInt(rfq.quantity, 10) || 1)
  const priced = await Promise.all(
    quotes.map(async (q: any) => {
      const landed = await landedCost({
        product: rfq.title,
        category: rfq.category,
        unit: rfq.unit,
        unitPriceUsd: q.unitPriceUsd,
        weightKgPerUnit: q.weightKgPerUnit,
        supplier: q.supplier.name,
        supplierCity: q.supplier.city,
        quantity: qty,
        destination: rfq.deliveryCountry,
      }).catch(() => null)
      return {
        id: q.id,
        status: q.status,
        supplier: { name: q.supplier.name, city: q.supplier.city, verified: q.supplier.verificationStatus === 'VERIFIED', trustScore: q.supplier.trustScore },
        unitPriceUsd: q.unitPriceUsd,
        moq: q.moq,
        belowMoq: qty < q.moq,
        leadTimeDays: q.leadTimeDays,
        weightKgPerUnit: q.weightKgPerUnit,
        notes: q.notes,
        validUntil: q.validUntil,
        expired: new Date(q.validUntil) < new Date(),
        createdAt: q.createdAt,
        landed: landed && !landed.error ? landed : null,
      }
    }),
  )
  return priced.sort((a, b) => (a.landed?.landed_total_usd ?? Infinity) - (b.landed?.landed_total_usd ?? Infinity))
}

/**
 * Buyer (or admin, for WhatsApp buyers) accepts one quote. The RFQ is awarded,
 * the other quotes are declined, and the choice becomes an order request in the
 * admin inbox (PENDING_CONFIRMATION). No payment or shipment is created.
 */
export async function acceptQuote(quoteId: string) {
  const quote = await prisma.rFQQuote.findUnique({ where: { id: quoteId }, include: { rfq: true, supplier: { select: { name: true, user: { select: { email: true, name: true } } } } } })
  if (!quote) return { ok: false as const, status: 404, message: 'Quote not found' }
  if (new Date(quote.validUntil) < new Date()) return { ok: false as const, status: 409, message: 'This quote has expired. Ask the supplier to update it.' }
  const rfq = quote.rfq

  // Only one accept can win: the RFQ moves from OPEN/IN_REVIEW to AWARDED exactly once.
  const awarded = await prisma.rFQ.updateMany({ where: { id: rfq.id, status: { in: ['OPEN', 'IN_REVIEW'] } }, data: { status: 'AWARDED' } })
  if (awarded.count !== 1) return { ok: false as const, status: 409, message: 'A quote was already accepted for this request.' }
  await prisma.rFQQuote.update({ where: { id: quote.id }, data: { status: 'ACCEPTED' } })
  await prisma.rFQQuote.updateMany({ where: { rfqId: rfq.id, id: { not: quote.id } }, data: { status: 'DECLINED' } })

  const [priced] = (await quotesWithLanded(rfq)).filter(q => q.id === quote.id)
  const option = {
    rank: 1,
    source: 'rfq_quote',
    rfq_id: rfq.id,
    quote_id: quote.id,
    catalog_item_id: null,
    supplier: quote.supplier.name,
    quantity: priced?.landed?.quantity ?? parseInt(rfq.quantity, 10),
    shipping_mode: priced?.landed?.shipping_mode,
    landed_total_usd: priced?.landed?.landed_total_usd ?? null,
    reason: 'Supplier quote via sourcing request',
    landed: priced?.landed ?? undefined,
    payment: { terms: 'upfront', simulated: false },
  }

  const buyer = rfq.businessId
    ? await prisma.business.findUnique({ where: { id: rfq.businessId }, select: { user: { select: { email: true } } } })
    : null
  let orderId = rfq.agentRequestId
  const moved = orderId
    ? await prisma.agentRequest.updateMany({
        where: { id: orderId, status: { notIn: [ORDER_PENDING, 'ORDER_REQUESTED', 'CONFIRMED', 'CANCELLED'] } },
        data: { status: ORDER_PENDING, selectedOption: option as any, orderedAt: new Date() },
      })
    : { count: 0 }
  if (moved.count === 0) {
    const created = await prisma.agentRequest.create({
      data: {
        channel: 'rfq',
        userEmail: buyer?.user?.email ?? null,
        buyerPhone: rfq.buyerPhone,
        inputText: rfqLabel(rfq),
        status: ORDER_PENDING,
        selectedOption: option as any,
        orderedAt: new Date(),
      },
    })
    orderId = created.id
  }

  const s = quote.supplier.user
  if (s?.email) await sendQuoteAcceptedEmail(s.email, s.name || quote.supplier.name, rfqLabel(rfq)).catch(() => {})
  return { ok: true as const, orderId, option }
}

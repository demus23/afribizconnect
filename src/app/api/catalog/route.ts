import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/agent/admin'
import { parseCatalogCsv, validateRow, MAX_ROWS } from '@/lib/catalog/import'

export const dynamic = 'force-dynamic'

/**
 * Supplier price lists (CatalogItem), which the trade agent quotes from.
 * A signed-in user manages their own business's list; an admin can manage any
 * business's list by passing businessId. Uploaded rows are real listings (isDemo false).
 */

async function context(request: NextRequest, bodyBusinessId?: unknown) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return { error: NextResponse.json({ error: 'Please sign in' }, { status: 401 }) }
  const admin = isAdminEmail(user.email)
  const asked = typeof bodyBusinessId === 'string' ? bodyBusinessId : request.nextUrl.searchParams.get('businessId')

  if (asked) {
    if (!admin) {
      const own = await prisma.business.findFirst({ where: { id: asked, user: { email: user.email } }, select: { id: true } })
      if (!own) return { error: NextResponse.json({ error: 'Not your business' }, { status: 403 }) }
    }
    const business = await prisma.business.findUnique({ where: { id: asked }, select: { id: true, name: true, city: true, country: true } })
    if (!business) return { error: NextResponse.json({ error: 'Business not found' }, { status: 404 }) }
    return { admin, business }
  }
  const business = await prisma.business.findFirst({ where: { user: { email: user.email } }, select: { id: true, name: true, city: true, country: true } })
  if (!business) return { admin, business: null }
  return { admin, business }
}

const ITEM_SELECT = {
  id: true, name: true, category: true, unitPriceUsd: true, unit: true, moq: true, weightKgPerUnit: true,
  hsCode: true, leadTimeDays: true, inStockDubai: true, isActive: true, isDemo: true, keywords: true, updatedAt: true,
} as const

/** GET: the business's list. Admin with ?suppliers=1: businesses to pick from. */
export async function GET(request: NextRequest) {
  const ctx = await context(request)
  if ('error' in ctx) return ctx.error

  if (request.nextUrl.searchParams.get('suppliers') === '1') {
    if (!ctx.admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    const q = request.nextUrl.searchParams.get('q')?.trim()
    const suppliers = await prisma.business.findMany({
      where: q ? { name: { contains: q, mode: 'insensitive' } } : {},
      select: { id: true, name: true, city: true, country: true, type: true, verificationStatus: true, _count: { select: { catalogItems: true } } },
      orderBy: { name: 'asc' },
      take: 50,
    })
    return NextResponse.json({ suppliers })
  }

  if (!ctx.business) return NextResponse.json({ business: null, items: [], message: 'Create your business profile first to add a price list.' })
  const items = await prisma.catalogItem.findMany({ where: { businessId: ctx.business.id }, select: ITEM_SELECT, orderBy: [{ isActive: 'desc' }, { name: 'asc' }] })
  return NextResponse.json({ business: ctx.business, items, admin: ctx.admin })
}

/**
 * POST: add products.
 *   { csv: "…", mode?: "append" | "replace", dryRun?: true }  — CSV upload (header row required)
 *   { item: { name, category, … } }                           — one product
 * "replace" deactivates the business's current real listings before adding.
 * Nothing is saved when any row has an error.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const ctx = await context(request, body.businessId)
  if ('error' in ctx) return ctx.error
  if (!ctx.business) return NextResponse.json({ error: 'Create your business profile first' }, { status: 409 })

  let parsed
  if (typeof body.csv === 'string') parsed = parseCatalogCsv(body.csv)
  else if (body.item && typeof body.item === 'object') {
    const r = validateRow(body.item, 1)
    parsed = { items: r.item ? [r.item] : [], errors: r.errors, total: 1 }
  } else return NextResponse.json({ error: 'Send csv or item' }, { status: 400 })

  if (parsed.errors.length) return NextResponse.json({ ok: false, errors: parsed.errors.slice(0, 100), total: parsed.total, valid: parsed.items.length }, { status: 422 })
  if (parsed.items.length === 0) return NextResponse.json({ ok: false, errors: [{ row: 1, field: 'file', message: 'No products found' }] }, { status: 422 })
  if (parsed.items.length > MAX_ROWS) return NextResponse.json({ error: `At most ${MAX_ROWS} products` }, { status: 422 })
  if (body.dryRun) return NextResponse.json({ ok: true, dryRun: true, valid: parsed.items.length })

  const businessId = ctx.business.id
  const replace = body.mode === 'replace'
  const [deactivated, created] = await prisma.$transaction([
    prisma.catalogItem.updateMany({ where: replace ? { businessId, isDemo: false, isActive: true } : { id: '__none__' }, data: { isActive: false } }),
    prisma.catalogItem.createMany({ data: parsed.items.map(i => ({ ...i, businessId, isDemo: false, isActive: true })) }),
  ])
  return NextResponse.json({ ok: true, created: created.count, deactivated: deactivated.count })
}

/** PATCH { id, item?: {...}, isActive?: boolean }: edit one product or switch it on/off. */
export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const ctx = await context(request, body.businessId)
  if ('error' in ctx) return ctx.error
  if (!ctx.business || typeof body.id !== 'string') return NextResponse.json({ error: 'id required' }, { status: 400 })

  const existing = await prisma.catalogItem.findFirst({ where: { id: body.id, businessId: ctx.business.id }, select: { id: true } })
  if (!existing) return NextResponse.json({ error: 'Product not found' }, { status: 404 })

  const data: Record<string, unknown> = {}
  if (body.item) {
    const r = validateRow(body.item, 1)
    if (!r.item) return NextResponse.json({ ok: false, errors: r.errors }, { status: 422 })
    Object.assign(data, r.item, { isDemo: false })
  }
  if (typeof body.isActive === 'boolean') data.isActive = body.isActive
  if (!Object.keys(data).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })

  const item = await prisma.catalogItem.update({ where: { id: body.id }, data, select: ITEM_SELECT })
  return NextResponse.json({ ok: true, item })
}

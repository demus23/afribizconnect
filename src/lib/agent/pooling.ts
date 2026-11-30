import { prisma } from '@/lib/prisma'
import { DESTINATIONS, POOL_WINDOW_DAYS, type ShippingMode } from './rates'
import { poolMaths } from './pool-maths'

export { poolMaths }

const POOLABLE = ['PENDING_CONFIRMATION', 'ORDER_REQUESTED', 'CONFIRMED']

export interface PoolEstimate {
  other_orders: number
  pooled_weight_kg: number
  freight_alone_usd: number
  freight_pooled_usd: number
  saving_usd: number
  window_days: number
  is_estimate: true
}

/** Weight of an existing order's chosen option (older quotes have no weight_kg; derive it from freight). */
export function orderWeight(landed: any, code: string, mode: ShippingMode): number {
  if (typeof landed?.weight_kg === 'number') return landed.weight_kg
  const rate = DESTINATIONS[code]?.freightUsdPerKg[mode]
  const freight = landed?.breakdown_usd?.freight
  return rate && typeof freight === 'number' ? freight / rate : 0
}

/**
 * How much freight this shipment would save by joining other open orders going
 * to the same country by the same mode. Returns null when there is nothing to pool with.
 */
export async function poolEstimate(opts: { code: string; mode: ShippingMode; weightKg: number; excludeRequestId?: string }): Promise<PoolEstimate | null> {
  if (!DESTINATIONS[opts.code] || !(opts.weightKg > 0)) return null
  const since = new Date(Date.now() - POOL_WINDOW_DAYS * 864e5)
  const rows = await prisma.agentRequest.findMany({
    where: { status: { in: POOLABLE }, orderedAt: { gte: since }, ...(opts.excludeRequestId ? { id: { not: opts.excludeRequestId } } : {}) },
    select: { selectedOption: true },
    take: 500,
  })
  const others = rows
    .map((r: { selectedOption: any }) => r.selectedOption?.landed)
    .filter((l: any) => l && (l.destination_code ?? codeFromName(l.destination)) === opts.code && l.shipping_mode === opts.mode)
    .map((l: any) => orderWeight(l, opts.code, opts.mode))
    .filter((w: number) => w > 0)
  if (others.length === 0) return null

  const m = poolMaths(opts.code, opts.mode, opts.weightKg, others)
  if (m.saving <= 0) return null
  return {
    other_orders: others.length,
    pooled_weight_kg: m.totalKg,
    freight_alone_usd: m.alone,
    freight_pooled_usd: m.share,
    saving_usd: m.saving,
    window_days: POOL_WINDOW_DAYS,
    is_estimate: true,
  }
}

export function codeFromName(name?: string) {
  return Object.entries(DESTINATIONS).find(([, d]) => d.name === name)?.[0]
}

/**
 * Open shipment pools for the admin inbox: pending or confirmed orders from the
 * last POOL_WINDOW_DAYS, grouped by destination and mode (same rules as the quote card).
 */
export async function openPools() {
  const since = new Date(Date.now() - POOL_WINDOW_DAYS * 864e5)
  const rows = await prisma.agentRequest.findMany({
    where: { status: { in: POOLABLE }, orderedAt: { gte: since } },
    select: { selectedOption: true },
    take: 500,
  })
  const groups: Record<string, { destination: string; mode: string; orders: number; weight_kg: number }> = {}
  for (const r of rows as { selectedOption: any }[]) {
    const l = r.selectedOption?.landed
    const code = l?.destination_code ?? codeFromName(l?.destination)
    const mode = l?.shipping_mode as ShippingMode
    if (!code || (mode !== 'air' && mode !== 'sea')) continue
    const key = `${code}|${mode}`
    groups[key] ??= { destination: DESTINATIONS[code].name, mode, orders: 0, weight_kg: 0 }
    groups[key].orders += 1
    groups[key].weight_kg += orderWeight(l, code, mode)
  }
  return Object.values(groups)
    .filter(g => g.orders > 1)
    .map(g => ({ ...g, weight_kg: Math.round(g.weight_kg), window_days: POOL_WINDOW_DAYS }))
}

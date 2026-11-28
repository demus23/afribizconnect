import { prisma } from '@/lib/prisma'
import { creditProfileFor, offerFor } from './credit'
import { poolEstimate } from './pooling'
import type { ShippingMode } from './rates'

/**
 * Adds, to each quoted option, the shared-shipment saving and the simulated
 * pay-later terms. Computed in code (not by the model) and saved with the quote,
 * so the order step and the admin inbox see the same figures the buyer saw.
 */
export async function enrichOptions(requestId: string, options: any[], userEmail?: string | null) {
  if (!options?.length) return options
  const profile = userEmail ? await creditProfileFor(userEmail).catch(() => null) : null

  const enriched = await Promise.all(options.map(async o => {
    const l = o.landed
    if (!l) return o
    const pool = l.destination_code && l.weight_kg
      ? await poolEstimate({ code: l.destination_code, mode: l.shipping_mode as ShippingMode, weightKg: l.weight_kg, excludeRequestId: requestId }).catch(() => null)
      : null
    const credit = profile ? offerFor(profile, o.landed_total_usd) : null
    return { ...o, pool, credit }
  }))

  await prisma.agentRequest.update({ where: { id: requestId }, data: { quotes: enriched } }).catch(() => {})
  return enriched
}

import { DESTINATIONS, POOL_RATE_FACTOR, type ShippingMode } from './rates'

const r2 = (n: number) => Math.round(n * 100) / 100

/** Pure maths, exported for tests: what this shipment pays alone vs. its share of a pooled shipment. */
export function poolMaths(code: string, mode: ShippingMode, weightKg: number, otherWeightsKg: number[]) {
  const d = DESTINATIONS[code]
  const alone = Math.max(d.freightMinUsd[mode], weightKg * d.freightUsdPerKg[mode])
  const total = weightKg + otherWeightsKg.reduce((s, w) => s + w, 0)
  const pooledTotal = Math.max(d.freightMinUsd[mode], total * d.freightUsdPerKg[mode] * POOL_RATE_FACTOR[mode])
  const share = total > 0 ? pooledTotal * (weightKg / total) : alone
  return { alone: r2(alone), share: r2(share), totalKg: r2(total), saving: r2(Math.max(0, alone - share)) }
}

/**
 * Pilot metrics for the trade agent, computed from AgentRequest rows.
 * Pure, so it can be tested without a database.
 */

export interface MetricRow {
  channel: string
  status: string
  latencyMs: number | null
  userEmail: string | null
  buyerPhone: string | null
  createdAt: Date | string
  selectedOption: any
  quotes: any
}

const ORDERED = ['PENDING_CONFIRMATION', 'ORDER_REQUESTED', 'CONFIRMED', 'CANCELLED']
const QUOTED_LIKE = ['QUOTED', ...ORDERED]

export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))
  return s[idx]
}

export function computeMetrics(rows: MetricRow[]) {
  const live = rows.filter(r => r.channel !== 'verify-script' && r.channel !== 'test')
  const count = (pred: (r: MetricRow) => boolean) => live.filter(pred).length

  const quoted = live.filter(r => QUOTED_LIKE.includes(r.status))
  const buying = live.filter(r => r.status !== 'ANSWERED' && r.status !== 'PROCESSING')
  const orders = live.filter(r => ORDERED.includes(r.status))
  const confirmed = orders.filter(r => r.status === 'CONFIRMED')
  const cancelled = orders.filter(r => r.status === 'CANCELLED')
  const openOrValid = orders.filter(r => r.status !== 'CANCELLED')

  const latencies = quoted.map(r => r.latencyMs).filter((v): v is number => typeof v === 'number' && v > 0)
  const buyerKey = (r: MetricRow) => r.userEmail ?? r.buyerPhone ?? null
  const buyers = new Set(live.map(buyerKey).filter(Boolean))
  const ordersByBuyer = new Map<string, number>()
  for (const o of openOrValid) {
    const k = buyerKey(o); if (k) ordersByBuyer.set(k, (ordersByBuyer.get(k) ?? 0) + 1)
  }

  const gmv = openOrValid.reduce((s, o) => s + (Number(o.selectedOption?.landed_total_usd) || 0), 0)
  const demoOrders = openOrValid.filter(o => o.selectedOption?.landed?.demo_data !== false).length
  const payLater = openOrValid.filter(o => o.selectedOption?.payment?.terms && o.selectedOption.payment.terms !== 'upfront').length

  const destinations = new Map<string, number>()
  for (const q of quoted) {
    const d = q.selectedOption?.landed?.destination ?? (Array.isArray(q.quotes) ? q.quotes[0]?.landed?.destination : null)
    if (d) destinations.set(d, (destinations.get(d) ?? 0) + 1)
  }

  const byChannel: Record<string, number> = {}
  for (const r of live) byChannel[r.channel] = (byChannel[r.channel] ?? 0) + 1

  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null)
  return {
    requests: live.length,
    by_channel: byChannel,
    outcomes: {
      quoted: quoted.length,
      needs_info: count(r => r.status === 'NEEDS_INFO'),
      answered: count(r => r.status === 'ANSWERED'),
      no_match: count(r => r.status === 'NO_MATCH'),
      failed: count(r => r.status === 'FAILED'),
    },
    quote_rate_pct: pct(quoted.length, buying.length),
    time_to_quote_s: {
      median: latencies.length ? Math.round(percentile(latencies, 50)! / 100) / 10 : null,
      p90: latencies.length ? Math.round(percentile(latencies, 90)! / 100) / 10 : null,
    },
    orders: {
      requested: orders.length,
      confirmed: confirmed.length,
      cancelled: cancelled.length,
      pending: orders.length - confirmed.length - cancelled.length,
      quote_to_order_pct: pct(orders.length, quoted.length),
      confirm_rate_pct: pct(confirmed.length, confirmed.length + cancelled.length),
      pay_later: payLater,
      est_value_usd: Math.round(gmv * 100) / 100,
      on_demo_listings: demoOrders,
    },
    buyers: {
      unique: buyers.size,
      ordering: ordersByBuyer.size,
      repeat: [...ordersByBuyer.values()].filter(n => n >= 2).length,
    },
    top_destinations: [...destinations.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([destination, quotes]) => ({ destination, quotes })),
  }
}

export type AgentMetrics = ReturnType<typeof computeMetrics>

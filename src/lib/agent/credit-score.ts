import { CREDIT_LIMIT_BY_SCORE, CREDIT_TERMS } from './rates'

/**
 * SIMULATED pay-later scoring. No lender is connected and nothing here is a
 * credit offer: it shows how terms would be decided from a buyer's track record
 * on the platform. Every result carries simulated: true and the UI labels it.
 */

export interface CreditProfile {
  score: number
  limit_usd: number
  factors: { label: string; points: number }[]
  next_step: string | null
}

export interface CreditOption { terms: 'net30' | 'net60'; days: number; fee_rate: number; fee_usd: number; total_usd: number }

export interface CreditOffer extends CreditProfile {
  simulated: true
  eligible: boolean
  options: CreditOption[]
  reason?: string
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** Pure scoring, exported for tests. */
export function scoreProfile(input: {
  verification: string | null
  trustScore: number
  accountAgeDays: number
  confirmedOrders: number
  cancelledOrders: number
}): CreditProfile {
  const factors: { label: string; points: number }[] = [{ label: 'Base', points: 20 }]
  if (input.verification === 'VERIFIED') factors.push({ label: 'Verified business (KYB)', points: 25 })
  else if (input.verification === 'PENDING') factors.push({ label: 'Business verification in progress', points: 10 })
  if (input.trustScore > 0) factors.push({ label: `Trust score ${input.trustScore}`, points: Math.round(Math.min(input.trustScore, 100) * 0.25) })
  if (input.confirmedOrders > 0) factors.push({ label: `${input.confirmedOrders} confirmed order(s)`, points: Math.min(input.confirmedOrders * 10, 30) })
  if (input.cancelledOrders > 0) factors.push({ label: `${input.cancelledOrders} cancelled order(s)`, points: -Math.min(input.cancelledOrders * 5, 20) })
  if (input.accountAgeDays >= 90) factors.push({ label: 'Account older than 90 days', points: 10 })
  else if (input.accountAgeDays >= 30) factors.push({ label: 'Account older than 30 days', points: 5 })

  const score = Math.max(0, Math.min(100, factors.reduce((s, f) => s + f.points, 0)))
  const limit = CREDIT_LIMIT_BY_SCORE.find(t => score >= t.minScore)?.limitUsd ?? 0

  let next_step: string | null = null
  if (score < 45) {
    next_step = input.verification !== 'VERIFIED'
      ? 'Complete business verification (KYB) to unlock pay-later terms.'
      : 'Complete a few confirmed orders to unlock pay-later terms.'
  } else if (score < 70) {
    next_step = 'More confirmed orders unlock 60-day terms and a higher limit.'
  }
  return { score, limit_usd: limit, factors, next_step }
}

export function offerFor(profile: CreditProfile, totalUsd: number): CreditOffer {
  const options: CreditOption[] = CREDIT_TERMS
    .filter(t => profile.score >= t.minScore)
    .map(t => ({ terms: t.terms, days: t.days, fee_rate: t.feeRate, fee_usd: r2(totalUsd * t.feeRate), total_usd: r2(totalUsd * (1 + t.feeRate)) }))
  const overLimit = options.length > 0 && totalUsd > profile.limit_usd
  return {
    ...profile,
    simulated: true,
    eligible: options.length > 0 && !overLimit,
    options: overLimit ? [] : options,
    reason: options.length === 0 ? (profile.next_step ?? 'Not eligible yet.') : overLimit ? `Order is above the simulated limit of $${profile.limit_usd.toLocaleString('en-US')}.` : undefined,
  }
}

import { DESTINATIONS, resolveCountry } from '@/lib/agent/rates'

/** Pure helpers for sourcing requests (no database), so they can be unit-tested. */

export const QUOTE_VALID_DAYS = 14

export const rfqLabel = (rfq: { title: string; quantity: string; unit: string; deliveryCountry: string }) => {
  const code = resolveCountry(rfq.deliveryCountry)
  return `${rfq.quantity} ${rfq.unit} · ${rfq.title} → ${code ? DESTINATIONS[code].name : rfq.deliveryCountry}`
}

export type QuoteInput = { unitPriceUsd: number; moq: number; leadTimeDays: number; weightKgPerUnit: number; notes?: string; validDays?: number }

export function validateQuote(raw: any): { ok: true; value: QuoteInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const n = (v: unknown) => (typeof v === 'number' ? v : Number(String(v ?? '').trim().replace(/,/g, '')))
  const price = n(raw?.unitPriceUsd)
  if (!(price > 0) || price > 1_000_000) errors.unitPriceUsd = 'Unit price must be a number above 0 (USD)'
  const moqRaw = String(raw?.moq ?? '').trim()
  const moq = moqRaw === '' ? 1 : n(moqRaw)
  if (!Number.isInteger(moq) || moq < 1) errors.moq = 'Minimum order must be a whole number, 1 or more'
  const lead = n(raw?.leadTimeDays)
  if (!Number.isInteger(lead) || lead < 0 || lead > 365) errors.leadTimeDays = 'Lead time must be whole days (0–365)'
  const weight = n(raw?.weightKgPerUnit)
  if (!(weight > 0) || weight > 50_000) errors.weightKgPerUnit = 'Weight per unit (kg) must be above 0; freight is priced from it'
  const validRaw = String(raw?.validDays ?? '').trim()
  const validDays = validRaw === '' ? QUOTE_VALID_DAYS : n(validRaw)
  if (!Number.isInteger(validDays) || validDays < 1 || validDays > 90) errors.validDays = 'Valid for must be 1–90 days'
  const notes = typeof raw?.notes === 'string' ? raw.notes.trim().slice(0, 1000) : ''
  if (Object.keys(errors).length) return { ok: false, errors }
  return { ok: true, value: { unitPriceUsd: price, moq, leadTimeDays: lead, weightKgPerUnit: weight, notes, validDays } }
}


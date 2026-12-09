/**
 * Supplier price-list import: CSV parsing and row validation.
 * Pure (no database), so the browser preview and the server check use the same rules.
 */

export const CATEGORIES = [
  'Electronics', 'Solar', 'Auto Parts', 'Textiles', 'Apparel', 'Food', 'FMCG',
  'Pharmaceuticals', 'Healthcare', 'Building Materials', 'Furniture', 'Cosmetics', 'Other',
] as const

export const CSV_COLUMNS = [
  'name', 'category', 'unit_price_usd', 'unit', 'moq', 'weight_kg_per_unit',
  'hs_code', 'lead_time_days', 'in_stock_dubai', 'keywords',
] as const

export const CSV_TEMPLATE =
  CSV_COLUMNS.join(',') + '\n' +
  'Solar LED lantern with USB charging,Solar,6.80,piece,50,0.45,8513.10,2,yes,solar;lantern;lamp;light\n' +
  '"Sunflower cooking oil 5L",Food,7.90,bottle,200,4.8,1512.19,4,yes,oil;cooking;sunflower\n'

export const MAX_ROWS = 500

export interface CatalogInput {
  name: string
  category: string
  unitPriceUsd: number
  unit: string
  moq: number
  weightKgPerUnit: number
  hsCode: string | null
  leadTimeDays: number | null
  inStockDubai: boolean
  keywords: string[]
}

export interface RowError { row: number; field: string; message: string }

/** Delimiter of the header line: comma (CSV), tab (cells copied from Excel) or semicolon (Excel in some locales). */
export function detectDelimiter(text: string): ',' | '\t' | ';' {
  const first = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? ''
  const count = (d: string) => first.split(d).length - 1
  const tabs = count('\t'), semis = count(';'), commas = count(',')
  if (tabs > 0 && tabs >= commas) return '\t'
  if (semis > commas) return ';'
  return ','
}

/** RFC 4180 CSV: quoted fields, "" escapes, delimiters and line breaks inside quotes. Also reads tab- or semicolon-separated text. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let field = '', row: string[] = [], quoted = false
  const src = text.replace(/^﻿/, '')
  const delim = detectDelimiter(src)
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === delim) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(v => v.trim() !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some(v => v.trim() !== '')) rows.push(row)
  return rows
}

const STOP = new Set(['with', 'and', 'for', 'the', 'of', 'set', 'pack', 'piece', 'pcs'])

export function keywordsFrom(name: string): string[] {
  return [...new Set(name.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)))].slice(0, 10)
}

const num = (v: unknown) => {
  if (typeof v === 'number') return v
  const s = String(v ?? '').trim().replace(/[$,\s]/g, '')
  return s === '' ? NaN : Number(s)
}

/** Validates one row (an object keyed by CSV column names). `row` is the 1-based line number for messages. */
export function validateRow(raw: Record<string, unknown>, row: number): { item?: CatalogInput; errors: RowError[] } {
  const errors: RowError[] = []
  const err = (field: string, message: string) => errors.push({ row, field, message })
  const str = (k: string) => String(raw[k] ?? '').trim()

  const name = str('name')
  if (!name) err('name', 'Product name is required')
  else if (name.length > 160) err('name', 'Product name is longer than 160 characters')

  const catRaw = str('category')
  const category = CATEGORIES.find(c => c.toLowerCase() === catRaw.toLowerCase())
  if (!category) err('category', `Category must be one of: ${CATEGORIES.join(', ')}`)

  const price = num(raw.unit_price_usd)
  if (!(price > 0) || price > 1_000_000) err('unit_price_usd', 'Unit price must be a number above 0 (USD)')

  const unit = str('unit') || 'piece'
  if (unit.length > 30) err('unit', 'Unit is longer than 30 characters')

  const moqRaw = str('moq')
  const moq = moqRaw === '' ? 1 : num(moqRaw)
  if (!Number.isInteger(moq) || moq < 1) err('moq', 'Minimum order quantity must be a whole number, 1 or more')

  const weight = num(raw.weight_kg_per_unit)
  if (!(weight > 0) || weight > 50_000) err('weight_kg_per_unit', 'Weight per unit (kg) must be a number above 0; freight is priced from it')

  let hs = str('hs_code')
  // Excel drops trailing zeros: 8513.10 becomes 8513.1, so pad an odd last group back.
  if (/^\d{4}(\.\d{2})*\.\d$/.test(hs)) hs += '0'
  if (hs && !/^\d{4}(\.?\d{2}){0,3}$/.test(hs)) err('hs_code', 'HS code should look like 8513.10 or 85131000')

  const leadRaw = str('lead_time_days')
  const lead = leadRaw === '' ? null : num(leadRaw)
  if (lead !== null && (!Number.isInteger(lead) || lead < 0 || lead > 365)) err('lead_time_days', 'Lead time must be a whole number of days (0–365)')

  const stockRaw = str('in_stock_dubai').toLowerCase()
  const inStock = stockRaw === '' ? true : ['yes', 'y', 'true', '1'].includes(stockRaw) ? true : ['no', 'n', 'false', '0'].includes(stockRaw) ? false : null
  if (inStock === null) err('in_stock_dubai', 'In stock in Dubai must be yes or no')

  const kw = str('keywords').toLowerCase().split(/[;|]/).map(k => k.trim()).filter(Boolean)
  const keywords = [...new Set([...kw, ...keywordsFrom(name)])].slice(0, 20)

  if (errors.length) return { errors }
  return {
    errors,
    item: {
      name, category: category!, unitPriceUsd: Math.round(price * 100) / 100, unit, moq,
      weightKgPerUnit: weight, hsCode: hs || null, leadTimeDays: lead, inStockDubai: inStock!, keywords,
    },
  }
}

/** Parses a whole CSV (header row required) into valid items and per-row errors. */
export function parseCatalogCsv(text: string): { items: CatalogInput[]; errors: RowError[]; total: number } {
  const rows = parseCsv(text)
  if (rows.length === 0) return { items: [], errors: [{ row: 1, field: 'file', message: 'The file is empty' }], total: 0 }

  const header = rows[0].map(h => h.trim().toLowerCase().replace(/\s+/g, '_'))
  const missing = ['name', 'category', 'unit_price_usd', 'weight_kg_per_unit'].filter(c => !header.includes(c))
  if (missing.length) {
    return { items: [], errors: [{ row: 1, field: 'header', message: `Missing column(s): ${missing.join(', ')}. Use the template.` }], total: 0 }
  }
  const body = rows.slice(1)
  if (body.length > MAX_ROWS) {
    return { items: [], errors: [{ row: 1, field: 'file', message: `At most ${MAX_ROWS} products per upload (this file has ${body.length})` }], total: body.length }
  }

  const items: CatalogInput[] = []
  const errors: RowError[] = []
  body.forEach((cells, i) => {
    const raw = Object.fromEntries(header.map((h, j) => [h, cells[j] ?? '']))
    const r = validateRow(raw, i + 2)
    if (r.item) items.push(r.item)
    errors.push(...r.errors)
  })
  return { items, errors, total: body.length }
}

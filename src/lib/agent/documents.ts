import { customsRequirements } from './customs'

/**
 * Builds a printable HTML pack for one quoted option: draft commercial invoice
 * (pro forma before ordering), packing list, destination import checklist and
 * the landed-cost estimate. Everything is clearly marked as a DRAFT prepared by
 * the platform: it becomes a commercial document only when the supplier issues it.
 */

const esc = (v: unknown) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const usd = (n: unknown) => (typeof n === 'number' ? `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—')
const TBC = '<span class="tbc">To be completed</span>'

export function buildDocumentsHtml(input: {
  requestId: string
  option: any
  buyerEmail: string | null
  ordered: boolean
  status: string
  generatedAt?: Date
}) {
  const o = input.option
  const l = o.landed ?? {}
  const b = l.breakdown_usd ?? {}
  const date = (input.generatedAt ?? new Date()).toISOString().slice(0, 10)
  const ref = `AFB-${input.requestId.slice(-8).toUpperCase()}`
  const title = input.ordered ? 'Draft commercial invoice' : 'Pro forma invoice'
  const qty = l.quantity ?? o.quantity
  const goods = typeof l.unit_price_usd === 'number' && qty ? l.unit_price_usd * qty : b.goods
  const req = l.destination_code ? customsRequirements(l.destination_code, l.category) : null
  const payment = o.payment

  const rows = (pairs: [string, string][]) => pairs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(ref)} · ${esc(title)}</title>
<style>
  :root { --ink:#0f172a; --muted:#64748b; --line:#e2e8f0; --warn:#b45309; --warnbg:#fffbeb; }
  * { box-sizing:border-box }
  body { margin:0; background:#f1f5f9; color:var(--ink); font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif }
  .page { max-width:820px; margin:24px auto; background:#fff; padding:40px 44px; border:1px solid var(--line); border-radius:10px }
  h1 { font-size:20px; margin:0 } h2 { font-size:15px; margin:28px 0 10px; padding-top:18px; border-top:2px solid var(--ink) }
  .muted { color:var(--muted) } .tbc { color:var(--warn); font-style:italic }
  .banner { background:var(--warnbg); border:1px solid #fcd34d; color:var(--warn); padding:10px 12px; border-radius:8px; font-weight:600; margin:16px 0 }
  .head { display:flex; justify-content:space-between; gap:24px; align-items:flex-start }
  table { width:100%; border-collapse:collapse; margin:6px 0 } th, td { text-align:left; padding:7px 8px; border-bottom:1px solid var(--line); vertical-align:top }
  table.kv th { width:34%; color:var(--muted); font-weight:500 }
  table.grid th { background:#f8fafc; font-size:12px; color:var(--muted); font-weight:600 }
  td.num, th.num { text-align:right; font-variant-numeric:tabular-nums }
  .total td { font-weight:700; border-top:2px solid var(--ink) }
  .two { display:grid; grid-template-columns:1fr 1fr; gap:18px }
  .note { font-size:12px; color:var(--muted); margin-top:6px }
  .actions { max-width:820px; margin:16px auto 0; display:flex; justify-content:flex-end }
  .actions button { font:inherit; font-weight:700; padding:9px 16px; border-radius:8px; border:0; background:var(--ink); color:#fff; cursor:pointer }
  @media (max-width:640px) { .page { padding:24px 18px; margin:0; border-radius:0 } .two { grid-template-columns:1fr } }
  @media print { body { background:#fff } .page { border:0; margin:0; padding:0; max-width:none } .actions { display:none } h2 { break-after:avoid } table { break-inside:avoid } }
</style></head>
<body>
<div class="actions"><button onclick="window.print()">Print / save as PDF</button></div>
<div class="page">
  <div class="head">
    <div><h1>${esc(title)}</h1><div class="muted">Ref ${esc(ref)} · ${esc(date)} · status ${esc(input.status)}</div></div>
    <div class="muted" style="text-align:right">Prepared by<br><strong style="color:var(--ink)">AfriBizConnect Trade Agent</strong></div>
  </div>
  <div class="banner">DRAFT prepared by AfriBizConnect for review. Not a valid commercial invoice until issued and signed by the supplier.${l.demo_data ? ' Based on a DEMO price list: supplier and prices are illustrative.' : ''}</div>

  <h2>1. ${esc(title)}</h2>
  <div class="two">
    <table class="kv">${rows([
      ['Seller', `${esc(l.supplier ?? o.supplier)}<br><span class="muted">${esc(l.supplier_city ?? '')}, United Arab Emirates</span>`],
      ['Seller address / TRN', TBC],
    ])}</table>
    <table class="kv">${rows([
      ['Buyer', input.buyerEmail ? esc(input.buyerEmail) : TBC],
      ['Buyer name, address, tax ID', TBC],
      ['Ship to', esc(l.destination ?? '—')],
    ])}</table>
  </div>
  <table class="kv">${rows([
    ['Shipping mode', esc(l.shipping_mode ?? o.shipping_mode ?? '—')],
    ['Incoterm', `${TBC} <span class="muted">(e.g. FCA Dubai or CIP destination)</span>`],
    ['Country of origin', `${TBC} <span class="muted">(stock held in Dubai is not necessarily of UAE origin)</span>`],
    ['Payment terms', payment?.terms && payment.terms !== 'upfront' ? `${esc(payment.days)} days after delivery <span class="tbc">(simulated, no lender connected)</span>` : 'Payment in advance (to be agreed)'],
  ])}</table>
  <table class="grid">
    <tr><th>Description</th><th>HS code</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount (USD)</th></tr>
    <tr><td>${esc(l.product ?? '—')}</td><td>${l.hs_code ? esc(l.hs_code) : '<span class="tbc">To be confirmed</span>'}</td>
      <td class="num">${esc(qty ?? '—')} ${esc(l.unit ?? '')}</td><td class="num">${usd(l.unit_price_usd)}</td><td class="num">${usd(goods)}</td></tr>
    <tr class="total"><td colspan="4">Total goods value</td><td class="num">${usd(goods)}</td></tr>
  </table>
  <div class="note">Goods value only. Freight, insurance, duty and taxes are estimated in section 4.</div>

  <h2>2. Packing list</h2>
  <table class="grid">
    <tr><th>Description</th><th class="num">Qty</th><th class="num">Net weight / unit</th><th class="num">Total net weight</th><th>Cartons &amp; dimensions</th></tr>
    <tr><td>${esc(l.product ?? '—')}</td><td class="num">${esc(qty ?? '—')}</td>
      <td class="num">${typeof l.weight_kg === 'number' && qty ? `${(l.weight_kg / qty).toFixed(2)} kg` : '—'}</td>
      <td class="num">${typeof l.weight_kg === 'number' ? `${l.weight_kg.toFixed(1)} kg` : '—'}</td><td>${TBC}</td></tr>
  </table>
  <div class="note">Gross weight, number of cartons and dimensions come from the supplier at packing.</div>

  <h2>3. Import checklist: ${esc(req?.country ?? l.destination ?? '—')}</h2>
  ${req ? `
  <table class="grid">
    <tr><th>Document</th><th>Prepared by</th><th>When</th></tr>
    ${req.documents.map(d => `<tr><td>${esc(d.document)}${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}</td><td>${esc(d.who)}</td><td>${esc(d.when)}</td></tr>`).join('')}
  </table>
  <div class="note">Importer needs: ${esc(req.importer_ids)}. ${esc(req.disclaimer)}</div>` : '<p class="muted">No checklist for this destination yet.</p>'}

  <h2>4. Landed cost estimate</h2>
  <table class="grid">
    ${[
      ['Goods', b.goods], [`Freight (${l.shipping_mode ?? ''})`, b.freight], ['Insurance', b.insurance],
      [`Duty (${typeof b.duty_rate === 'number' ? Math.round(b.duty_rate * 100) : '—'}%)`, b.duty],
      ...((b.levies ?? []) as any[]).map(x => [x.label, x.usd]),
      ...((b.taxes ?? []) as any[]).map(x => [x.label, x.usd]),
    ].map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${usd(v)}</td></tr>`).join('')}
    <tr class="total"><td>Estimated landed total</td><td class="num">${usd(o.landed_total_usd)}${l.local_currency ? ` <span class="muted">(${esc(l.local_currency)} ${Number(l.landed_total_local ?? 0).toLocaleString('en-US')})</span>` : ''}</td></tr>
  </table>
  ${o.pool ? `<div class="note">Shared shipment: pooling with ${esc(o.pool.other_orders)} other order(s) to ${esc(l.destination)} could cut freight from ${usd(o.pool.freight_alone_usd)} to about ${usd(o.pool.freight_pooled_usd)} (estimate).</div>` : ''}
  <div class="note">Estimate, not a confirmed price: freight and duty rates are indicative and FX moves daily.</div>
</div>
</body></html>`
}

'use client'
import { useEffect, useState } from 'react'
import { Loader2, CheckCircle2, Plane, Ship, ShieldCheck, Megaphone, FileText } from 'lucide-react'

interface Quote {
  id: string; status: string; unitPriceUsd: number; moq: number; belowMoq: boolean; leadTimeDays: number; notes: string | null
  validUntil: string; expired: boolean
  supplier: { name: string; city: string | null; verified: boolean; trustScore: number }
  landed: null | {
    landed_total_usd: number; landed_total_local: number; landed_per_unit_local: number; landed_per_unit_usd: number
    local_currency: string; shipping_mode: 'air' | 'sea'; transit_days: [number, number]
  }
}
interface Req { id: string; label: string; status: string; source: string; invited: number; buyer?: string; details: string; quotes: Quote[] }

const INK = '#0f172a', MUTED = '#64748b', LINE = '#e8edf3', BLUE = '#1e40af'
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * Supplier quotes on sourcing requests, compared by landed cost.
 * admin = every agent request (to act for WhatsApp buyers); otherwise the buyer's own.
 */
export default function SupplierQuotes({ admin = false }: { admin?: boolean }) {
  const [reqs, setReqs] = useState<Req[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function load() {
    const res = await fetch(`/api/rfqs/quotes${admin ? '?all=1' : ''}`)
    const json = await res.json()
    if (!res.ok) { setError(json.error || 'Could not load quotes'); return }
    setReqs(json.requests)
  }
  useEffect(() => { load() }, [admin])

  async function accept(q: Quote, r: Req) {
    setBusy(q.id); setNotice(null)
    try {
      const res = await fetch('/api/rfqs/quotes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quoteId: q.id }) })
      const json = await res.json()
      if (!res.ok) { setNotice(json.error || 'Could not accept'); return }
      setNotice(`Accepted ${q.supplier.name} for ${r.label}. It's now an order request pending confirmation: nothing is paid or shipped yet.`)
      await load()
    } finally { setBusy(null) }
  }

  if (error) return <div className="text-sm" style={{ color: '#dc2626' }}>{error}</div>
  if (!reqs) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" style={{ color: BLUE }} /></div>
  const shown = admin ? reqs : reqs.filter(r => r.source === 'agent' || r.quotes.length)
  if (!shown.length) {
    return admin
      ? <div className="text-sm py-6 text-center" style={{ color: '#94a3b8' }}>No sourcing requests yet</div>
      : null
  }

  return (
    <div className="space-y-4">
      {notice && <div className="rounded-xl px-4 py-3 text-sm font-bold flex items-center gap-2" style={{ background: '#f0fdf4', color: '#047857' }}><CheckCircle2 className="h-4 w-4" />{notice}</div>}
      {!admin && <h2 className="text-sm font-black" style={{ color: INK }}>Supplier quotes on your requests</h2>}
      {shown.map(r => {
        const open = r.status === 'OPEN' || r.status === 'IN_REVIEW'
        return (
          <div key={r.id} className="rounded-2xl bg-white border p-5 space-y-3" style={{ borderColor: LINE }}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-black" style={{ color: INK }}>{r.label}</span>
              {r.source === 'agent' && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1" style={{ background: '#fffbeb', color: '#b45309' }}><Megaphone className="h-3 w-3" />FROM TRADE AGENT</span>}
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: open ? '#f0fdf4' : '#f5f3ff', color: open ? '#059669' : '#7c3aed' }}>{open ? 'OPEN' : r.status}</span>
              {admin && r.buyer && <span className="text-xs" style={{ color: MUTED }}>Buyer: {r.buyer}</span>}
            </div>
            <div className="text-xs" style={{ color: MUTED }}>{r.invited} supplier{r.invited === 1 ? '' : 's'} asked · {r.quotes.length} quote{r.quotes.length === 1 ? '' : 's'}{r.details ? ` · ${r.details}` : ''}</div>
            {r.quotes.length === 0 ? (
              <div className="text-xs py-2" style={{ color: '#94a3b8' }}>Waiting for suppliers. {r.invited === 0 && admin ? 'No supplier matched: source it manually or onboard one in this category.' : ''}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left" style={{ color: MUTED }}>
                      <th className="py-2 pr-3 font-bold">Supplier</th>
                      <th className="py-2 pr-3 font-bold">Unit price</th>
                      <th className="py-2 pr-3 font-bold">Landed total (est.)</th>
                      <th className="py-2 pr-3 font-bold">Per unit landed</th>
                      <th className="py-2 pr-3 font-bold">Ready + transit</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {r.quotes.map((q, idx) => {
                      const l = q.landed
                      return (
                        <tr key={q.id} className="border-t align-top" style={{ borderColor: LINE }}>
                          <td className="py-2.5 pr-3">
                            <div className="font-bold inline-flex items-center gap-1" style={{ color: INK }}>{q.supplier.name}{q.supplier.verified && <ShieldCheck className="h-3.5 w-3.5" style={{ color: '#059669' }} />}</div>
                            <div style={{ color: MUTED }}>{q.supplier.city ?? 'Dubai'} · trust {q.supplier.trustScore}/100{idx === 0 && l ? ' · lowest landed' : ''}</div>
                            {q.notes && <div className="mt-0.5 italic" style={{ color: MUTED }}>“{q.notes}”</div>}
                          </td>
                          <td className="py-2.5 pr-3" style={{ color: INK }}>{usd(q.unitPriceUsd)}<div style={{ color: q.belowMoq ? '#dc2626' : MUTED }}>MOQ {q.moq}{q.belowMoq ? ' · above your quantity' : ''}</div></td>
                          <td className="py-2.5 pr-3 font-black" style={{ color: INK }}>{l ? <>{l.local_currency} {l.landed_total_local.toLocaleString('en-US')}<div className="font-normal" style={{ color: MUTED }}>{usd(l.landed_total_usd)}</div></> : '—'}</td>
                          <td className="py-2.5 pr-3" style={{ color: INK }}>{l ? <>{l.local_currency} {l.landed_per_unit_local.toLocaleString('en-US')}<div style={{ color: MUTED }}>{usd(l.landed_per_unit_usd)}</div></> : '—'}</td>
                          <td className="py-2.5 pr-3" style={{ color: INK }}>
                            {q.leadTimeDays} d + {l ? <span className="inline-flex items-center gap-1">{l.shipping_mode === 'sea' ? <Ship className="h-3 w-3" /> : <Plane className="h-3 w-3" />}{l.transit_days[0]}–{l.transit_days[1]} d</span> : '—'}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {q.status === 'ACCEPTED' ? <span className="font-black inline-flex items-center gap-1" style={{ color: '#047857' }}><CheckCircle2 className="h-3.5 w-3.5" />Accepted</span>
                              : q.status === 'DECLINED' ? <span style={{ color: '#94a3b8' }}>Not chosen</span>
                              : q.expired ? <span style={{ color: '#94a3b8' }}>Expired</span>
                              : open && <button onClick={() => accept(q, r)} disabled={!!busy || q.belowMoq}
                                  className="text-xs font-black px-3 py-1.5 rounded-lg text-white disabled:opacity-50" style={{ background: BLUE }}>
                                  {busy === q.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Accept'}
                                </button>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <div className="text-[11px] mt-2 inline-flex items-center gap-1" style={{ color: MUTED }}><FileText className="h-3 w-3" />Estimates: freight, duty and taxes are platform rates. Accepting sends an order request; our team confirms price, stock and freight before anything is paid or shipped.</div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

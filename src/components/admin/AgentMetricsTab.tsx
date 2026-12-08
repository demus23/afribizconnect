'use client'
import { useEffect, useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import type { AgentMetrics } from '@/lib/agent/metrics'

const INK = '#0f172a', MUTED = '#64748b', LINE = '#e8edf3'
const fmt = (v: number | null | undefined, suffix = '') => (v === null || v === undefined ? '—' : `${v.toLocaleString('en-US')}${suffix}`)

/** Admin: trade-agent pilot metrics (the numbers the pitch and summary report quote). */
export default function AgentMetricsTab() {
  const [days, setDays] = useState(30)
  const [m, setM] = useState<AgentMetrics | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setM(null); setError(null)
    try {
      const res = await fetch(`/api/admin/agent-metrics?days=${days}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Could not load metrics')
      setM(json.metrics)
    } catch (e: any) { setError(e.message) }
  }
  useEffect(() => { load() }, [days])

  if (error) return <div className="rounded-2xl bg-white border p-6 text-sm" style={{ borderColor: LINE, color: '#dc2626' }}>{error}</div>

  const tiles: [string, string, string?][] = m ? [
    ['Requests', fmt(m.requests)],
    ['Quote rate', fmt(m.quote_rate_pct, '%'), 'of buying requests'],
    ['Time to quote', m.time_to_quote_s.median === null ? '—' : `${m.time_to_quote_s.median}s`, m.time_to_quote_s.p90 === null ? undefined : `median · 90% within ${m.time_to_quote_s.p90}s`],
    ['Orders requested', fmt(m.orders.requested), `${fmt(m.orders.quote_to_order_pct, '%')} of quotes`],
    ['Confirmed', fmt(m.orders.confirmed), `${fmt(m.orders.pending)} pending · ${fmt(m.orders.cancelled)} cancelled`],
    ['Buyers', fmt(m.buyers.unique), `${fmt(m.buyers.ordering)} ordering · ${fmt(m.buyers.repeat)} repeat`],
  ] : []

  return (
    <div className="rounded-2xl bg-white border p-6 space-y-6" style={{ borderColor: LINE }}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-sm font-black" style={{ color: INK }}>Trade agent metrics</h2>
          <p className="text-xs mt-1" style={{ color: MUTED }}>From every logged agent request. Test and verification runs are excluded.</p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map(d => (
            <button key={d} onClick={() => setDays(d)} className="text-xs font-bold px-3 py-1.5 rounded-lg"
              style={days === d ? { background: INK, color: 'white' } : { background: '#f1f5f9', color: MUTED }}>{d} days</button>
          ))}
          <button onClick={load} className="p-1.5 rounded-lg hover:bg-slate-50" aria-label="Refresh"><RefreshCw className="h-3.5 w-3.5" style={{ color: MUTED }} /></button>
        </div>
      </div>

      {!m ? <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" style={{ color: '#1e40af' }} /></div> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {tiles.map(([label, value, sub]) => (
              <div key={label} className="rounded-xl border p-4" style={{ borderColor: LINE }}>
                <div className="text-xs font-bold" style={{ color: MUTED }}>{label}</div>
                <div className="text-2xl font-black mt-1" style={{ color: INK }}>{value}</div>
                {sub && <div className="text-xs mt-1" style={{ color: MUTED }}>{sub}</div>}
              </div>
            ))}
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-black mb-2" style={{ color: INK }}>Outcomes</h3>
              <table className="w-full text-xs"><tbody>
                {([['Quoted', m.outcomes.quoted], ['Asked a question back', m.outcomes.needs_info], ['Answered a trade question', m.outcomes.answered], ['No matching product', m.outcomes.no_match], ['Failed', m.outcomes.failed]] as const).map(([k, v]) => (
                  <tr key={k} className="border-t" style={{ borderColor: LINE }}><td className="py-1.5" style={{ color: MUTED }}>{k}</td><td className="py-1.5 text-right font-mono" style={{ color: INK }}>{v}</td></tr>
                ))}
              </tbody></table>
            </div>
            <div>
              <h3 className="text-xs font-black mb-2" style={{ color: INK }}>Orders</h3>
              <table className="w-full text-xs"><tbody>
                {([
                  ['Estimated order value', `$${m.orders.est_value_usd.toLocaleString('en-US', { minimumFractionDigits: 2 })}`],
                  ['…of which on demo listings', fmt(m.orders.on_demo_listings)],
                  ['Confirm rate (confirmed vs cancelled)', fmt(m.orders.confirm_rate_pct, '%')],
                  ['Chose pay-later (simulated)', fmt(m.orders.pay_later)],
                ] as const).map(([k, v]) => (
                  <tr key={k} className="border-t" style={{ borderColor: LINE }}><td className="py-1.5" style={{ color: MUTED }}>{k}</td><td className="py-1.5 text-right font-mono" style={{ color: INK }}>{v}</td></tr>
                ))}
              </tbody></table>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-black mb-2" style={{ color: INK }}>Top destinations quoted</h3>
              {m.top_destinations.length === 0 ? <p className="text-xs" style={{ color: MUTED }}>No quotes yet.</p> : (
                <table className="w-full text-xs"><tbody>
                  {m.top_destinations.map(d => (
                    <tr key={d.destination} className="border-t" style={{ borderColor: LINE }}><td className="py-1.5" style={{ color: MUTED }}>{d.destination}</td><td className="py-1.5 text-right font-mono" style={{ color: INK }}>{d.quotes}</td></tr>
                  ))}
                </tbody></table>
              )}
            </div>
            <div>
              <h3 className="text-xs font-black mb-2" style={{ color: INK }}>Requests by channel</h3>
              <table className="w-full text-xs"><tbody>
                {Object.entries(m.by_channel).map(([k, v]) => (
                  <tr key={k} className="border-t" style={{ borderColor: LINE }}><td className="py-1.5 capitalize" style={{ color: MUTED }}>{k}</td><td className="py-1.5 text-right font-mono" style={{ color: INK }}>{v}</td></tr>
                ))}
              </tbody></table>
            </div>
          </div>
          <p className="text-xs" style={{ color: MUTED }}>Quote accuracy (estimate vs final landed cost) needs final invoices from confirmed orders; record them once real orders ship.</p>
        </>
      )}
    </div>
  )
}

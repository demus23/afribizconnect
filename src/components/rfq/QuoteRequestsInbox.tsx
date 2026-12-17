'use client'
import { useEffect, useState } from 'react'
import { Loader2, Send, CheckCircle2, Inbox, Package, MapPin, Clock } from 'lucide-react'

interface Req {
  id: string; title: string; details: string; category: string; quantity: string; unit: string
  deliveryCountry: string; expiresAt: string; createdAt: string; invited: boolean; quoteCount: number
  myQuote: { unitPriceUsd: number; moq: number; leadTimeDays: number; weightKgPerUnit: number; notes: string | null; status: string; validUntil: string } | null
}

const INK = '#0f172a', MUTED = '#64748b', LINE = '#e8edf3', BLUE = '#1e40af'
const input = 'w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-blue-500'
const FIELDS = [
  ['unitPriceUsd', 'Unit price (USD)'],
  ['moq', 'Minimum order'],
  ['leadTimeDays', 'Ready in (days)'],
  ['weightKgPerUnit', 'Weight per unit (kg)'],
  ['validDays', 'Price valid (days)'],
] as const
const COUNTRY: Record<string, string> = { KE: 'Kenya', UG: 'Uganda', TZ: 'Tanzania', ET: 'Ethiopia', NG: 'Nigeria', GH: 'Ghana' }

function QuoteForm({ req, onSaved }: { req: Req; onSaved: () => void }) {
  const q = req.myQuote
  const [form, setForm] = useState<Record<string, string>>({
    unitPriceUsd: q ? String(q.unitPriceUsd) : '', moq: q ? String(q.moq) : '1', leadTimeDays: q ? String(q.leadTimeDays) : '',
    weightKgPerUnit: q ? String(q.weightKgPerUnit) : '', validDays: '14', notes: q?.notes ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const locked = q && q.status !== 'SUBMITTED'

  async function save() {
    setBusy(true); setErrors({}); setMsg(null)
    try {
      const res = await fetch('/api/quote-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rfqId: req.id, ...form }) })
      const json = await res.json()
      if (!res.ok) { setErrors(json.fields ?? {}); setMsg(json.error); return }
      setMsg(json.created ? 'Quote sent. The buyer sees it priced to their door.' : 'Quote updated.')
      onSaved()
    } finally { setBusy(false) }
  }

  if (locked) {
    return <div className="text-xs font-bold" style={{ color: q!.status === 'ACCEPTED' ? '#047857' : MUTED }}>
      {q!.status === 'ACCEPTED' ? 'The buyer accepted your quote. Our team will contact you to confirm.' : 'The buyer chose another quote.'}
    </div>
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {FIELDS.map(([k, label]) => (
          <label key={k} className="text-[11px] font-bold" style={{ color: MUTED }}>{label}
            <input value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} inputMode="decimal"
              className={`${input} mt-1`} style={{ borderColor: errors[k] ? '#dc2626' : LINE, color: INK }} />
            {errors[k] && <span className="block mt-1 font-normal" style={{ color: '#dc2626' }}>{errors[k]}</span>}
          </label>
        ))}
      </div>
      <input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Notes for the buyer (brand, specs, packaging…), optional"
        className={input} style={{ borderColor: LINE, color: INK }} />
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={save} disabled={busy} className="inline-flex items-center gap-1.5 text-xs font-black px-4 py-2 rounded-xl text-white disabled:opacity-50" style={{ background: BLUE }}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}{q ? 'Update quote' : 'Send quote'}
        </button>
        {msg && <span className="text-xs font-bold" style={{ color: Object.keys(errors).length ? '#dc2626' : '#047857' }}>{msg}</span>}
        <span className="text-[11px]" style={{ color: MUTED }}>Price ex-works Dubai. We add freight, duty and taxes for the buyer.</span>
      </div>
    </div>
  )
}

export default function QuoteRequestsInbox() {
  const [data, setData] = useState<{ requests: Req[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const res = await fetch('/api/quote-requests')
    const json = await res.json()
    if (!res.ok) { setError(json.error || 'Could not load requests'); return }
    setData(json)
  }
  useEffect(() => { load() }, [])

  if (error) return <div className="rounded-2xl bg-white border p-6 text-sm" style={{ borderColor: LINE, color: '#dc2626' }}>{error} {error.includes('profile') && <a href="/settings" className="font-bold" style={{ color: BLUE }}>Go to Settings</a>}</div>
  if (!data) return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin" style={{ color: BLUE }} /></div>
  if (!data.requests.length) {
    return (
      <div className="rounded-2xl bg-white border p-10 flex flex-col items-center gap-2 text-center" style={{ borderColor: LINE }}>
        <Inbox className="h-8 w-8" style={{ color: '#cbd5e1' }} />
        <div className="text-sm font-bold" style={{ color: INK }}>No open requests for you right now</div>
        <div className="text-xs max-w-md" style={{ color: MUTED }}>When an African buyer asks for something you sell, it appears here and we email you. Add your products under My Price List and your categories in Settings so we can match you.</div>
      </div>
    )
  }
  return (
    <div className="space-y-4">
      {data.requests.map(r => (
        <div key={r.id} className="rounded-2xl bg-white border p-5 space-y-4" style={{ borderColor: LINE }}>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-black" style={{ color: INK }}>{r.title}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border" style={{ borderColor: '#e2e8f0', color: '#475569' }}>{r.category}</span>
                {r.invited && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: '#eff6ff', color: BLUE }}>INVITED</span>}
                {r.myQuote && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1" style={{ background: '#f0fdf4', color: '#047857' }}><CheckCircle2 className="h-3 w-3" />QUOTED</span>}
              </div>
              <div className="flex items-center gap-4 text-xs flex-wrap" style={{ color: MUTED }}>
                <span className="inline-flex items-center gap-1"><Package className="h-3 w-3" />{r.quantity} {r.unit}</span>
                <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />to {COUNTRY[r.deliveryCountry] ?? r.deliveryCountry}</span>
                <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />open until {new Date(r.expiresAt).toLocaleDateString()}</span>
                <span>{r.quoteCount} quote{r.quoteCount === 1 ? '' : 's'} so far</span>
              </div>
              {r.details && <p className="text-xs max-w-3xl" style={{ color: '#475569' }}>{r.details}</p>}
            </div>
          </div>
          <QuoteForm req={r} onSaved={load} />
        </div>
      ))}
    </div>
  )
}

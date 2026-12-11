'use client'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Upload, Download, Plus, CheckCircle2, AlertCircle, Package } from 'lucide-react'
import { CATEGORIES, CSV_TEMPLATE, parseCatalogCsv, type RowError } from '@/lib/catalog/import'

interface Item {
  id: string; name: string; category: string; unitPriceUsd: number; unit: string; moq: number
  weightKgPerUnit: number; hsCode: string | null; leadTimeDays: number | null; inStockDubai: boolean
  isActive: boolean; isDemo: boolean
}

const INK = '#0f172a', MUTED = '#64748b', LINE = '#e8edf3', BLUE = '#1e40af'
const card = 'rounded-2xl bg-white border p-6'
const input = 'w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-blue-500'
const btn = 'inline-flex items-center gap-1.5 text-xs font-black px-3 py-2 rounded-xl disabled:opacity-50'

const EMPTY = { name: '', category: 'Electronics', unit_price_usd: '', unit: 'piece', moq: '1', weight_kg_per_unit: '', hs_code: '', lead_time_days: '', in_stock_dubai: 'yes' }

/** Price-list manager. Without businessId: the signed-in user's own business. With it (admin): that business. */
export default function CatalogManager({ businessId }: { businessId?: string }) {
  const [data, setData] = useState<{ business: { id: string; name: string; city?: string | null } | null; items: Item[]; message?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [csv, setCsv] = useState('')
  const [mode, setMode] = useState<'append' | 'replace'>('append')
  const [preview, setPreview] = useState<{ valid: number; total: number; errors: RowError[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [formErrors, setFormErrors] = useState<RowError[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const qs = businessId ? `?businessId=${encodeURIComponent(businessId)}` : ''

  async function load() {
    setError(null)
    try {
      const res = await fetch(`/api/catalog${qs}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Could not load the price list')
      setData(json)
    } catch (e: any) { setError(e.message) }
  }
  useEffect(() => { setData(null); load() }, [businessId])

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = 'afribizconnect-price-list-template.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  async function onFile(f?: File) {
    if (!f) return
    const text = await f.text()
    setCsv(text); setPreview(null); setNotice(null)
  }

  function check() {
    const r = parseCatalogCsv(csv)
    setPreview({ valid: r.items.length, total: r.total, errors: r.errors })
  }

  async function importCsv() {
    setBusy(true); setNotice(null)
    try {
      const res = await fetch('/api/catalog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv, mode, businessId }) })
      const json = await res.json()
      if (!res.ok) { setPreview({ valid: json.valid ?? 0, total: json.total ?? 0, errors: json.errors ?? [{ row: 0, field: '', message: json.error }] }); return }
      setNotice(`Imported ${json.created} product${json.created === 1 ? '' : 's'}${json.deactivated ? `; ${json.deactivated} older listing${json.deactivated === 1 ? '' : 's'} switched off` : ''}.`)
      setCsv(''); setPreview(null); if (fileRef.current) fileRef.current.value = ''
      await load()
    } finally { setBusy(false) }
  }

  async function addOne() {
    setBusy(true); setFormErrors([]); setNotice(null)
    try {
      const res = await fetch('/api/catalog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: form, businessId }) })
      const json = await res.json()
      if (!res.ok) { setFormErrors(json.errors ?? [{ row: 1, field: '', message: json.error }]); return }
      setForm(EMPTY); setNotice(`Added ${form.name}.`)
      await load()
    } finally { setBusy(false) }
  }

  async function toggle(item: Item) {
    const res = await fetch('/api/catalog', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, isActive: !item.isActive, businessId }) })
    if (res.ok) await load()
    else setError((await res.json()).error || 'Could not update')
  }

  if (error) return <div className={card} style={{ borderColor: LINE, color: '#dc2626' }}>{error}</div>
  if (!data) return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin" style={{ color: BLUE }} /></div>
  if (!data.business) {
    return (
      <div className={card} style={{ borderColor: LINE }}>
        <div className="flex items-center gap-2 text-sm font-black" style={{ color: INK }}><Package className="h-4 w-4" />No business profile yet</div>
        <p className="text-sm mt-2" style={{ color: MUTED }}>{data.message ?? 'Create your business profile first.'} <a href="/settings" className="font-bold" style={{ color: BLUE }}>Go to Settings</a></p>
      </div>
    )
  }

  const active = data.items.filter(i => i.isActive)
  const fieldErr = (f: string) => formErrors.find(e => e.field === f)?.message

  return (
    <div className="space-y-5">
      {notice && <div className="rounded-xl px-4 py-3 text-sm font-bold flex items-center gap-2" style={{ background: '#f0fdf4', color: '#047857' }}><CheckCircle2 className="h-4 w-4" />{notice}</div>}

      <div className={card} style={{ borderColor: LINE }}>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="text-sm font-black" style={{ color: INK }}>Upload a price list</h2>
            <p className="text-xs mt-1" style={{ color: MUTED }}>CSV with one product per row. The trade agent quotes buyers from these prices, so weight per unit must be right: freight is priced from it.</p>
          </div>
          <button onClick={downloadTemplate} className={btn} style={{ background: '#f1f5f9', color: INK }}><Download className="h-3.5 w-3.5" />Download template</button>
        </div>

        <div className="mt-4 grid gap-3">
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={e => onFile(e.target.files?.[0])} className="text-sm" />
          <textarea value={csv} onChange={e => { setCsv(e.target.value); setPreview(null) }} rows={5} placeholder="…or paste CSV here, or copy the cells from Excel including the header row (first row: name,category,unit_price_usd,unit,moq,weight_kg_per_unit,hs_code,lead_time_days,in_stock_dubai,keywords)"
            className={`${input} font-mono text-xs`} style={{ borderColor: LINE }} />
          <div className="flex items-center gap-3 flex-wrap">
            <select value={mode} onChange={e => setMode(e.target.value as 'append' | 'replace')} className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: LINE }}>
              <option value="append">Add to my current list</option>
              <option value="replace">Replace my current list (older items switched off)</option>
            </select>
            <button onClick={check} disabled={!csv.trim()} className={btn} style={{ background: '#f1f5f9', color: INK }}>Check file</button>
            <button onClick={importCsv} disabled={busy || !preview || preview.errors.length > 0 || preview.valid === 0} className={btn} style={{ background: BLUE, color: 'white' }}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}Import {preview?.valid ? `${preview.valid} product${preview.valid === 1 ? '' : 's'}` : ''}
            </button>
          </div>
          {preview && (
            preview.errors.length === 0
              ? <p className="text-xs font-bold" style={{ color: '#047857' }}>{preview.valid} of {preview.total} rows are valid. Ready to import.</p>
              : <div className="rounded-xl p-3 text-xs" style={{ background: '#fef2f2', color: '#991b1b' }}>
                  <div className="font-black flex items-center gap-1.5 mb-1"><AlertCircle className="h-3.5 w-3.5" />{preview.errors.length} problem{preview.errors.length === 1 ? '' : 's'} to fix. Nothing is imported until every row is valid.</div>
                  <ul className="space-y-0.5">{preview.errors.slice(0, 20).map((e, i) => <li key={i}>Row {e.row}{e.field ? ` · ${e.field}` : ''}: {e.message}</li>)}</ul>
                  {preview.errors.length > 20 && <div className="mt-1">…and {preview.errors.length - 20} more</div>}
                </div>
          )}
        </div>
      </div>

      <div className={card} style={{ borderColor: LINE }}>
        <h2 className="text-sm font-black mb-3" style={{ color: INK }}>Add one product</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {([
            ['name', 'Product name', 'col-span-2'], ['unit_price_usd', 'Unit price (USD)', ''], ['unit', 'Unit', ''],
            ['moq', 'Minimum order qty', ''], ['weight_kg_per_unit', 'Weight per unit (kg)', ''], ['hs_code', 'HS code (optional)', ''], ['lead_time_days', 'Lead time (days)', ''],
          ] as const).map(([k, label, span]) => (
            <label key={k} className={`text-xs ${span}`} style={{ color: MUTED }}>{label}
              <input value={(form as any)[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} className={`${input} mt-1`} style={{ borderColor: fieldErr(k) ? '#dc2626' : LINE, color: INK }} />
              {fieldErr(k) && <span className="text-[11px]" style={{ color: '#dc2626' }}>{fieldErr(k)}</span>}
            </label>
          ))}
          <label className="text-xs" style={{ color: MUTED }}>Category
            <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} className={`${input} mt-1`} style={{ borderColor: LINE, color: INK }}>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="text-xs" style={{ color: MUTED }}>In stock in Dubai
            <select value={form.in_stock_dubai} onChange={e => setForm({ ...form, in_stock_dubai: e.target.value })} className={`${input} mt-1`} style={{ borderColor: LINE, color: INK }}>
              <option value="yes">Yes</option><option value="no">No</option>
            </select>
          </label>
        </div>
        <button onClick={addOne} disabled={busy || !form.name.trim()} className={`${btn} mt-4`} style={{ background: BLUE, color: 'white' }}><Plus className="h-3.5 w-3.5" />Add product</button>
      </div>

      <div className={card} style={{ borderColor: LINE }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-black" style={{ color: INK }}>{data.business.name} · price list</h2>
          <span className="text-xs" style={{ color: MUTED }}>{active.length} active · {data.items.length - active.length} switched off</span>
        </div>
        {data.items.length === 0 ? (
          <p className="text-sm py-6 text-center" style={{ color: MUTED }}>No products yet. Upload a CSV or add one above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr style={{ color: MUTED }} className="text-left">
                {['Product', 'Category', 'Price', 'MOQ', 'kg/unit', 'HS code', 'Dubai stock', ''].map(h => <th key={h} className="py-2 pr-3 font-bold">{h}</th>)}
              </tr></thead>
              <tbody>
                {data.items.map(i => (
                  <tr key={i.id} className="border-t" style={{ borderColor: LINE, opacity: i.isActive ? 1 : 0.5 }}>
                    <td className="py-2 pr-3 font-bold" style={{ color: INK }}>{i.name}{i.isDemo && <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ color: '#b45309', border: '1px solid #fcd34d' }}>DEMO</span>}</td>
                    <td className="py-2 pr-3" style={{ color: MUTED }}>{i.category}</td>
                    <td className="py-2 pr-3 font-mono" style={{ color: INK }}>${i.unitPriceUsd.toFixed(2)} / {i.unit}</td>
                    <td className="py-2 pr-3 font-mono">{i.moq}</td>
                    <td className="py-2 pr-3 font-mono">{i.weightKgPerUnit}</td>
                    <td className="py-2 pr-3 font-mono" style={{ color: i.hsCode ? INK : '#b45309' }}>{i.hsCode ?? 'missing'}</td>
                    <td className="py-2 pr-3">{i.inStockDubai ? 'Yes' : 'No'}</td>
                    <td className="py-2 text-right">
                      <button onClick={() => toggle(i)} className="text-xs font-bold" style={{ color: i.isActive ? MUTED : BLUE }}>{i.isActive ? 'Switch off' : 'Switch on'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

'use client'
import { useEffect, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import CatalogManager from '@/components/catalog/CatalogManager'

interface Supplier { id: string; name: string; city: string | null; country: string; type: string; verificationStatus: string; _count: { catalogItems: number } }

/** Admin: pick any business and manage its price list. */
export default function AdminCatalogTab() {
  const [q, setQ] = useState('')
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null)
  const [picked, setPicked] = useState<Supplier | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/catalog?suppliers=1${q ? `&q=${encodeURIComponent(q)}` : ''}`)
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Could not load businesses')
        setSuppliers(json.suppliers)
      } catch (e: any) { setError(e.message) }
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  if (error) return <div className="rounded-2xl bg-white border p-6 text-sm" style={{ borderColor: '#e8edf3', color: '#dc2626' }}>{error}</div>

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white border p-6" style={{ borderColor: '#e8edf3' }}>
        <h2 className="text-sm font-black" style={{ color: '#0f172a' }}>Supplier price lists</h2>
        <p className="text-xs mt-1 mb-4" style={{ color: '#64748b' }}>Pick a business to upload or manage its price list. Suppliers can also do this themselves under My Price List.</p>
        <div className="relative mb-3">
          <Search className="h-4 w-4 absolute left-3 top-2.5" style={{ color: '#94a3b8' }} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search businesses" className="w-full rounded-lg border pl-9 pr-3 py-2 text-sm outline-none" style={{ borderColor: '#e8edf3' }} />
        </div>
        {!suppliers ? <Loader2 className="h-4 w-4 animate-spin" style={{ color: '#1e40af' }} /> : (
          <div className="flex flex-wrap gap-2">
            {suppliers.map(s => (
              <button key={s.id} onClick={() => setPicked(s)} className="text-xs font-bold px-3 py-1.5 rounded-lg border"
                style={picked?.id === s.id ? { background: '#0f172a', color: 'white', borderColor: '#0f172a' } : { background: 'white', color: '#334155', borderColor: '#e2e8f0' }}>
                {s.name} <span style={{ opacity: 0.6 }}>· {s._count.catalogItems}</span>
              </button>
            ))}
            {suppliers.length === 0 && <span className="text-xs" style={{ color: '#94a3b8' }}>No businesses match.</span>}
          </div>
        )}
      </div>
      {picked && <CatalogManager key={picked.id} businessId={picked.id} />}
    </div>
  )
}

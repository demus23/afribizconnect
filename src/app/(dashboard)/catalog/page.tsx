'use client'
import CatalogManager from '@/components/catalog/CatalogManager'

export default function CatalogPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight" style={{ color: '#0f172a' }}>My Price List</h1>
        <p className="text-sm mt-1" style={{ color: '#64748b' }}>Products and prices the AfriBiz Trade Agent quotes to buyers across Africa.</p>
      </div>
      <CatalogManager />
    </div>
  )
}

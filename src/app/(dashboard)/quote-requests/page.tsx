'use client'
import QuoteRequestsInbox from '@/components/rfq/QuoteRequestsInbox'

export default function QuoteRequestsPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight" style={{ color: '#0f172a' }}>Quote Requests</h1>
        <p className="text-sm mt-1" style={{ color: '#64748b' }}>Buyers across Africa asking for products you sell. Send a price and we show it to them delivered to their door.</p>
      </div>
      <QuoteRequestsInbox />
    </div>
  )
}

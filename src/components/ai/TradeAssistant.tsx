'use client'
import { useState, useRef, useEffect, Fragment, type ReactNode } from 'react'
import { whatsappLink, WHATSAPP_DISPLAY } from '@/lib/whatsapp-link'
import { X, Send, Loader2, User, Minimize2, Maximize2, Sparkles, Plane, Ship, Megaphone, MessageCircle, ChevronDown, ChevronUp, CheckCircle2, ShieldCheck, FileText, Boxes, CalendarClock } from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Landed {
  product: string
  supplier: string
  quantity: number
  destination: string
  shipping_mode: 'air' | 'sea'
  transit_days: [number, number]
  breakdown_usd: {
    goods: number; freight: number; insurance: number; duty: number; duty_rate: number
    levies: { label: string; usd: number }[]
    taxes: { label: string; usd: number }[]
  }
  landed_total_usd: number
  landed_per_unit_usd: number
  landed_total_local: number
  landed_per_unit_local?: number
  local_currency: string
  fx_live: boolean
  demo_data?: boolean
}

interface QuoteOption {
  rank: number
  catalog_item_id: string
  supplier: string
  quantity?: number
  shipping_mode?: string
  landed_total_usd: number
  reason: string
  landed?: Landed
  pool?: { other_orders: number; pooled_weight_kg: number; freight_alone_usd: number; freight_pooled_usd: number; saving_usd: number; window_days: number } | null
  credit?: {
    simulated: true; eligible: boolean; score: number; limit_usd: number; reason?: string; next_step: string | null
    options: { terms: 'net30' | 'net60'; days: number; fee_rate: number; fee_usd: number; total_usd: number }[]
  } | null
}

interface Message {
  role: 'user' | 'assistant'
  content: string
  requestId?: string
  status?: string
  options?: QuoteOption[]
  orderedRank?: number
  canSource?: boolean
  sourced?: { invited: number }
}

// ─── Constants ────────────────────────────────────────────────────────────────

const GOLD = '#C9A84C', INK = '#E8EDF5', MUTED = '#8A94A8', PANEL = '#0F1629', CARD = '#1A2540', BASE = '#0A0E1A', GREEN = '#00D4AA'

const SUGGESTIONS = [
  { label: '200 solar lanterns to Nairobi', buy: true },
  { label: 'Nahitaji mafuta ya kupikia lita 5, vipande 300, Kampala', buy: true },
  { label: '50 brake pad sets to Addis Ababa', buy: true },
  { label: 'Import duty on electronics into Nigeria?', buy: false },
  { label: 'What Incoterm protects me as a buyer?', buy: false },
]

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const local = (n: number, cur: string) => `${cur} ${Math.round(n).toLocaleString('en-US')}`

// ─── Light formatter: *bold*, **bold**, "## heading", "- bullet" (no raw HTML) ─

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g).map((part, i) =>
    /^\*\*[^*]+\*\*$/.test(part) ? <strong key={i}>{part.slice(2, -2)}</strong>
    : /^\*[^*\n]+\*$/.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong>
    : <Fragment key={i}>{part}</Fragment>,
  )
}

function Formatted({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i) => {
        const t = line.trim()
        if (!t) return <div key={i} style={{ height: '6px' }} />
        if (/^#{1,4}\s/.test(t)) return <div key={i} style={{ fontWeight: 700, fontSize: '13px', margin: '4px 0 2px' }}>{inline(t.replace(/^#{1,4}\s/, ''))}</div>
        if (/^[-•]\s/.test(t)) return <div key={i} style={{ display: 'flex', gap: '6px' }}><span style={{ color: GOLD }}>•</span><span>{inline(t.slice(2))}</span></div>
        return <div key={i}>{inline(line)}</div>
      })}
    </>
  )
}

// ─── Quote card ───────────────────────────────────────────────────────────────

function QuoteCard({ option, requestId, ordered, disabled, onOrder }: { option: QuoteOption; requestId: string; ordered: boolean; disabled: boolean; onOrder: (terms: string) => void }) {
  const [open, setOpen] = useState(false)
  const [terms, setTerms] = useState<string>('upfront')
  const credit = option.credit
  const chosen = credit?.options.find(c => c.terms === terms)
  const l = option.landed
  const mode = (l?.shipping_mode ?? option.shipping_mode) === 'sea' ? 'sea' : 'air'
  const b = l?.breakdown_usd

  return (
    <div style={{ background: BASE, border: `1px solid ${ordered ? GREEN : '#22304F'}`, borderRadius: '10px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
        <div style={{ width: '22px', height: '22px', borderRadius: '6px', background: GOLD, color: BASE, fontSize: '11px', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{option.rank}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: INK, lineHeight: 1.35 }}>{l?.product ?? 'Option'}</div>
          <div style={{ fontSize: '11px', color: MUTED, display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px', flexWrap: 'wrap' }}>
            {l?.demo_data
              ? <><span>{option.supplier}</span><span style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.04em', color: '#F5B041', border: '1px solid #F5B04155', borderRadius: '4px', padding: '1px 5px' }}>DEMO LISTING · NOT VERIFIED</span></>
              : <><ShieldCheck size={11} color={GREEN} /> {option.supplier}</>}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
        <div>
          <div style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.06em', color: MUTED, marginBottom: '1px' }}>ESTIMATED LANDED COST</div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: GOLD, fontFamily: '"JetBrains Mono",monospace' }}>
            {l ? local(l.landed_total_local, l.local_currency) : usd(option.landed_total_usd)}
          </div>
          <div style={{ fontSize: '11px', color: MUTED, fontFamily: '"JetBrains Mono",monospace' }}>
            {usd(option.landed_total_usd)}{l ? ` · ${l.landed_per_unit_local ? local(l.landed_per_unit_local, l.local_currency) : usd(l.landed_per_unit_usd)} / unit` : ''}
          </div>
        </div>
        {l && (
          <div style={{ fontSize: '11px', color: INK, display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
            {mode === 'sea' ? <Ship size={12} color={GOLD} /> : <Plane size={12} color={GOLD} />}
            {l.transit_days[0]}–{l.transit_days[1]} days
          </div>
        )}
      </div>

      <div style={{ fontSize: '11px', color: MUTED, lineHeight: 1.45 }}>{option.reason}</div>

      {b && l && (
        <>
          <button onClick={() => setOpen(o => !o)} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: GOLD, fontSize: '11px', display: 'flex', alignItems: 'center', gap: '3px' }}>
            {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />} Cost breakdown
          </button>
          {open && (
            <div style={{ fontSize: '11px', color: INK, fontFamily: '"JetBrains Mono",monospace', display: 'flex', flexDirection: 'column', gap: '3px', borderTop: '1px solid #22304F', paddingTop: '8px' }}>
              {[
                [`Goods (${l.quantity})`, b.goods],
                [`Freight (${mode})`, b.freight],
                ['Insurance', b.insurance],
                [`Duty (${Math.round(b.duty_rate * 100)}%)`, b.duty],
                ...b.levies.map(x => [x.label, x.usd] as [string, number]),
                ...b.taxes.map(x => [x.label, x.usd] as [string, number]),
              ].map(([k, v]) => (
                <div key={String(k)} style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: MUTED }}>{k}</span><span>{usd(Number(v))}</span></div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px solid #22304F', paddingTop: '4px', marginTop: '2px' }}>
                <span>Landed total</span><span>{usd(l.landed_total_usd)}</span>
              </div>
              <div style={{ color: MUTED, fontFamily: 'inherit', fontSize: '10px', marginTop: '2px' }}>Estimate, not a confirmed offer · {l.fx_live ? 'live FX' : 'reference FX'} · to {l.destination}{l.demo_data ? ' · demo price list' : ''}</div>
            </div>
          )}
        </>
      )}

      {option.pool && (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', background: `${GREEN}12`, border: `1px solid ${GREEN}33`, borderRadius: '8px', padding: '8px 10px', fontSize: '11px', color: INK, lineHeight: 1.45 }}>
          <Boxes size={13} color={GREEN} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span><strong>Shared shipment:</strong> {option.pool.other_orders} other order{option.pool.other_orders === 1 ? '' : 's'} to {l?.destination} by {mode} in the last {option.pool.window_days} days. Pooling cuts freight from {usd(option.pool.freight_alone_usd)} to about {usd(option.pool.freight_pooled_usd)}, saving ~{usd(option.pool.saving_usd)} (estimate).</span>
        </div>
      )}

      {credit && !ordered && (
        <div style={{ border: '1px solid #22304F', borderRadius: '8px', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: INK, fontWeight: 700 }}>
            <CalendarClock size={13} color={GOLD} /> Payment
            <span style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.04em', color: '#F5B041', border: '1px solid #F5B04155', borderRadius: '4px', padding: '1px 5px' }}>PAY-LATER SIMULATED · NO LENDER</span>
          </div>
          {credit.eligible ? (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[{ terms: 'upfront', label: 'Pay upfront' }, ...credit.options.map(c => ({ terms: c.terms, label: `${c.days} days · +${usd(c.fee_usd)}` }))].map(t => (
                <button key={t.terms} onClick={() => setTerms(t.terms)} disabled={disabled}
                  style={{ fontSize: '11px', padding: '5px 9px', borderRadius: '6px', cursor: 'pointer', border: `1px solid ${terms === t.terms ? GOLD : '#22304F'}`, background: terms === t.terms ? `${GOLD}22` : 'transparent', color: terms === t.terms ? GOLD : MUTED, fontWeight: 600 }}>
                  {t.label}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '11px', color: MUTED }}>Pay-later not available yet: {credit.reason}</div>
          )}
          <div style={{ fontSize: '10px', color: MUTED }}>Platform score {credit.score}/100{credit.limit_usd ? ` · limit ${usd(credit.limit_usd)}` : ''}{chosen ? ` · total ${usd(chosen.total_usd)} due in ${chosen.days} days` : ''}</div>
        </div>
      )}

      <a href={`/api/agent/documents?requestId=${encodeURIComponent(requestId)}&rank=${option.rank}`} target="_blank" rel="noopener noreferrer"
        style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: GOLD, textDecoration: 'none' }}>
        <FileText size={12} /> Customs documents (draft invoice, packing list, checklist)
      </a>

      <button onClick={() => onOrder(terms)} disabled={disabled || ordered}
        style={{ marginTop: '2px', padding: '8px', borderRadius: '8px', border: 'none', cursor: disabled || ordered ? 'default' : 'pointer', fontSize: '12px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
          background: ordered ? `${GREEN}22` : GOLD, color: ordered ? GREEN : BASE, opacity: disabled && !ordered ? 0.35 : 1 }}>
        {ordered ? <><CheckCircle2 size={13} /> Pending confirmation</> : `Request order · option ${option.rank}${chosen ? ` · ${chosen.days} days` : ''}`}
      </button>
    </div>
  )
}

// ─── Panel ────────────────────────────────────────────────────────────────────

export default function TradeAssistant() {
  const [open, setOpen]         = useState(false)
  const [mini, setMini]         = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput]       = useState('')
  const [loading, setLoading]   = useState(false)
  const [ordering, setOrdering] = useState<string | null>(null)
  const [sourcing, setSourcing] = useState<string | null>(null)
  const [pulse, setPulse]       = useState(true)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef  = useRef<HTMLInputElement>(null)

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, loading])
  useEffect(() => { if (open) { setTimeout(() => inputRef.current?.focus(), 100); setPulse(false) } }, [open])

  async function send(text?: string) {
    const content = (text || input).trim()
    if (!content || loading) return
    setInput('')
    const next: Message[] = [...messages, { role: 'user', content }]
    setMessages(next)
    setLoading(true)
    try {
      const res  = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.map(m => ({ role: m.role, content: m.content })) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Request failed')
      setMessages(p => [...p, { role: 'assistant', content: data.replyText, requestId: data.requestId, status: data.status, options: data.options, canSource: data.canSource }])
    } catch (e: any) {
      setMessages(p => [...p, { role: 'assistant', content: e?.message || 'Sorry, something went wrong. Please try again.' }])
    } finally { setLoading(false) }
  }

  async function order(msgIndex: number, requestId: string, rank: number, paymentTerms: string) {
    setOrdering(requestId)
    try {
      const res = await fetch('/api/agent/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId, rank, paymentTerms }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Order failed')
      setMessages(p => [
        ...p.map((m, i) => (i === msgIndex ? { ...m, orderedRank: rank } : m)),
        { role: 'assistant', content: `Order request recorded for option ${rank} (${data.supplier}, estimated ${usd(data.landed_total_usd)} landed). ${data.payment?.terms && data.payment.terms !== 'upfront' ? `Payment terms: ${data.payment.days} days (simulated pay-later, no lender connected). ` : ''}Status: pending confirmation. No payment has been taken and nothing has shipped. Our team will confirm stock, final freight and price before anything moves.` },
      ])
    } catch (e: any) {
      setMessages(p => [...p, { role: 'assistant', content: e?.message || 'Could not place the order. Please try again.' }])
    } finally { setOrdering(null) }
  }

  async function askSuppliers(msgIndex: number, requestId: string) {
    setSourcing(requestId)
    try {
      const res = await fetch('/api/agent/rfq', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not send the request')
      setMessages(p => [
        ...p.map((m, i) => (i === msgIndex ? { ...m, sourced: { invited: data.invited } } : m)),
        { role: 'assistant', content: data.invited
            ? `Sent to ${data.invited} supplier${data.invited === 1 ? '' : 's'}. Their quotes will appear under **RFQ Desk**, priced to your door, and we'll email you when one arrives.`
            : 'Request saved. No supplier on AfriBizConnect sells this yet, so our team will source it and add quotes under **RFQ Desk**.' },
      ])
    } catch (e: any) {
      setMessages(p => [...p, { role: 'assistant', content: e?.message || 'Could not send the request. Please try again.' }])
    } finally { setSourcing(null) }
  }

  const avatar = (role: Message['role']) => (
    <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: role === 'user' ? CARD : `linear-gradient(135deg,${GOLD},#E8B84B)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {role === 'user' ? <User size={12} color={GOLD} /> : <Sparkles size={12} color={BASE} />}
    </div>
  )

  return (
    <>
      {!open && (
        <button onClick={() => setOpen(true)} aria-label="Open trade agent"
          style={{ position: 'fixed', bottom: '24px', right: '24px', zIndex: 1000, width: '56px', height: '56px', borderRadius: '50%', background: `linear-gradient(135deg,${GOLD},#E8B84B)`, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(201,168,76,0.4)' }}>
          <Sparkles size={22} color={BASE} />
          {pulse && <span style={{ position: 'absolute', inset: '-4px', borderRadius: '50%', border: `2px solid ${GOLD}`, animation: 'pingAI 2s ease-out infinite', opacity: 0 }} />}
        </button>
      )}
      <style>{`@keyframes pingAI{0%{transform:scale(1);opacity:0.6}100%{transform:scale(1.6);opacity:0}}@keyframes spinAI{to{transform:rotate(360deg)}}`}</style>

      {open && (
        <div style={{ position: 'fixed', bottom: '24px', right: '24px', zIndex: 1000, width: mini ? '280px' : 'min(420px, calc(100vw - 32px))', height: mini ? '56px' : 'min(620px, calc(100vh - 48px))', background: PANEL, border: `1px solid ${CARD}`, borderRadius: '16px', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 80px rgba(0,0,0,0.6)', transition: 'all 0.3s', overflow: 'hidden', fontFamily: '"Inter",system-ui,sans-serif' }}>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '14px 16px', borderBottom: mini ? 'none' : `1px solid ${CARD}`, flexShrink: 0 }}>
            {avatar('assistant')}
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: INK }}>AfriBiz Trade Agent</div>
              {!mini && <div style={{ fontSize: '10px', color: GREEN }}>● Sources Dubai suppliers · estimates landed cost</div>}
            </div>
            {!mini && (
              <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" title={`Chat with the agent on WhatsApp: ${WHATSAPP_DISPLAY}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '10px', fontWeight: 800, padding: '5px 9px', borderRadius: '999px', background: '#25D36622', border: '1px solid #25D36666', color: '#25D366', textDecoration: 'none' }}>
                <MessageCircle size={12} /> WhatsApp
              </a>
            )}
            <button onClick={() => setMini(m => !m)} aria-label={mini ? 'Expand' : 'Minimise'} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#4A5568' }}>
              {mini ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
            </button>
            <button onClick={() => setOpen(false)} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#4A5568' }}>
              <X size={14} />
            </button>
          </div>

          {!mini && (
            <>
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {messages.length === 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                      {avatar('assistant')}
                      <div style={{ background: CARD, borderRadius: '12px 12px 12px 4px', padding: '12px 14px', fontSize: '13px', color: INK, lineHeight: 1.5 }}>
                        Tell me what you want to buy, how many, and where to deliver. I find Dubai suppliers and estimate the full cost to your door: freight, duty, VAT and FX. Any language works.
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {SUGGESTIONS.map(s => (
                        <button key={s.label} onClick={() => send(s.label)}
                          style={{ textAlign: 'left', padding: '8px 12px', background: 'transparent', border: `1px solid ${CARD}`, borderRadius: '8px', fontSize: '11px', color: s.buy ? GOLD : MUTED, cursor: 'pointer' }}
                          onMouseEnter={e => (e.currentTarget.style.background = CARD)}
                          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                          {s.buy ? '🛒 ' : '❓ '}{s.label}
                        </button>
                      ))}
                    </div>
                    <a href={whatsappLink('200 solar lanterns to Nairobi')} target="_blank" rel="noopener noreferrer"
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px', padding: '9px 12px', borderRadius: '8px', background: '#25D36614', border: '1px solid #25D36644', color: INK, fontSize: '11px', textDecoration: 'none' }}>
                      <MessageCircle size={14} color="#25D366" />
                      <span>Prefer WhatsApp? Message the same agent on <b style={{ color: '#25D366' }}>{WHATSAPP_DISPLAY}</b>.</span>
                    </a>
                  </div>
                )}

                {messages.map((m, i) => (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', flexDirection: m.role === 'user' ? 'row-reverse' : 'row' }}>
                      {avatar(m.role)}
                      <div style={{ background: m.role === 'user' ? `${GOLD}14` : CARD, border: m.role === 'user' ? `1px solid ${GOLD}33` : 'none', borderRadius: m.role === 'user' ? '12px 12px 4px 12px' : '12px 12px 12px 4px', padding: '10px 14px', fontSize: '12px', color: INK, lineHeight: 1.6, maxWidth: '85%' }}>
                        {m.role === 'assistant' && m.options?.length ? (
                          <span>{m.content.split('\n')[0]}</span>
                        ) : m.role === 'assistant' ? <Formatted text={m.content} /> : <span style={{ whiteSpace: 'pre-wrap' }}>{m.content}</span>}
                      </div>
                    </div>
                    {m.role === 'assistant' && m.requestId && !!m.options?.length && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingLeft: '36px' }}>
                        {m.options.map(o => (
                          <QuoteCard key={o.rank} option={o} requestId={m.requestId!} ordered={m.orderedRank === o.rank}
                            disabled={m.orderedRank !== undefined || ordering === m.requestId}
                            onOrder={terms => order(i, m.requestId!, o.rank, terms)} />
                        ))}
                      </div>
                    )}
                    {m.role === 'assistant' && m.requestId && m.canSource && (
                      <div style={{ paddingLeft: '36px' }}>
                        <button onClick={() => askSuppliers(i, m.requestId!)} disabled={!!m.sourced || sourcing === m.requestId}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 800, padding: '7px 12px', borderRadius: '10px', cursor: m.sourced ? 'default' : 'pointer', background: m.sourced ? 'transparent' : `${GOLD}1F`, border: `1px solid ${GOLD}55`, color: GOLD, opacity: sourcing === m.requestId ? 0.6 : 1 }}>
                          {sourcing === m.requestId ? <Loader2 size={12} style={{ animation: 'spinAI 1s linear infinite' }} /> : m.sourced ? <CheckCircle2 size={12} /> : <Megaphone size={12} />}
                          {m.sourced ? 'Sent to suppliers' : m.options?.length ? 'Ask more suppliers for quotes' : 'Ask suppliers for quotes'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}

                {loading && (
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                    {avatar('assistant')}
                    <div style={{ background: CARD, borderRadius: '12px 12px 12px 4px', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: MUTED }}>
                      <Loader2 size={14} color={GOLD} style={{ animation: 'spinAI 1s linear infinite' }} />
                      Searching suppliers and pricing delivery…
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              <div style={{ padding: '12px 16px', borderTop: `1px solid ${CARD}`, display: 'flex', gap: '8px', flexShrink: 0 }}>
                <input ref={inputRef} type="text" value={input} onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
                  placeholder="e.g. 300 power banks to Lagos"
                  style={{ flex: 1, background: BASE, border: `1px solid ${CARD}`, borderRadius: '8px', padding: '10px 12px', fontSize: '12px', color: INK, outline: 'none', fontFamily: 'inherit' }} />
                <button onClick={() => send()} disabled={!input.trim() || loading} aria-label="Send"
                  style={{ width: '36px', height: '36px', borderRadius: '8px', background: GOLD, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: input.trim() && !loading ? 1 : 0.4 }}>
                  <Send size={14} color={BASE} />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}

import { after, NextRequest, NextResponse } from 'next/server'
import { handleBuyerMessage } from '@/lib/agent/handle'
import { createSourcingRequest } from '@/lib/rfq/sourcing'
import { downloadMedia, markRead, sendText, transcribe, verifySignature } from '@/lib/agent/whatsapp'

export const dynamic = 'force-dynamic'
// The reply runs after the 200 response and counts toward this limit; a quote can take over a minute.
export const maxDuration = 300

// WhatsApp retries webhooks; skip message ids already seen by this instance.
const seen = new Set<string>()

/** Meta webhook verification handshake. */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams
  if (p.get('hub.mode') === 'subscribe' && p.get('hub.verify_token') === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(p.get('hub.challenge') ?? '', { status: 200 })
  }
  return new NextResponse('Forbidden', { status: 403 })
}

export async function POST(request: NextRequest) {
  const raw = await request.text()
  if (!verifySignature(raw, request.headers.get('x-hub-signature-256'))) {
    return new NextResponse('Invalid signature', { status: 401 })
  }

  const body = JSON.parse(raw)
  const messages: any[] = body?.entry?.flatMap((e: any) => e.changes?.flatMap((c: any) => c.value?.messages ?? []) ?? []) ?? []

  // Delivery receipts: Meta accepts a send, then reports here if it could not deliver it.
  const statuses: any[] = body?.entry?.flatMap((e: any) => e.changes?.flatMap((c: any) => c.value?.statuses ?? []) ?? []) ?? []
  for (const st of statuses) {
    if (st.status === 'failed') console.error('WhatsApp delivery failed', { to: st.recipient_id, errors: st.errors })
    else console.log('WhatsApp delivery', st.status, st.recipient_id)
  }
  if (!messages.length && !statuses.length) console.log('WhatsApp webhook without messages', raw.slice(0, 500))

  for (const msg of messages) {
    if (seen.has(msg.id)) continue
    seen.add(msg.id)
    if (seen.size > 5000) seen.clear()

    // Reply after responding 200 so Meta doesn't time out and retry.
    after(() => processMessage(msg))
  }

  return NextResponse.json({ ok: true })
}

async function processMessage(msg: any) {
  const from: string = msg.from
  try {
    await markRead(msg.id)

    let text: string | null = null
    if (msg.type === 'text') {
      text = msg.text?.body
    } else if (msg.type === 'audio') {
      const media = await downloadMedia(msg.audio.id)
      text = await transcribe(media.data, media.mimeType)
      if (!text) {
        await sendText(from, 'Sorry, I could not hear that voice note. Please type what you need, how many, and your country.')
        return
      }
    } else if (msg.type === 'image') {
      // Photo search comes later; use the caption if there is one.
      text = msg.image?.caption ?? null
      if (!text) {
        await sendText(from, 'Thanks for the photo. Please add a short description, the quantity and your country.')
        return
      }
    }

    if (!text) {
      await sendText(from, 'Please send a text or voice message describing what you want to buy, how many, and your country.')
      return
    }

    const started = Date.now()
    // Quick replies (a greeting, a question) go out as they are. Only a reply still
    // being worked on after a few seconds, i.e. a real quote, gets a "working on it" note first.
    const working = setTimeout(() => {
      sendText(from, 'Got it, pricing that for you now. This takes about 30 seconds.').catch(() => {})
    }, 4000)
    const result = await handleBuyerMessage({ channel: 'whatsapp', buyerPhone: from, text }).finally(() => clearTimeout(working))
    console.log('WhatsApp reply ready', { ms: Date.now() - started, status: result.status })
    let reply = result.replyText
    // Nothing in the catalog: ask matching suppliers for quotes; their prices come back here.
    if (result.status === 'NO_MATCH' && result.request) {
      const sourced = await createSourcingRequest({ request: result.request, agentRequestId: result.requestId, buyerPhone: from }).catch(e => {
        console.error('Sourcing request failed', e)
        return null
      })
      if (sourced?.ok && sourced.invited > 0) reply += `\n\nI've asked ${sourced.invited} supplier${sourced.invited === 1 ? '' : 's'} for prices. I'll message you here when quotes arrive.`
    }
    await sendText(from, reply)
  } catch (e) {
    console.error('Trade agent failed', e)
    await sendText(from, 'Sorry, something went wrong on our side. A team member will follow up shortly.').catch(() => {})
  }
}

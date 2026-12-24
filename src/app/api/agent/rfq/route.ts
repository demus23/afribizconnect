import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { createSourcingRequest } from '@/lib/rfq/sourcing'
import { ensureBuyerBusiness } from '@/lib/rfq/accounts'

export const dynamic = 'force-dynamic'

/** Sends a dashboard agent request to matching suppliers as a sourcing request (RFQ). Body: { requestId }. */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return NextResponse.json({ error: 'Please sign in' }, { status: 401 })

  const { requestId } = await request.json().catch(() => ({}))
  if (!requestId) return NextResponse.json({ error: 'requestId required' }, { status: 400 })
  const req = await prisma.agentRequest.findUnique({ where: { id: String(requestId) } })
  if (!req || req.userEmail !== user.email) return NextResponse.json({ error: 'Request not found' }, { status: 404 })

  const trace = (req.toolTrace as any[]) ?? []
  const buyerRequest = trace.find(t => t?.tool === 'submit_reply')?.input?.request
  if (!buyerRequest?.product || !(Number(buyerRequest.quantity) > 0)) {
    return NextResponse.json({ error: 'Tell the assistant the product, quantity and country first.' }, { status: 422 })
  }

  const business = await ensureBuyerBusiness(user, buyerRequest.destination_country)
  const result = await createSourcingRequest({ request: buyerRequest, agentRequestId: req.id, buyerBusinessId: business.id })
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 422 })
  return NextResponse.json({ rfqId: result.rfq.id, invited: result.invited, created: result.created })
}

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/agent/admin'
import { inviteSuppliersForRfq } from '@/lib/rfq/sourcing'

export const dynamic = 'force-dynamic'

/** Admin: invite any newly matching suppliers to an RFQ again. Body: { rfqId }. */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!isAdminEmail(user?.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { rfqId } = await request.json().catch(() => ({}))
  if (!rfqId) return NextResponse.json({ error: 'rfqId required' }, { status: 400 })
  const invited = await inviteSuppliersForRfq(String(rfqId))
  return NextResponse.json({ invited })
}

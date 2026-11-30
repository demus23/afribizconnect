import { prisma } from '@/lib/prisma'
import { scoreProfile, type CreditProfile } from './credit-score'

export * from './credit-score'

/** Loads the buyer's record from the database and scores it. */
export async function creditProfileFor(userEmail: string): Promise<CreditProfile> {
  const user = await prisma.user.findUnique({
    where: { email: userEmail },
    select: { createdAt: true, business: { select: { verificationStatus: true, trustScore: true } } },
  })
  const [confirmed, cancelled] = await Promise.all([
    prisma.agentRequest.count({ where: { userEmail, status: 'CONFIRMED' } }),
    prisma.agentRequest.count({ where: { userEmail, status: 'CANCELLED' } }),
  ])
  return scoreProfile({
    verification: user?.business?.verificationStatus ?? null,
    trustScore: user?.business?.trustScore ?? 0,
    accountAgeDays: user ? (Date.now() - user.createdAt.getTime()) / 864e5 : 0,
    confirmedOrders: confirmed,
    cancelledOrders: cancelled,
  })
}

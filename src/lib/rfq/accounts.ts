import { prisma } from '@/lib/prisma'

type AuthUser = { id: string; email?: string | null; user_metadata?: Record<string, any> }

/** The signed-in user's business, created as an importer the first time they request quotes (same as RFQ Desk). */
export async function ensureBuyerBusiness(user: AuthUser, country?: string) {
  let dbUser = await prisma.user.findUnique({ where: { supabaseId: user.id }, include: { business: true } })
  if (!dbUser) {
    dbUser = await prisma.user.create({
      data: { supabaseId: user.id, email: user.email || '', name: user.user_metadata?.full_name || '' },
      include: { business: true },
    })
  }
  if (dbUser!.business) return dbUser!.business
  return prisma.business.create({
    data: {
      userId: dbUser!.id,
      name: user.user_metadata?.full_name || 'My Business',
      slug: `biz-${user.id.slice(0, 8)}-${Date.now()}`,
      type: 'IMPORTER',
      country: country || 'KE',
      trustScore: 0,
      verificationStatus: 'UNVERIFIED',
      paymentTerms: [], targetMarkets: [], categories: [], certifications: [],
    },
  })
}

/** The signed-in user's own business, if any. */
export const businessForEmail = (email: string) =>
  prisma.business.findFirst({ where: { user: { email } }, select: { id: true, name: true, type: true, categories: true } })

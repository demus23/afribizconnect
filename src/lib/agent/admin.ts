// Same admin list as /api/admin/stats (the admin page's data source).
const ADMIN_EMAILS = ['natnael@afribizconnect.com', process.env.ADMIN_EMAIL || ''].filter(Boolean)

export const isAdminEmail = (email?: string | null) => !!email && ADMIN_EMAILS.includes(email)

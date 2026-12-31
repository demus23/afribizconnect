/** The trade agent's public WhatsApp number (digits only, with country code). */
export const WHATSAPP_NUMBER = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '97142599351').replace(/\D/g, '')

/** Shown to people: +971 4 259 9351. */
export const WHATSAPP_DISPLAY = WHATSAPP_NUMBER === '97142599351' ? '+971 4 259 9351' : `+${WHATSAPP_NUMBER}`

/** Opens a WhatsApp chat with the agent, optionally with a message typed in. */
export const whatsappLink = (text?: string) =>
  `https://wa.me/${WHATSAPP_NUMBER}${text ? `?text=${encodeURIComponent(text)}` : ''}`

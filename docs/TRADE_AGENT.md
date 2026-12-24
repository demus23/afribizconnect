# Trade Agent (v1) — Create AI Agents Championship entry

A buyer sends a WhatsApp text or voice note ("Nahitaji taa za sola 200, Nairobi").
The agent finds Dubai suppliers, computes landed cost (goods + freight + insurance +
duty + taxes + FX) and replies with up to 3 ranked options.

```
WhatsApp ──► /api/agent/whatsapp ──► transcribe (voice) ──► runTradeAgent (Claude + tools) ──► reply
                                                              ├─ search_catalog        (CatalogItem table)
                                                              ├─ calculate_landed_cost (src/lib/agent/rates.ts)
                                                              └─ submit_reply          (ends the loop)
Every request is logged in AgentRequest with the full tool trace (use it for demo metrics).
```

## Files

| File | Purpose |
| --- | --- |
| `src/lib/agent/run.ts` | Agent loop: Claude plans, calls tools, finishes with `submit_reply` |
| `src/lib/agent/tools.ts` | Tool schemas + implementations |
| `src/lib/agent/rates.ts` | Freight, duty, tax and FX inputs — **placeholders, replace with real rates** |
| `src/lib/agent/whatsapp.ts` | WhatsApp Cloud API: signature check, send, media download, transcription |
| `src/lib/agent/handle.ts` | Runs the agent and logs to `AgentRequest` |
| `src/app/api/agent/whatsapp/route.ts` | Meta webhook (GET verify, POST messages) |
| `src/app/api/agent/quote/route.ts` | Test endpoint, no WhatsApp needed |
| `src/app/api/agent/chat/route.ts` | Dashboard chat → agent (signed-in users, keeps conversation context) |
| `src/app/api/agent/order/route.ts` + `src/lib/agent/order.ts` | "Request order" button → atomically sets the request to PENDING_CONFIRMATION (no payment or shipment) |
| `src/app/api/admin/agent-orders/route.ts` + `src/components/admin/AgentOrdersTab.tsx` | Admin → Agent orders: list orders, Confirm / Cancel (status only; needs `ADMIN_EMAIL`) |
| `prisma/verify-orders.ts` | `pnpm agent:verify-orders` — checks order records, duplicates and side effects against the real DB |
| `src/components/ai/TradeAssistant.tsx` | Dashboard panel: quote cards, cost breakdown, order button |
| `prisma/seed-catalog.ts` | Demo supplier price lists |

## Setup

1. Add tables: `pnpm prisma db push`
2. Seed demo price lists (after `pnpm db:seed`): `pnpm db:seed-catalog`
3. Env vars (`.env` locally, Vercel settings in production):

| Variable | Needed for |
| --- | --- |
| `ANTHROPIC_API_KEY` | Agent (already set) |
| `AGENT_MODEL` | Optional, default `claude-opus-5-5` |
| `AGENT_TEST_KEY` | Any random string; protects `/api/agent/quote` |
| `OPENEXCHANGERATES_API_KEY` | Live FX (already set; falls back to fixed rates) |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Sending replies |
| `WHATSAPP_VERIFY_TOKEN` | Any string; same value in Meta webhook settings |
| `WHATSAPP_APP_SECRET` | Webhook signature check (required in production) |
| `OPENAI_API_KEY` | Voice-note transcription (optional; without it, voice notes get a "please type" reply) |

4. Test locally:

```bash
curl -X POST http://localhost:3000/api/agent/quote \
  -H "x-agent-key: $AGENT_TEST_KEY" -H "Content-Type: application/json" \
  -d '{"message":"Nahitaji taa za sola 200 kwa duka langu Nairobi"}'
```

5. WhatsApp: in Meta for Developers → WhatsApp → Configuration, set the callback URL to
   `https://<your-domain>/api/agent/whatsapp`, the verify token to `WHATSAPP_VERIFY_TOKEN`,
   and subscribe to `messages`.

## Before real buyers

- Replace every number in `rates.ts` with Aramex / CrossBorderCart contract rates and current tariffs.
- Replace demo catalog with real supplier price lists.
- Next steps: conversation memory ("reply 2 to order"), order + escrow, container pooling, customs docs, trade-credit offer.

## Demo data

Demo labelling is now per catalog row (see "Supplier price lists" below).
"verified", quote cards show **DEMO LISTING · NOT VERIFIED**, and prices are labelled as estimates. Set
`AGENT_DEMO_DATA=false` only when real supplier price lists and verification are in place.

## Demo features (championship)

| Feature | Where | How it works |
| --- | --- | --- |
| Customs documents | "Customs documents" link on each quote card and in Admin → Agent orders | `/api/agent/documents` renders a printable draft pack: pro forma / draft commercial invoice, packing list, destination import checklist (`src/lib/agent/customs.ts`), landed-cost estimate. Marked DRAFT; fields only the supplier can know are left "To be completed". |
| Customs questions | Agent tool `get_customs_requirements` | Agent lists documents and permits per country and category from `customs.ts`, never from memory. |
| Shared shipment pooling | "Shared shipment" line on quote cards; pool chips in the admin inbox | `src/lib/agent/pooling.ts`: open orders to the same country by the same mode in the last 14 days share one minimum charge and a consolidated rate (`POOL_RATE_FACTOR`). |
| Pay-later (SIMULATED) | Payment choice on quote cards | `src/lib/agent/credit-score.ts` scores the buyer's platform record (KYB, trust score, confirmed/cancelled orders, account age) into 30/60-day terms and a limit. No lender is connected; terms are re-checked on the server when ordering and stored on the order. |

Pooling and pay-later figures are computed in code and saved with the quote (`src/lib/agent/enrich.ts`); the model does not produce them.

## Supplier price lists and pilot metrics

| What | Where | Notes |
| --- | --- | --- |
| Suppliers manage their own price list | Sidebar → My Price List (`/catalog`) | CSV upload (template download, check, then import; nothing saved while any row has an error) or one product at a time; switch items on/off. Requires a business profile. |
| Admin manages any supplier's list | Admin → Price lists | Pick a business, same tools. |
| API | `/api/catalog` | GET list, POST `{csv, mode}` or `{item}`, PATCH `{id, isActive}`; owner or admin only. Uploads are real listings (`isDemo: false`). |
| Demo labelling | `CatalogItem.isDemo` | Per row: seeded demo rows stay demo; real uploads are not. Real listings rank first in search. `AGENT_DEMO_DATA=true` forces every listing to show as demo. |
| Pilot metrics | Admin → Agent metrics (`/api/admin/agent-metrics?days=30`) | Requests, quote rate, time to quote (median, p90), orders, confirm rate, buyers and repeat buyers, top destinations. Excludes test and verification runs. |

After pulling this change run `pnpm prisma db push` (adds `CatalogItem.isDemo`, default true so existing demo rows keep their label).

## Sourcing requests (supplier quotes)

When the catalog has nothing that matches, or the buyer wants more options, the request goes to suppliers as an RFQ, and their answers come back as quotes priced to the buyer's door.

1. The agent fills `request` (product, quantity, unit, destination, category, details) in `submit_reply` on QUOTED and NO_MATCH replies.
2. **Dashboard:** the assistant shows "Ask suppliers for quotes" → `POST /api/agent/rfq { requestId }`. **WhatsApp:** a NO_MATCH reply creates the RFQ automatically and tells the buyer how many suppliers were asked.
3. `lib/rfq/sourcing.ts` `matchSuppliers` picks up to 8 supplier/distributor businesses that list the category or sell it in their live price list (demo businesses skipped; verified first, then trust score) and emails them.
4. Suppliers answer under **Quote Requests** (`/quote-requests`, `GET/POST /api/quote-requests`): unit price, MOQ, lead time, weight per unit, validity. The buyer is emailed (dashboard) or messaged on WhatsApp with the landed estimate. Buyer names and phone numbers are never shown to suppliers.
5. The buyer compares quotes on **RFQ Desk** (`GET /api/rfqs/quotes`), each with the same landed-cost maths as catalog quotes (`landedCost` in `lib/agent/tools.ts`), and accepts one (`POST /api/rfqs/quotes { quoteId }`). The RFQ is awarded exactly once, other quotes are declined, the supplier is emailed, and the choice becomes a `PENDING_CONFIRMATION` order in **Admin → Agent orders** (with documents). No payment or shipment is created.
6. **Admin → Sourcing** lists every agent request and its quotes, so the team can accept on behalf of WhatsApp buyers or see requests no supplier matched.

RFQ Desk posts use the same matching and emails (`inviteSuppliersForRfq`); `/api/rfqs/match` is now admin-only.

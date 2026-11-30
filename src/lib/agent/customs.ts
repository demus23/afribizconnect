/**
 * Import-document checklists by destination, used by the trade agent
 * (get_customs_requirements) and by the generated customs documents.
 *
 * INDICATIVE ONLY. Requirements change and depend on the exact HS code and
 * product. Every output says so and tells the buyer to confirm with a licensed
 * clearing agent before shipping.
 */

export interface DocRequirement {
  document: string
  who: string // who usually prepares or obtains it
  when: 'before shipment' | 'with shipment' | 'on arrival'
  note?: string
}

const CORE: DocRequirement[] = [
  { document: 'Commercial invoice', who: 'Supplier', when: 'with shipment' },
  { document: 'Packing list', who: 'Supplier', when: 'with shipment' },
  { document: 'Air waybill (air) or bill of lading (sea)', who: 'Forwarder / carrier', when: 'with shipment' },
]

export const CUSTOMS: Record<string, { country: string; documents: DocRequirement[]; importerIds: string }> = {
  KE: {
    country: 'Kenya',
    importerIds: 'Importer KRA PIN',
    documents: [
      ...CORE,
      { document: 'Import Declaration Form (IDF), lodged through KenTrade', who: 'Importer / clearing agent', when: 'before shipment' },
      { document: 'KEBS PVoC Certificate of Conformity (CoC) for regulated products', who: 'Supplier, via an approved PVoC inspection agent', when: 'before shipment', note: 'Goods arriving without a required CoC can face penalties or re-inspection.' },
    ],
  },
  UG: {
    country: 'Uganda',
    importerIds: 'Importer URA TIN',
    documents: [
      ...CORE,
      { document: 'Customs import declaration (URA)', who: 'Clearing agent', when: 'on arrival' },
      { document: 'UNBS PVoC Certificate of Conformity for regulated products', who: 'Supplier, via an approved PVoC inspection agent', when: 'before shipment' },
    ],
  },
  TZ: {
    country: 'Tanzania',
    importerIds: 'Importer TIN',
    documents: [
      ...CORE,
      { document: 'Customs import declaration (TANCIS)', who: 'Clearing agent', when: 'on arrival' },
      { document: 'TBS PVoC Certificate of Conformity for regulated products', who: 'Supplier, via an approved PVoC inspection agent', when: 'before shipment' },
    ],
  },
  ET: {
    country: 'Ethiopia',
    importerIds: 'Importer TIN and trade licence',
    documents: [
      ...CORE,
      { document: 'Import permit / foreign-exchange approval through the importer\'s bank (LC or CAD)', who: 'Importer, with their bank', when: 'before shipment' },
      { document: 'Conformity certificate for regulated goods', who: 'Supplier / inspection agent', when: 'before shipment', note: 'Check current conformity-assessment rules for the product category.' },
    ],
  },
  NG: {
    country: 'Nigeria',
    importerIds: 'Importer TIN',
    documents: [
      ...CORE,
      { document: 'Form M, opened through the importer\'s bank', who: 'Importer, with their bank', when: 'before shipment' },
      { document: 'SONCAP Product Certificate and SONCAP Certificate for regulated products', who: 'Supplier / SONCAP-accredited agent', when: 'before shipment' },
      { document: 'Pre-Arrival Assessment Report (PAAR)', who: 'Clearing agent (Nigeria Customs)', when: 'on arrival' },
    ],
  },
  GH: {
    country: 'Ghana',
    importerIds: 'Importer TIN',
    documents: [
      ...CORE,
      { document: 'Customs import declaration (ICUMS)', who: 'Clearing agent', when: 'before shipment' },
      { document: 'Ghana Standards Authority clearance for high-risk / regulated goods', who: 'Importer / clearing agent', when: 'on arrival' },
    ],
  },
}

/** Extra requirements that depend on the product category, by destination where it differs. */
const CATEGORY_EXTRAS: Record<string, (code: string) => DocRequirement[]> = {
  Food: code => [{
    document: ({ NG: 'NAFDAC registration / permit', GH: 'Ghana FDA permit', ET: 'EFDA import permit' } as Record<string, string>)[code]
      ?? 'Food safety clearance from the national standards / food authority',
    who: 'Importer', when: 'before shipment',
  }],
  FMCG: code => CATEGORY_EXTRAS.Food(code),
  Pharmaceuticals: code => [{
    document: ({ KE: 'Pharmacy and Poisons Board import permit', UG: 'NDA import permit', TZ: 'TMDA import permit', ET: 'EFDA import permit', NG: 'NAFDAC permit', GH: 'Ghana FDA permit' } as Record<string, string>)[code]
      ?? 'Medicines regulator import permit',
    who: 'Importer (licensed)', when: 'before shipment',
  }],
  Healthcare: code => CATEGORY_EXTRAS.Pharmaceuticals(code),
  Electronics: code => [{
    document: ({ KE: 'Communications Authority type approval (phones and radio devices)', NG: 'NCC type approval (phones and radio devices)' } as Record<string, string>)[code]
      ?? 'Telecom regulator type approval, if the product has radio / mobile functions',
    who: 'Supplier / importer', when: 'before shipment',
  }],
}

export const CUSTOMS_DISCLAIMER =
  'Indicative checklist only. Requirements change and depend on the exact HS code; confirm with a licensed clearing agent before shipping.'

export function customsRequirements(code: string, category?: string | null) {
  const base = CUSTOMS[code]
  if (!base) return null
  const extras = category && CATEGORY_EXTRAS[category] ? CATEGORY_EXTRAS[category](code) : []
  return { country: base.country, importer_ids: base.importerIds, documents: [...base.documents, ...extras], disclaimer: CUSTOMS_DISCLAIMER }
}

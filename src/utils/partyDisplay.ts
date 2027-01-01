const CITY_CODE_DICTIONARY: Record<string, string> = {
  kolkata: 'KOL',
  calcutta: 'KOL',
  mumbai: 'MUM',
  bombay: 'MUM',
  delhi: 'DEL',
  'new delhi': 'DEL',
  bengaluru: 'BLR',
  bangalore: 'BLR',
  chennai: 'CHE',
  madras: 'CHE',
  hyderabad: 'HYD',
  ahmedabad: 'AHM',
  surat: 'SUR',
  lucknow: 'LKO',
  bhubaneswar: 'BBS',
  jaipur: 'JAI',
  pune: 'PUN',
  kanpur: 'KAN',
  nagpur: 'NAG',
  indore: 'IND',
  patna: 'PAT',
  guwahati: 'GUW',
  siliguri: 'SIL',
  varanasi: 'VAR',
  bhiwandi: 'BHI',
  ichalkaranji: 'ICH',
  erode: 'ERO',
  tirupur: 'TIR',
  coimbatore: 'COI',
  ludhiana: 'LUD',
  amritsar: 'AMR',
  panipat: 'PAN',
  ranchi: 'RAN',
  raipur: 'RAI',
  cuttack: 'CUT',
  howrah: 'HOW',
  dhubri: 'DHU',
  bhagalpur: 'BGP',
  jodhpur: 'JDH',
  udaipur: 'UDR',
  agra: 'AGR',
  vadodara: 'VAD',
  rajkot: 'RAJ',
  nashik: 'NSK',
  solapur: 'SOL',
  madurai: 'MDU',
  salem: 'SLM',
  kochi: 'COK',
  thiruvananthapuram: 'TRV',
  visakhapatnam: 'VTZ',
  vijayawada: 'VJA',
  bhopal: 'BHO',
  chandigarh: 'CHD',
  dehradun: 'DDN',
  jammu: 'JAM',
  srinagar: 'SRN',
  imphal: 'IMP',
  agartala: 'AGT',
  shillong: 'SHL',
  dibrugarh: 'DIB',
  jorhat: 'JRH',
  tezpur: 'TEZ',
  asansol: 'ASN',
  durgapur: 'DGP',
  malda: 'MLD',
  muzaffarpur: 'MFP',
  gaya: 'GAY',
  jamshedpur: 'JSR',
  dhanbad: 'DHN',
  rourkela: 'RKL',
};

/**
 * Normalizes a manual City Code input to at most 3 uppercase alphanumeric characters.
 */
export function normalizeCityCode(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3);
}

/**
 * Auto-suggests a 3-letter uppercase City Code from a City name
 * using well-known Indian commercial/textile hub codes with a 3-letter prefix fallback.
 */
export function suggestCityCode(city?: string | null): string {
  const cleaned = String(city ?? '').trim();
  if (!cleaned) return '';

  const lower = cleaned.toLowerCase().replace(/\s+/g, ' ');
  if (CITY_CODE_DICTIONARY[lower]) {
    return CITY_CODE_DICTIONARY[lower];
  }

  // Handle inputs like "Kolkata, WB" or "Surat - Ring Road"
  const primarySegment = lower.split(/[,(\-/]/)[0]?.trim() || '';
  if (primarySegment && CITY_CODE_DICTIONARY[primarySegment]) {
    return CITY_CODE_DICTIONARY[primarySegment];
  }

  const lettersOnly = (primarySegment || cleaned).replace(/[^A-Za-z]/g, '').toUpperCase();
  if (lettersOnly.length >= 3) {
    return lettersOnly.slice(0, 3);
  }
  const alnum = cleaned.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return alnum.slice(0, 3);
}

/**
 * Removes a trailing `_CITYCODE` suffix from a party name if present.
 */
export function stripCityCodeSuffix(name?: string | null, cityCode?: string | null): string {
  const cleanName = String(name ?? '').trim();
  const code = normalizeCityCode(cityCode);
  if (!cleanName || !code) return cleanName;
  const suffix = `_${code}`;
  if (cleanName.toUpperCase().endsWith(suffix)) {
    return cleanName.slice(0, cleanName.length - suffix.length).trim();
  }
  return cleanName;
}

/**
 * Formats a Party display name as `PARTYNAME_CITYCODE` (preserving spaces in multi-word names).
 * Idempotent: never double-appends `_KOL_KOL`.
 */
export function formatPartyDisplayName(
  name?: string | null,
  cityCode?: string | null
): string {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) return '';
  const code = normalizeCityCode(cityCode);
  if (!code) return cleanName;
  const suffix = `_${code}`;
  if (cleanName.toUpperCase().endsWith(suffix)) {
    return `${cleanName.slice(0, cleanName.length - suffix.length)}${suffix}`;
  }
  return `${cleanName}_${code}`;
}

export interface PartyNameLike {
  id?: string;
  name?: string | null;
  cityCode?: string | null;
}

/**
 * Convenience helper to format a Party object into `PARTYNAME_CITYCODE`.
 */
export function getPartyDisplayName(party?: PartyNameLike | null): string {
  if (!party) return '';
  return formatPartyDisplayName(party.name, party.cityCode);
}

/**
 * Resolves the canonical `PARTYNAME_CITYCODE` for a transaction record using its `partyId`
 * when a live party list/map is available, falling back cleanly to the stored `partyName`.
 */
export function resolvePartyDisplayName(
  partyId: string | undefined | null,
  fallbackPartyName: string | undefined | null,
  partySource?:
    | ReadonlyArray<{ id: string; name: string; cityCode?: string | null }>
    | ReadonlyMap<string, { name: string; cityCode?: string | null }>
): string {
  const cleanId = (partyId || '').trim();
  if (cleanId && partySource) {
    const found =
      partySource instanceof Map
        ? partySource.get(cleanId)
        : (partySource as ReadonlyArray<{ id: string; name: string; cityCode?: string | null }>).find(
            (p) => p.id === cleanId
          );
    if (found) {
      return formatPartyDisplayName(found.name, found.cityCode);
    }
  }
  return String(fallbackPartyName ?? '').trim();
}

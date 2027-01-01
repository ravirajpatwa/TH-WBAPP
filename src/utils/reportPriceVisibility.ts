export const HIDE_PRICES_PREF_KEY = 'orderbook_hide_prices_reports_v1';
const HIDE_PRICES_CHANGE_EVENT = 'orderbook:hide-prices-pref-changed';

export function loadHidePricesPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(HIDE_PRICES_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveHidePricesPreference(hide: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HIDE_PRICES_PREF_KEY, hide ? '1' : '0');
  } catch {
    // Ignore storage access errors in restricted modes
  }
  try {
    window.dispatchEvent(
      new CustomEvent<boolean>(HIDE_PRICES_CHANGE_EVENT, { detail: hide })
    );
  } catch {
    // Ignore dispatch errors
  }
}

export function subscribeHidePricesPreference(
  listener: (hide: boolean) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<boolean>).detail;
    listener(Boolean(detail));
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === HIDE_PRICES_PREF_KEY) {
      listener(e.newValue === '1');
    }
  };
  window.addEventListener(HIDE_PRICES_CHANGE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(HIDE_PRICES_CHANGE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function resolveEffectiveHidePrices(
  userPref: boolean,
  lockedByPolicy?: boolean
): boolean {
  return Boolean(lockedByPolicy) || Boolean(userPref);
}

const MONETARY_KEY_OR_LABEL_RE =
  /\b(price|rate|rates|amount|value|total\s*value|pending\s*value|subtotal|gst|tax|discount|bill\s*amt|net\s*amt|grand\s*total|revenue|commission\s*amt|cost)\b/i;

export function isMonetaryReportColumn(col: {
  key: string;
  label: string;
  format?: string;
}): boolean {
  if (col.format === 'money') return true;
  if (col.format === 'percent') return false;
  const key = col.key.toLowerCase();
  if (
    key.includes('amount') ||
    key.includes('value') ||
    key.includes('rate') ||
    key.includes('price') ||
    key.includes('subtotal') ||
    key.includes('gst') ||
    key.includes('discount')
  ) {
    return true;
  }
  return MONETARY_KEY_OR_LABEL_RE.test(col.label);
}

export function isMonetaryReportKpi(kpi: {
  key: string;
  label: string;
  format?: string;
}): boolean {
  if (kpi.format === 'money') return true;
  if (kpi.format === 'percent') return false;
  const key = kpi.key.toLowerCase();
  if (
    key.includes('amount') ||
    key.includes('value') ||
    key.includes('rate') ||
    key.includes('price') ||
    key.includes('revenue') ||
    key.includes('gst')
  ) {
    return true;
  }
  return MONETARY_KEY_OR_LABEL_RE.test(kpi.label);
}

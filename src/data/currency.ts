export type RateResult = {
  ok: boolean;
  base: string;
  date: string | null;
  dates?: Record<string, string>;
  rates?: Record<string, number>;
  source: 'Frankfurter';
  error?: string;
};

const RATE_URL = 'https://api.frankfurter.dev/v2/rates';

export async function getRates(base: string, fetcher: typeof fetch = fetch): Promise<RateResult> {
  const normalized = base.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) return { ok: false, base: normalized, date: null, source: 'Frankfurter', error: 'Choose a three-letter currency code.' };
  const url = new URL(RATE_URL);
  url.searchParams.set('base', normalized);
  try {
    const response = await fetcher(url, {
      headers: { Accept: 'application/json' }, cache: 'no-store',
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(12_000) : undefined,
    });
    if (!response.ok) return { ok: false, base: normalized, date: null, source: 'Frankfurter', error: `Exchange-rate request failed with HTTP ${response.status}.` };
    const body: unknown = await response.json();
    if (!Array.isArray(body)) return { ok: false, base: normalized, date: null, source: 'Frankfurter', error: 'Exchange-rate service returned an unexpected response.' };
    const rates: Record<string, number> = { [normalized]: 1 };
    const dates: Record<string, string> = {};
    for (const item of body) {
      if (!item || typeof item !== 'object') continue;
      const rate = item as Record<string, unknown>;
      const quote = typeof rate.quote === 'string' ? rate.quote.toUpperCase() : '';
      const date = typeof rate.date === 'string' ? rate.date : '';
      const value = rate.rate;
      if (rate.base !== normalized || !/^[A-Z]{3}$/.test(quote) || !isCalendarDate(date) || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
      if (!dates[quote] || dates[quote] < date) { rates[quote] = value; dates[quote] = date; }
    }
    const observedDates = Object.values(dates).sort();
    if (!observedDates.length) return { ok: false, base: normalized, date: null, source: 'Frankfurter', error: 'Exchange-rate service returned no valid rates for this currency.' };
    return { ok: true, base: normalized, date: observedDates.at(-1) ?? null, dates, rates, source: 'Frankfurter' };
  } catch (error) {
    const message = error instanceof Error && error.name === 'TypeError'
      ? 'Exchange rates could not be read. Check the connection or browser CORS access.'
      : error instanceof Error ? error.message : 'Unknown exchange-rate error.';
    return { ok: false, base: normalized, date: null, source: 'Frankfurter', error: message };
  }
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

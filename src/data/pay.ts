import type { JobRow } from './schema';
import type { RateResult } from './currency';

export type PayProfile = {
  payType: string;
  period: string;
  grossNet: 'gross' | 'net' | 'unknown';
  currency: string;
  convert: boolean;
};
export type PayObservation = { publicId: string; source: string; value: number; currency: string; rateDate?: string };
export type PayComparison = { ok: true; values: PayObservation[]; excludedCount: number; warning?: string } | { ok: false; error: string };

const STALE_AFTER_DAYS = 7;

function stale(date: string | undefined, now: number): boolean {
  if (!date) return true;
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return !Number.isFinite(parsed) || now - parsed > STALE_AFTER_DAYS * 86_400_000 || parsed - now > 86_400_000;
}

export function convertPay(amount: number, from: string, to: string, rates: RateResult | null, now = Date.now()): number | null {
  const source = from.trim().toUpperCase();
  const target = to.trim().toUpperCase();
  if (!Number.isFinite(amount) || amount < 0 || !/^[A-Z]{3}$/.test(source) || !/^[A-Z]{3}$/.test(target)) return null;
  if (source === target) return amount;
  if (!rates?.ok || !rates.rates) return null;
  const base = rates.base.toUpperCase();
  const sourceRate = rates.rates[source];
  const targetRate = rates.rates[target];
  if (!Number.isFinite(sourceRate) || !Number.isFinite(targetRate) || sourceRate <= 0 || targetRate <= 0) return null;
  const neededDates = [source === base ? undefined : rates.dates?.[source], target === base ? undefined : rates.dates?.[target]].filter((date): date is string => date !== undefined);
  if (neededDates.some((date) => stale(date, now))) return null;
  if (neededDates.length === 2 && neededDates[0] !== neededDates[1]) return null;
  const converted = amount / sourceRate * targetRate;
  return Number.isFinite(converted) ? converted : null;
}

export function comparePayRows(rows: JobRow[], profile: PayProfile, rates: RateResult | null, now = Date.now(), field: 'payMin' | 'payMax' = 'payMin'): PayComparison {
  if (!profile.payType.trim() || !profile.period.trim() || !profile.currency.trim()) return { ok: false, error: 'Choose pay type, pay period, gross/net basis, and currency before comparing amounts.' };
  if (!/^[A-Z]{3}$/.test(profile.currency.toUpperCase())) return { ok: false, error: 'Target currency must be a three-letter ISO code.' };
  const values: PayObservation[] = [];
  let rateMisses = 0;
  for (const row of rows) {
    const amount = row[field];
    if (row.payType === 'unknown' || row.payPeriod === 'unknown') continue;
    if (row.payType !== profile.payType || row.payPeriod !== profile.period || row.grossNet !== profile.grossNet || amount === null) continue;
    const source = row.currency?.toUpperCase() ?? '';
    if (!profile.convert && source !== profile.currency.toUpperCase()) continue;
    if (!source) continue;
    const value = profile.convert ? convertPay(amount, source, profile.currency, rates, now)
      : source === profile.currency.toUpperCase() ? amount : null;
    if (value === null) { if (profile.convert && source !== profile.currency.toUpperCase()) rateMisses += 1; continue; }
    const rateDate = source === profile.currency.toUpperCase() ? undefined : rates?.dates?.[source] ?? rates?.date ?? undefined;
    values.push({ publicId: row.publicId, source: row.source, value, currency: profile.currency.toUpperCase(), ...(rateDate ? { rateDate } : {}) });
  }
  const excludedCount = rows.length - values.length;
  return { ok: true, values, excludedCount, ...(rateMisses ? { warning: `No current exchange rate for ${rateMisses} matching amount(s). They were excluded; show original-currency groups or retry rates.` } : {}) };
}

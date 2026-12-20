import { describe, expect, it, vi } from 'vitest';
import { getRates } from '../src/data/currency';

describe('Frankfurter rates', () => {
  it('loads a validated latest rate set without credentials', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([
      { date: '2026-12-18', base: 'USD', quote: 'EUR', rate: 0.9 },
      { date: '2026-12-18', base: 'USD', quote: 'VND', rate: 26000 },
    ]), { headers: { 'content-type': 'application/json' } }));
    const result = await getRates('USD', fetcher as typeof fetch);
    expect(result.ok).toBe(true);
    expect(result.rates?.USD).toBe(1);
    expect(result.rates?.EUR).toBe(0.9);
    expect(result.dates?.VND).toBe('2026-12-18');
  });

  it('returns a visible error for malformed or unavailable rates', async () => {
    const failed = await getRates('USD', vi.fn(async () => new Response('offline', { status: 503 })) as typeof fetch);
    expect(failed.ok).toBe(false);
    expect(failed.error).toMatch(/503/);
  });
});

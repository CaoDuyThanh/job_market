import * as aq from 'arquero';
import type { JobRow } from '../data/schema';

export type EngineMeasure = {
  jobsMatched: number;
  distinctSkillCounts: Record<string, number>;
  medianPay: number | null;
  filterGroupMedianMs: number;
};

export type EngineBenchmark = { native: EngineMeasure; arquero: EngineMeasure };

export function generateSyntheticRows(size: number): JobRow[] {
  if (!Number.isSafeInteger(size) || size < 0 || size > 100_000) throw new RangeError('Synthetic row count must be between 0 and 100000.');
  const skills = ['TypeScript', 'Python', 'SQL', 'Cloud', 'Security', 'Testing', 'Data'];
  const roles = ['Software', 'Data', 'Platform', 'Security', 'QA'];
  return Array.from({ length: size }, (_, index) => {
    const skillA = skills[index % skills.length];
    const skillB = skills[(index * 3 + 2) % skills.length];
    return {
      publicId: `synthetic-${String(index).padStart(6, '0')}`,
      source: `synthetic-${index % 3}`,
      market: index % 5 === 0 ? 'non-IT' : 'IT',
      roleCategories: [roles[index % roles.length]],
      skills: skillA === skillB ? [skillA, skillA] : [skillA, skillB, skillA],
      locations: [{ country: index % 2 ? 'VN' : 'US', city: index % 2 ? 'Hà Nội' : 'Remote' }],
      workArrangement: ['remote', 'hybrid', 'onsite'][index % 3],
      employmentType: ['full_time', 'part_time', 'contract', 'freelance'][index % 4],
      seniority: ['junior', 'mid', 'senior'][index % 3],
      experienceMinYears: index % 9 === 0 ? null : index % 6,
      experienceMaxYears: index % 9 === 0 ? null : (index % 6) + 2,
      postedAt: '2026-11-01', expiresAt: null, lastObservedAt: '2026-11-08',
      status: index % 7 === 0 ? 'unknown' : index % 4 === 0 ? 'closed' : 'active',
      payType: 'salary', payMin: index % 11 === 0 ? null : 1500 + (index % 6000),
      payMax: null, currency: index % 2 ? 'USD' : 'VND', payPeriod: 'month',
      grossNet: index % 3 === 0 ? 'unknown' : 'gross',
    };
  });
}

type Pair = { skill: string; publicId: string; market: string; status: string; payMin: number | null };

function nativeWorkload(rows: JobRow[]): Omit<EngineMeasure, 'filterGroupMedianMs'> {
  const filtered = rows.filter((row) => row.market === 'IT' && row.status === 'active');
  const groups = new Map<string, Set<string>>();
  for (const row of filtered) {
    for (const skill of new Set(row.skills)) {
      const ids = groups.get(skill) ?? new Set<string>();
      ids.add(row.publicId);
      groups.set(skill, ids);
    }
  }
  const pay = filtered.map((row) => row.payMin).filter((value): value is number => value !== null).sort((a, b) => a - b);
  const middle = Math.floor(pay.length / 2);
  const medianPay = pay.length === 0 ? null : pay.length % 2 ? pay[middle] : (pay[middle - 1] + pay[middle]) / 2;
  return {
    jobsMatched: filtered.length,
    distinctSkillCounts: Object.fromEntries([...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([skill, ids]) => [skill, ids.size])),
    medianPay,
  };
}

function arqueroWorkload(rows: JobRow[]): Omit<EngineMeasure, 'filterGroupMedianMs'> {
  const filtered = aq.from(rows).filter((row) => row.market === 'IT' && row.status === 'active').objects() as unknown as JobRow[];
  const pairs: Pair[] = [];
  for (const row of filtered) {
    for (const skill of new Set(row.skills)) pairs.push({ skill, publicId: row.publicId, market: row.market, status: row.status, payMin: row.payMin });
  }
  const counts = aq.from(pairs).groupby('skill').count().objects() as Array<{ skill: string; count: number }>;
  const pay = aq.from(filtered.filter((row) => row.payMin !== null));
  const medianPay = filtered.some((row) => row.payMin !== null)
    ? Number(pay.rollup({ median: (d) => aq.op.median(d.payMin) }).get('median', 0))
    : null;
  return {
    jobsMatched: filtered.length,
    distinctSkillCounts: Object.fromEntries(counts.sort((a, b) => a.skill.localeCompare(b.skill)).map((row) => [row.skill, row.count])),
    medianPay,
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[index] : (sorted[index - 1] + sorted[index]) / 2;
}

export function benchmarkEngines(rows: JobRow[], options: { repeats?: number } = {}): EngineBenchmark {
  const repeats = options.repeats ?? 5;
  if (!Number.isSafeInteger(repeats) || repeats < 1 || repeats > 50) throw new RangeError('Benchmark repeats must be between 1 and 50.');
  nativeWorkload(rows);
  arqueroWorkload(rows);
  const nativeTimes: number[] = [];
  const arqueroTimes: number[] = [];
  let native = nativeWorkload(rows);
  let arquero = arqueroWorkload(rows);
  for (let index = 0; index < repeats; index += 1) {
    let start = performance.now();
    native = nativeWorkload(rows);
    nativeTimes.push(performance.now() - start);
    start = performance.now();
    arquero = arqueroWorkload(rows);
    arqueroTimes.push(performance.now() - start);
  }
  return {
    native: { ...native, filterGroupMedianMs: median(nativeTimes) },
    arquero: { ...arquero, filterGroupMedianMs: median(arqueroTimes) },
  };
}

export function syntheticCsv(rows: JobRow[]): string {
  const headers = ['public_id', 'source', 'market', 'role_categories', 'skills', 'locations', 'work_arrangement', 'employment_type', 'seniority', 'experience_min_years', 'experience_max_years', 'posted_at', 'expires_at', 'last_observed_at', 'status', 'pay_type', 'pay_min', 'pay_max', 'currency', 'pay_period', 'gross_net'];
  const escape = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const dateFields = (row: JobRow): unknown[] => [row.publicId, row.source, row.market,
    JSON.stringify(row.roleCategories), JSON.stringify(row.skills), JSON.stringify(row.locations),
    row.workArrangement, row.employmentType, row.seniority, row.experienceMinYears,
    row.experienceMaxYears, row.postedAt, row.expiresAt, row.lastObservedAt, row.status,
    row.payType, row.payMin, row.payMax, row.currency, row.payPeriod, row.grossNet];
  return [headers.join(','), ...rows.map((row) => dateFields(row).map(escape).join(','))].join('\n');
}

import { gzipSync } from 'node:zlib';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { parseJobs } from '../data/schema';
import { benchmarkEngines, generateSyntheticRows, syntheticCsv } from './benchmark';

const output: Record<string, unknown> = {
  runtime: process.version,
  platform: `${process.platform}/${process.arch}`,
  cpu: os.cpus()[0]?.model ?? 'unknown',
  note: 'Node benchmark, warm-up excluded from medians; heap delta is process-wide and is not peak memory.',
  datasets: [],
};

for (const size of [10_000, 100_000]) {
  const rows = generateSyntheticRows(size);
  const csv = syntheticCsv(rows);
  const heapBefore = process.memoryUsage().heapUsed;
  const start = performance.now();
  const parsed = parseJobs(csv);
  const parseMs = performance.now() - start;
  const parseHeapDelta = process.memoryUsage().heapUsed - heapBefore;
  const engines = benchmarkEngines(parsed.jobs, { repeats: 5 });
  (output.datasets as unknown[]).push({
    rows: size,
    compressedCsvBytes: gzipSync(csv).byteLength,
    csvParseMs: Number(parseMs.toFixed(2)),
    parseHeapDeltaBytes: parseHeapDelta,
    parsedRows: parsed.jobs.length,
    issueCount: parsed.issues.length,
    native: { ...engines.native, filterGroupMedianMs: Number(engines.native.filterGroupMedianMs.toFixed(2)) },
    arquero: { ...engines.arquero, filterGroupMedianMs: Number(engines.arquero.filterGroupMedianMs.toFixed(2)) },
    equivalent: engines.native.jobsMatched === engines.arquero.jobsMatched
      && engines.native.medianPay === engines.arquero.medianPay
      && JSON.stringify(engines.native.distinctSkillCounts) === JSON.stringify(engines.arquero.distinctSkillCounts),
  });
}

console.log(JSON.stringify(output, null, 2));

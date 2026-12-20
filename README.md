# Job Market Explorer

Static GitHub Pages dashboard for aggregate job-market analysis. Ships with a synthetic sample only. No individual posting view, database access, server, credentials, or production job data.

## Run locally

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. The dashboard loads one configured data source automatically; visitors can refresh it but cannot change the source. Set `VITE_GOOGLE_SHEET_URL` to a public Google Sheet URL at build time, or configure the GitHub Actions repository variable of that name for Pages. Standard edit/share URLs convert to CSV export URLs; published `pubhtml` links convert to the published CSV endpoint. The tab ID (`gid`) is preserved. Without a configured Sheet, the bundled synthetic sample is used. The app reports fetch, HTML/CORS, oversized input (25 MB or 100,000 rows maximum), invalid-row, and duplicate issues. Its browser storage contains only language and theme preferences; chart layout and filters reset on reload. If enabled, Google Analytics may use its own cookies or storage.

Google Analytics is optional for local builds and disabled unless `VITE_GA_MEASUREMENT_ID` is set at build time (for example, `VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX npm run build`). The GitHub Pages workflow defaults to the Job Market Dashboard measurement ID; the repository Actions variable `VITE_GA_MEASUREMENT_ID` can override it. The ID is public. When enabled, the page loads Google's tag and transmits visitor measurement data to Google. The configured page location omits URL query parameters and fragments; review Analytics settings and visitor privacy/consent requirements before deployment.

No public Google Sheet was supplied for this implementation. Live Google publishing, CORS, refresh, and sheet quota behavior therefore still need validation against a sheet whose owner has approved public access and redistribution.

To test the generated local dataset automatically, put a dashboard-format CSV at `../data/dashboard-local.csv` and run `JOB_MARKET_LOCAL_CSV=1 VITE_USE_LOCAL_CSV=1 npm run dev -- --host 127.0.0.1`. This local-only development endpoint is not included in the production build. The ordinary job-market CSV export uses a different schema and needs conversion first.

## Public CSV schema

Headers must match exactly and appear in this order:

```text
public_id,source,market,role_categories,skills,locations,work_arrangement,employment_type,seniority,experience_min_years,experience_max_years,posted_at,expires_at,last_observed_at,status,pay_type,pay_min,pay_max,currency,pay_period,gross_net
```

| Columns | Type / rules |
| --- | --- |
| `public_id`, `source`, `market` | Required non-empty strings. The unique key is `(source, public_id)`. Do not put names, emails, or other personal data here. |
| `role_categories`, `skills` | JSON arrays of strings; e.g. `["Backend", "Platform"]`. Empty arrays are allowed. |
| `locations` | JSON array of paired `{ "country": "VN", "city": "Hà Nội" }` objects. Empty/unknown location must be `[]`; do not split country and city into parallel arrays. |
| `work_arrangement` | Explicit source value such as `remote`, `hybrid`, `onsite`, or `unknown`. Remote does not imply worldwide eligibility. |
| `employment_type` | Preserve explicit distinctions: `full_time`, `part_time`, `contract`, `freelance`, or `unknown`. Do not infer a type. |
| `seniority` | Source value or `unknown`. |
| `experience_min_years`, `experience_max_years` | Non-negative numbers or blank. |
| `posted_at`, `expires_at`, `last_observed_at` | ISO calendar dates `YYYY-MM-DD` or blank. `expires_at` must come from the source; the dashboard does not infer expiry. |
| `status` | `active`, `closed`, `expired`, or blank (unknown); preserve source evidence. Legacy `open` is accepted as an alias for `active`. |
| `pay_type`, `pay_period`, `gross_net` | Keep source distinctions, e.g. `salary`/`hourly`/`fixed_project`, `hour`/`month`/`project`, and `gross`/`net`/`unknown`. Unknown values must remain `unknown`. |
| `pay_min`, `pay_max`, `currency` | Non-negative numbers or blank; three-letter currency code when known. A blank amount stays unknown. |

Quote CSV cells containing commas, quotes, or line breaks using standard doubled-quote CSV syntax. JSON cells must remain valid JSON inside the CSV cell. Do not publish rows until source terms allow the proposed retention and public sheet access. Charts filter the dashboard view only; they do not hide or protect rows in a public Sheet.

## Dashboard behavior

- Three ephemeral starter charts show full-time roles, freelance skills, and full-time work arrangement. Each chart has its own query and nested AND/OR filter tree.
- Create/edit supports bar, line, pie, scatter, and aggregate table views; arithmetic formulas use a parser and allowlisted numeric fields, never `eval` or generated code.
- Chart controls move, resize, and close cards. Drag the card heading to reorder; use the move buttons with a keyboard.
- Employment type, location pairs, unknown values, and source fields stay explicit. The dashboard shows aggregates and an accessible aggregate table, never individual rows.
- Pay comparisons require matching pay type, period, gross/net basis, and currency. Currency conversion is optional and uses latest available reference rates from [Frankfurter](https://frankfurter.dev/); the rendered chart names the source, base currency, and rate date. There is no annualization or gross/net conversion. Rates older than seven days or missing are excluded with an explanation. Rate requests send only the target currency, not job rows.
- The optional browser-agent integration feature-detects WebMCP and registers aggregate query/create/update/remove/move tools only when the current API exists. Inputs pass the same query/chart validation; outputs contain aggregate groups only, with size limits. Unsupported browsers keep the manual UI.
- Data is held in page memory and a worker. Refresh is manual. The app does not cache rows, charts, pay rates, or source URLs in its own persistent storage.

## Tests and measured engine choice

```sh
npm test -- --run
npx tsc --noEmit
npm run build
npx playwright install --with-deps chromium
npm run e2e
npm run benchmark
```

Vitest uses inline synthetic fixtures, fake HTTP, and temporary/in-memory workers; it does not crawl, read the project database, or require credentials. Playwright checks desktop UI and a 390×844 mobile viewport. The checked-in Playwright runner expects a supported local browser build. The implementation session’s managed Ubuntu 20.04 container is rejected by Playwright 1.66.1 for Chromium and Firefox downloads; a shared Chrome 149 browser was used for manual desktop/mobile viewport smoke instead. No WebMCP-capable agent browser was available.

Engine benchmark is reproducible with `npm run benchmark`: Node v20.19.5 on Linux x64, Intel Core i5-10400F @ 2.90 GHz, generated synthetic rows, warm-up excluded, 5 timed repeats. `filterGroupMedianMs` compares filtering, distinct-skill grouping, and median pay; values vary by machine. The implementation always times native before Arquero, so engine order/cache effects are not controlled; these measurements are indicative for this host and workload, not a general performance claim.

| Rows | Gzip CSV | Parse time | Process heap delta* | Native median | Arquero median | Same results |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 10,000 | 113,308 B | 226.31 ms | 41,984,416 B | 3.56 ms | 12.51 ms | yes |
| 100,000 | 1,122,375 B | 1,805.29 ms | 336,799,736 B | 58.24 ms | 103.05 ms | yes |

At a 390×844 browser viewport with Chrome 149 reporting 3 logical processors (viewport emulation on the same shared Linux host, not a physical phone), 3-repeat query medians were 1.8 ms vs 8.3 ms at 10k and 21.5 ms vs 85.1 ms at 100k; output counts, groups, and medians matched. CPU throttling and physical mobile hardware were unavailable. `*` is process-wide heap difference around parse, not peak memory. The native engine wins these workloads and meets the query operations, so DuckDB-Wasm was not added. Arquero remains a dev-only benchmark dependency.

Production bundles contain Chart.js and app code only; no data engine or external font runtime. Latest Pages build (Vite 8.4.4) produced a 250.69 kB JS asset (85.70 kB gzip), 17.17 kB query worker, 10.27 kB CSV loading worker, and 6.72 kB CSS (2.14 kB gzip).

Direct dependency licenses checked from installed package metadata: Chart.js, Vite, Vitest, and `tsx` use MIT; Arquero uses BSD-3-Clause; TypeScript and Playwright use Apache-2.0. Transitive package licenses still need a release-time inventory. `npm audit` reports one low-severity development-only `esbuild` advisory (GHSA-g7r4-m6w7-qqqr) for a local Windows dev server; the affected version range is 0.27.3–0.28.0 and this lockfile resolves 0.27.7 through current tool dependency ranges. It is not in the Pages runtime bundle; monitor/fix when the parent tool range supports a patched version.

## GitHub Pages deployment

Pages publishes the generated `dist/` folder from the repository root path. A manual workflow is provided at [`.github/workflows/pages.yml`](.github/workflows/pages.yml); it runs unit tests, browser checks, and the production build before uploading the artifact. Configure the repository’s Pages source to **GitHub Actions**, then manually run **Deploy dashboard to GitHub Pages**. The workflow sets the base URL from the repository name. This deployment does not configure a Google Sheet URL and uses the bundled synthetic sample. Add a public Sheet only after its owner approves access and redistribution.

## Source and security notes

The sample rows are invented for testing. A public Sheet is a separate publication, visible outside chart filters. Review every source’s attribution, redistribution, update, expiry, and retention conditions before making an aggregate dataset public; aggregation in this UI does not grant those rights. Untrusted cell content is rendered as text and is never interpreted as HTML or agent instructions. The dashboard does not rewrite or migrate the job-market database.

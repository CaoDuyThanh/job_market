# Job Market Explorer

Static GitHub Pages dashboard for aggregate job-market analysis. Ships with a synthetic sample only. No individual posting view, database access, server, credentials, or production job data.

## Run locally

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. The dashboard loads its bundled synthetic sample unless `VITE_GOOGLE_SHEET_URL` is set at build time. Standard Google Sheets share URLs and published CSV URLs are supported. The app reports fetch, HTML/CORS, oversized input (25 MB or 100,000 rows maximum), invalid-row, and duplicate issues. Its own browser storage contains only language and theme preferences; chart layout and filters reset on reload.

The Pages workflow does not pass a Sheet URL, so its build uses the synthetic sample. Add a public Sheet only after confirming its owner approves public access and redistribution.

The Pages workflow enables Google Analytics using its public measurement ID. When enabled, the page sends visitor measurement data to Google. Review visitor privacy and consent requirements before deployment.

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
- Use the More actions menu for move and size controls. Drag a chart heading to reorder; use the resize grip or keyboard controls to resize.
- Employment type, location pairs, unknown values, and source fields stay explicit. The dashboard shows aggregates and an accessible aggregate table, never individual rows.
- Pay comparisons require matching pay type, period, gross/net basis, and currency. Currency conversion is optional and uses latest available reference rates from [Frankfurter](https://frankfurter.dev/); the rendered chart names the source, base currency, and rate date. There is no annualization or gross/net conversion. Rates older than seven days or missing are excluded with an explanation. Rate requests send only the target currency, not job rows.
- The optional browser-agent integration feature-detects WebMCP and registers aggregate query/create/update/remove/move tools only when the current API exists. Inputs pass the same query/chart validation; outputs contain aggregate groups only, with size limits. Unsupported browsers keep the manual UI.
- Data is held in page memory and a worker. Refresh is manual. The app does not cache rows, charts, pay rates, or source URLs in its own persistent storage.

## Verification

```sh
npm test -- --run
npm run build
npx playwright install --with-deps chromium
npm run e2e
npm run benchmark
```

Vitest uses synthetic fixtures and does not crawl or read a project database. Playwright covers desktop and a 390×844 mobile viewport. `npm run benchmark` compares native and Arquero query results on generated synthetic rows; timings are machine-dependent and not a general performance claim.

## GitHub Pages deployment

Pages publishes the generated `dist/` folder from the repository root. The [Pages workflow](.github/workflows/pages.yml) runs unit tests, browser checks, and the production build before uploading the artifact on pushes to `master`; it can also be run manually. Set the repository’s Pages source to **GitHub Actions**. The workflow sets the base path from the repository name and uses the bundled synthetic sample. Add a public Sheet only after its owner approves access and redistribution.

## Source and security notes

The sample rows are invented for testing. A public Sheet is a separate publication, visible outside chart filters. Review every source’s attribution, redistribution, update, expiry, and retention conditions before making an aggregate dataset public; aggregation in this UI does not grant those rights. Untrusted cell content is rendered as text and is never interpreted as HTML or agent instructions. The dashboard does not rewrite or migrate the job-market database.

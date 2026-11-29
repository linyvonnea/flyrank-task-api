# The polite scraper

FlyRank Internship — Backend Track — Week 5 — Assignment A9.

A JavaScript pipeline that collects the first three Books to Scrape catalogue
pages, visits their 60 book pages, validates the extracted records, and writes
JSON output with a report of each run.

## Requirements

- Node.js 20+ and npm
- Git
- Internet access for pages that are not already cached

Libraries: Cheerio 1.0.0 for HTML parsing and Zod 4 for validation.

## Quick start

```bash
git clone https://github.com/linyvonnea/flyrank-task-api.git
cd flyrank-task-api/scraper
npm ci && npm start
```

For an existing clone, enter its `scraper` folder and run:

```bash
npm ci && npm start
```

The first run downloads the pages. Later runs reuse the cache.

A fresh run includes approximately 31 seconds of deliberate request spacing,
plus download and processing time.

## Target classification

- **Target:** https://books.toscrape.com/
- **Permission:** https://toscrape.com/ explicitly describes Books to Scrape
  as a sandbox for learning and testing web scraping.
- **Scope:** The first three catalogue pages, reached through their next-page
  links, and the 60 book detail pages linked from them.
- **Data:** Book title, URL, price, availability, rating, description,
  source catalogue page, and original fetch timestamp.
- **Robots check:** One request to https://books.toscrape.com/robots.txt on
  November 29, 2026 returned HTTP 404 Not Found: no robots file found.
- **Interpretation:** A missing robots file does not grant permission.
  This exercise relies on the site's explicit invitation to practise scraping.
- **Appropriateness:** Collection is limited to public book catalogue data
  in a designated practice environment.

I will not reuse this code on another site without checking its rules and terms first.

## Pipeline

The scraper discovers links, fetches or reads cached pages, extracts raw fields,
normalizes prices and URLs, validates records, saves the results, and reports
what happened.

Catalogue pagination comes from the site's own next-page links. Book links
are discovered from HTML rather than hardcoded.

## Record schema

All nine keys are present in a valid stored record.

| Field | Type and rule |
| --- | --- |
| `title` | Non-empty string |
| `product_url` | Canonical HTTPS Books to Scrape URL; record identity |
| `price_text` | Original extracted price string, retained |
| `price_gbp` | Finite, non-negative number |
| `availability_text` | Non-empty string with whitespace cleaned |
| `rating_text` | One, Two, Three, Four, or Five |
| `description` | Non-empty string or `null` when missing |
| `source_page` | HTTPS catalogue URL where the book was discovered |
| `fetched_at` | Original fetch timestamp in UTC ISO 8601 format |

Price normalization accepts the sandbox's `£51.77` format and produces `51.77`.
Malformed prices fail validation.

Every normalized record is checked with Zod before storage. Rejected records
retain their raw data and validation reasons in `output/errors.json`.

## Caching and politeness

- Every real request identifies the scraper with:
  `FlyRankInternship-A9/1.0 (+https://github.com/linyvonnea/flyrank-task-api)`
- Requests run sequentially with at least 500 ms between real requests.
- Each request has a 10-second timeout.
- Only HTTP 200 responses are saved as HTML.
- Redirects are rejected.
- Cached pages are read locally without network requests or request delays.
- New cached pages have a metadata file containing their URL and fetch time.
- Cached book records reuse their original fetch timestamp.

The `cache/` directory and `node_modules/` are excluded from Git.

## Output files

| File | Contents |
| --- | --- |
| `output/books.json` | Validated, unique book records |
| `output/errors.json` | Rejected raw records and validation reasons |
| `output/run-report.json` | Run timing, counts, status, and page failures |

Records are deduplicated using their canonical product URL. Output files are
replaced on each run, so rerunning produces 60 records rather than appending
another 60.

## Failure handling

Each detail page has its own error handler. A failed page is logged and skipped
while the remaining books continue.

Timeouts and HTTP 5xx responses receive one retry after an additional pause.
HTTP 403, 404, and other non-retryable failures are not retried.

If catalogue discovery cannot continue, books already discovered are still
processed.

The run report records successful downloads, network attempts, cache hits,
retries, valid records, invalid records, failed pages, duration, and error details.

## Deliberate broken-page test

```bash
npm start -- --with-bad-url
```

This flag adds one deliberately nonexistent book URL after normal discovery.
The injected URL did not come from a catalogue page.

| Run | Valid records | Invalid records | Failed pages |
| --- | --- | --- | --- |
| Clean run | 60 | 0 | 0 |
| Deliberate broken-URL test | 60 | 0 | 1 |

For the deliberate failure test, `completed_with_errors` is the expected report
status. The 60 good records must remain in `books.json`.

## Why no browser was needed

The book data is already present in the HTML returned by the server. Plain HTTP
requests and an HTML parser can extract it; rendering a browser would add
unnecessary processing cost.

## Limitations

The selectors and price format are specific to this sandbox. Changes to its
HTML may require parser updates.

The cache has no automatic expiry, so cached data can become stale.

## Ethics

For another source, I would first check for a documented official API and
review its rules and terms. I would respect access restrictions, avoid bypassing
logins, paywalls, or blocks, and collect only the data needed for the task.

## Real run report

The following report is copied from `output/run-report.json` after an actual run.

```json
{
  "started_at": "2026-11-29T10:17:32.373Z",
  "network_requests": 1,
  "pages_fetched": 0,
  "cache_hits": 63,
  "retries": 0,
  "catalogue_pages": 3,
  "discovered": 60,
  "unique_urls": 60,
  "detail_pages": 60,
  "valid_records": 60,
  "invalid_records": 0,
  "failed_pages": 1,
  "failures": [
    {
      "url": "https://books.toscrape.com/catalogue/__flyrank_a9_missing_book__/index.html",
      "stage": "detail",
      "status": 404,
      "error": "HTTP 404 for https://books.toscrape.com/catalogue/__flyrank_a9_missing_book__/index.html"
    }
  ],
  "fatal_error": null,
  "finished_at": "2026-11-29T10:17:33.838Z",
  "duration_ms": 1465,
  "status": "completed_with_errors"
}
```
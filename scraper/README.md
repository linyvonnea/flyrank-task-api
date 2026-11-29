# The polite scraper

FlyRank Internship — Backend Track — Week 5 — Assignment A9.

Language: JavaScript with Node.js 20+.

## Target classification

- **Target:** https://books.toscrape.com/
- **Purpose:** Collect structured book catalogue data for a scraping exercise.
- **Permission:** https://toscrape.com/ explicitly describes Books to Scrape
  as a sandbox intended for learning and testing web scraping.
- **Scope:** The first three catalogue pages, following their pagination links,
  and the 60 book detail pages linked from those pages.
- **Data collected:** title, product_url, price_text, availability_text,
  rating_text, description, source_page, and fetched_at. A numeric price_gbp
  will be added during normalization.
- **Robots check:** On November 29, 2026, one request to
  https://books.toscrape.com/robots.txt returned HTTP 404 Not Found:
  no robots file found.
- **Interpretation:** A missing robots file is not permission. This exercise
  relies on the site's explicit invitation to practise scraping.
- **Why appropriate:** The target is a public practice sandbox. Collection
  is limited to the assigned catalogue scope and book data, with caching,
  an identifying user-agent, timeouts, and delays between requests.

I will not reuse this code on another site without checking its rules and terms first.
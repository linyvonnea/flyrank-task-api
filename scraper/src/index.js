const { readFile, mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");
const cheerio = require("cheerio");
const { createHash } = require("node:crypto");
const { prepareBooks } = require("./records");
const { setTimeout: delay } = require("node:timers/promises");

const START_URL = "https://books.toscrape.com/catalogue/page-1.html";
const ALLOWED_ORIGIN = new URL(START_URL).origin;

const USER_AGENT =
  "FlyRankInternship-A9/1.0 (+https://github.com/linyvonnea/flyrank-task-api)";

const TIMEOUT_MS = 10_000;
const REQUEST_DELAY_MS = 500;
const RETRY_DELAY_MS = 1_000;
const MAX_CATALOGUE_PAGES = 3;

const CACHE_DIR = path.resolve(__dirname, "../cache");
const OUTPUT_DIR = path.resolve(__dirname, "../output");
const RUN_STARTED_MS = Date.now();

let hasMadeRequest = false;

const report = {
  started_at: new Date(RUN_STARTED_MS).toISOString(),
  network_requests: 0,
  pages_fetched: 0,
  cache_hits: 0,
  retries: 0,
  catalogue_pages: 0,
  discovered: 0,
  unique_urls: 0,
  detail_pages: 0,
  valid_records: 0,
  invalid_records: 0,
  failed_pages: 0,
  failures: [],
  fatal_error: null,
};

function recordFailure(url, error, stage) {
  const message = error.cause?.message
    ? `${error.message}: ${error.cause.message}`
    : error.message;

  report.failures.push({
    url,
    stage,
    status: error.status ?? null,
    error: message,
  });

  report.failed_pages = report.failures.length;

  console.error(`FAILED ${stage} ${url}: ${message}`);
}

function absoluteUrl(href, baseUrl) {
  const url = new URL(href, baseUrl);

  if (url.origin !== ALLOWED_ORIGIN) {
    throw new Error(`URL outside the practice sandbox: ${url.href}`);
  }

  url.hash = "";
  return url.href;
}

async function requestPage(pageUrl) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (hasMadeRequest) await delay(REQUEST_DELAY_MS);

    hasMadeRequest = true;
    report.network_requests++;

    const signal = AbortSignal.timeout(TIMEOUT_MS);

    try {
      const response = await fetch(pageUrl, {
        headers: { "User-Agent": USER_AGENT },
        signal,
        redirect: "error",
      });

      if (response.status !== 200) {
        await response.body?.cancel();

        const error = new Error(`HTTP ${response.status} for ${pageUrl}`);
        error.status = response.status;
        throw error;
      }

      const html = Buffer.from(await response.arrayBuffer());

      report.pages_fetched++;

      return {
        html,
        fetched_at: new Date().toISOString(),
      };
    } catch (error) {
      const retryable =
        (error.status >= 500 && error.status <= 599) ||
        error.name === "TimeoutError" ||
        signal.reason?.name === "TimeoutError";

      if (!retryable || attempt === 2) throw error;

      report.retries++;

      console.warn(`RETRY ${pageUrl}: ${error.message}`);
      await delay(RETRY_DELAY_MS);
    }
  }
}

async function getPage(pageUrl, cacheName) {
  const cacheFile = path.join(CACHE_DIR, cacheName);
  const metadataFile = `${cacheFile}.meta.json`;

  try {
    const html = await readFile(cacheFile);
    let fetchedAt = null;

    try {
      const metadata = JSON.parse(await readFile(metadataFile, "utf8"));

      if (metadata.url !== pageUrl) {
        throw new Error(`Cache URL mismatch for ${cacheName}`);
      }

      fetchedAt = metadata.fetched_at;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }

    report.cache_hits++;

    console.log(`CACHE HIT bytes=${html.length} file=${cacheName}`);

    return { html, fetched_at: fetchedAt };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const page = await requestPage(pageUrl);

  await mkdir(CACHE_DIR, { recursive: true });

  await writeFile(
    metadataFile,
    JSON.stringify(
      { url: pageUrl, fetched_at: page.fetched_at },
      null,
      2
    )
  );

  await writeFile(cacheFile, page.html);

  console.log(
    `FETCH status=200 bytes=${page.html.length} file=${cacheName}`
  );

  return page;
}

function extractRawBook(html, bookLink, fetchedAt) {
  const $ = cheerio.loadBuffer(html);
  const product = $("article.product_page").first();

  if (product.length === 0) {
    throw new Error(`Product area missing on ${bookLink.product_url}`);
  }

  if (!fetchedAt) {
    throw new Error(
      `Original fetch timestamp missing for ${bookLink.product_url}`
    );
  }

  const main = product.find(".product_main").first();

  const ratingClasses = main.find("p.star-rating").attr("class") || "";
  const ratingText = ratingClasses
    .split(/\s+/)
    .find((value) => ["One", "Two", "Three", "Four", "Five"].includes(value));

  const description = product
    .find("#product_description")
    .next("p")
    .text()
    .trim();

  return {
    title: main.find("h1").first().text().trim(),
    product_url: bookLink.product_url,
    price_text: main.find("p.price_color").first().text().trim(),
    availability_text: main
      .find("p.availability")
      .first()
      .text()
      .replace(/\s+/g, " ")
      .trim(),
    rating_text: ratingText || null,
    description: description || null,
    source_page: bookLink.source_page,
    fetched_at: fetchedAt,
  };
}

async function discoverBooks() {
  let pageUrl = START_URL;

  const visitedPages = new Set();
  const booksByUrl = new Map();

  for (let pageNumber = 1; pageNumber <= MAX_CATALOGUE_PAGES; pageNumber++) {
    try {
      if (visitedPages.has(pageUrl)) {
        throw new Error(`Pagination repeated a page: ${pageUrl}`);
      }

      visitedPages.add(pageUrl);

      const { html } = await getPage(
        pageUrl,
        `catalogue-page-${pageNumber}.html`
      );

      const $ = cheerio.loadBuffer(html);
      const links = $("article.product_pod h3 a");

      if (links.length === 0) {
        throw new Error(`No book links found on ${pageUrl}`);
      }

      links.each((index, element) => {
        const href = $(element).attr("href");

        if (!href) {
          throw new Error(`Book link missing href on ${pageUrl}`);
        }

        const productUrl = absoluteUrl(href, pageUrl);
        report.discovered++;

        if (!booksByUrl.has(productUrl)) {
          booksByUrl.set(productUrl, {
            product_url: productUrl,
            source_page: pageUrl,
          });
        }
      });

      report.catalogue_pages++;

      if (pageNumber < MAX_CATALOGUE_PAGES) {
        const nextHref = $("li.next a").first().attr("href");

        if (!nextHref) {
          throw new Error(`Next link missing on ${pageUrl}`);
        }

        pageUrl = absoluteUrl(nextHref, pageUrl);
      }
    } catch (error) {
      recordFailure(pageUrl, error, "catalogue");
      break;
    }
  }

  report.unique_urls = booksByUrl.size;

  console.log(
    `catalogue_pages=${report.catalogue_pages} discovered=${report.discovered} unique_urls=${report.unique_urls}`
  );

  return [...booksByUrl.values()];
}

async function main() {
  const bookLinks = await discoverBooks();

  if (process.argv.includes("--with-bad-url")) {
    bookLinks.push({
      product_url: absoluteUrl(
        "__flyrank_a9_missing_book__/index.html",
        START_URL
      ),
      source_page: null,
    });
  }

  const rawBooks = [];

  for (const bookLink of bookLinks) {
    try {
      const urlHash = createHash("sha256")
        .update(bookLink.product_url)
        .digest("hex");

      const page = await getPage(
        bookLink.product_url,
        `book-${urlHash}.html`
      );

      rawBooks.push(
        extractRawBook(page.html, bookLink, page.fetched_at)
      );
    } catch (error) {
      recordFailure(bookLink.product_url, error, "detail");
    }
  }

  report.detail_pages = rawBooks.length;

  const { books, errors } = prepareBooks(rawBooks);

  report.valid_records = books.length;
  report.invalid_records = errors.length;

  await mkdir(OUTPUT_DIR, { recursive: true });

  await writeFile(
    path.join(OUTPUT_DIR, "books.json"),
    JSON.stringify(books, null, 2) + "\n"
  );

  await writeFile(
    path.join(OUTPUT_DIR, "errors.json"),
    JSON.stringify(errors, null, 2) + "\n"
  );
}

async function writeRunReport() {
  report.finished_at = new Date().toISOString();
  report.duration_ms = Date.now() - RUN_STARTED_MS;

  if (report.fatal_error) {
    report.status = "failed";
  } else if (
    report.failed_pages ||
    report.invalid_records ||
    report.valid_records !== 60 ||
    report.catalogue_pages !== 3
  ) {
    report.status = "completed_with_errors";
  } else {
    report.status = "completed";
  }

  await mkdir(OUTPUT_DIR, { recursive: true });

  await writeFile(
    path.join(OUTPUT_DIR, "run-report.json"),
    JSON.stringify(report, null, 2) + "\n"
  );

  console.log(
    `REPORT fetched=${report.pages_fetched} cache_hits=${report.cache_hits} valid=${report.valid_records} invalid=${report.invalid_records} failed_pages=${report.failed_pages} duration_ms=${report.duration_ms}`
  );
}

main()
  .catch((error) => {
    report.fatal_error = error.message;
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(writeRunReport)
  .catch((error) => {
    console.error(`REPORT ERROR: ${error.message}`);
    process.exitCode = 1;
  });
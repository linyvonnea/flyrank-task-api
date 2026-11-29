const { readFile, mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");
const cheerio = require("cheerio");
const { setTimeout: delay } = require("node:timers/promises");

const START_URL = "https://books.toscrape.com/catalogue/page-1.html";
const ALLOWED_ORIGIN = new URL(START_URL).origin;
const USER_AGENT =
  "FlyRankInternship-A9/1.0 (+https://github.com/linyvonnea/flyrank-task-api)";
const TIMEOUT_MS = 10_000;
const REQUEST_DELAY_MS = 500;
const MAX_CATALOGUE_PAGES = 3;
const CACHE_DIR = path.resolve(__dirname, "../cache");

let hasMadeRequest = false;

function absoluteUrl(href, baseUrl) {
  const url = new URL(href, baseUrl);

  if (url.origin !== ALLOWED_ORIGIN) {
    throw new Error(`URL outside the practice sandbox: ${url.href}`);
  }

  url.hash = "";
  return url.href;
}

async function getPage(pageUrl, cacheName) {
  const cacheFile = path.join(CACHE_DIR, cacheName);

  try {
    const html = await readFile(cacheFile);
    console.log(`CACHE HIT bytes=${html.length} file=${cacheName}`);
    return html;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  if (hasMadeRequest) await delay(REQUEST_DELAY_MS);
  hasMadeRequest = true;

  const response = await fetch(pageUrl, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "error",
  });

  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status} for ${pageUrl}`);
  }

  const html = Buffer.from(await response.arrayBuffer());
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cacheFile, html);

  console.log(
    `FETCH status=${response.status} bytes=${html.length} file=${cacheName}`
  );

  return html;
}

async function main() {
  let pageUrl = START_URL;
  let cataloguePages = 0;
  let discovered = 0;

  const visitedPages = new Set();
  const booksByUrl = new Map();

  for (let pageNumber = 1; pageNumber <= MAX_CATALOGUE_PAGES; pageNumber++) {
    if (visitedPages.has(pageUrl)) {
      throw new Error(`Pagination repeated a page: ${pageUrl}`);
    }
    visitedPages.add(pageUrl);

    const html = await getPage(pageUrl, `catalogue-page-${pageNumber}.html`);
    const $ = cheerio.loadBuffer(html);
    const links = $("article.product_pod h3 a");

    if (links.length === 0) {
      throw new Error(`No book links found on ${pageUrl}`);
    }

    links.each((index, element) => {
      const href = $(element).attr("href");
      if (!href) throw new Error(`Book link missing href on ${pageUrl}`);

      const productUrl = absoluteUrl(href, pageUrl);
      discovered++;

      if (!booksByUrl.has(productUrl)) {
        booksByUrl.set(productUrl, {
          product_url: productUrl,
          source_page: pageUrl,
        });
      }
    });

    cataloguePages++;

    if (pageNumber < MAX_CATALOGUE_PAGES) {
      const nextHref = $("li.next a").first().attr("href");
      if (!nextHref) throw new Error(`Next link missing on ${pageUrl}`);
      pageUrl = absoluteUrl(nextHref, pageUrl);
    }
  }

  const bookLinks = [...booksByUrl.values()];

  console.log(
    `catalogue_pages=${cataloguePages} discovered=${discovered} unique_urls=${bookLinks.length}`
  );

  if (bookLinks.length !== 60) {
    throw new Error(`Expected 60 unique book URLs; found ${bookLinks.length}`);
  }

  console.log("First book:", bookLinks[0]);
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  if (error.cause?.message) console.error(`CAUSE: ${error.cause.message}`);
  process.exitCode = 1;
});
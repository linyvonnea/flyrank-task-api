const { readFile, mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");

const PAGE_URL = "https://books.toscrape.com/catalogue/page-1.html";
const USER_AGENT =
  "FlyRankInternship-A9/1.0 (+https://github.com/linyvonnea/flyrank-task-api)";
const TIMEOUT_MS = 10_000;

const CACHE_DIR = path.resolve(__dirname, "../cache");
const CACHE_FILE = path.join(CACHE_DIR, "catalogue-page-1.html");

async function main() {
  try {
    const cachedHtml = await readFile(CACHE_FILE);

    console.log(
      `CACHE HIT bytes=${cachedHtml.length} file=cache/catalogue-page-1.html`
    );
    return;
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }

  const response = await fetch(PAGE_URL, {
    headers: {
      "User-Agent": USER_AGENT,
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status} for ${PAGE_URL}`);
  }

  const html = Buffer.from(await response.arrayBuffer());

  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(CACHE_FILE, html);

  console.log(
    `FETCH status=${response.status} bytes=${html.length} file=cache/catalogue-page-1.html`
  );
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  if (error.cause?.message) {
    console.error(`CAUSE: ${error.cause.message}`);
  }
  process.exitCode = 1;
});
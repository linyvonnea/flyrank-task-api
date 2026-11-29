const { z } = require("zod");

const SandboxUrl = z.url({
  protocol: /^https$/,
  hostname: /^books\.toscrape\.com$/,
});

const BookSchema = z.strictObject({
  title: z.string().trim().min(1),
  product_url: SandboxUrl,
  price_text: z.string().min(1),
  availability_text: z.string().trim().min(1),
  rating_text: z.enum(["One", "Two", "Three", "Four", "Five"]),
  description: z.string().trim().min(1).nullable(),
  source_page: SandboxUrl,
  fetched_at: z.iso.datetime(),
  price_gbp: z.number().nonnegative(),
});

function normalizeBook(raw) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }

  let productUrl = raw.product_url;

  if (typeof productUrl === "string") {
    try {
      const url = new URL(productUrl);
      url.hash = "";
      productUrl = url.href;
    } catch {
      // Leave invalid URLs for the schema to reject.
    }
  }

  const priceMatch =
    typeof raw.price_text === "string"
      ? /^£(\d+\.\d{2})$/.exec(raw.price_text.trim())
      : null;

  return {
    ...raw,
    product_url: productUrl,
    price_gbp: priceMatch ? Number(priceMatch[1]) : NaN,
  };
}

function prepareBooks(rawBooks) {
  const booksByUrl = new Map();
  const errors = [];

  for (const raw of rawBooks) {
    const result = BookSchema.safeParse(normalizeBook(raw));

    if (!result.success) {
      errors.push({
        product_url: raw?.product_url ?? null,
        record: raw,
        reasons: result.error.issues.map((issue) => ({
          field: issue.path.join(".") || "(record)",
          message: issue.message,
        })),
      });
      continue;
    }

    booksByUrl.set(result.data.product_url, result.data);
  }

  return { books: [...booksByUrl.values()], errors };
}

module.exports = { BookSchema, normalizeBook, prepareBooks };
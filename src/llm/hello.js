const { OpenAI } = require("openai");

async function main() {
  for (const name of ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"]) {
    if (!process.env[name]?.trim()) {
      throw new Error(`Missing ${name} in .env`);
    }
  }

  const client = new OpenAI({
    baseURL: process.env.LLM_BASE_URL,
    apiKey: process.env.LLM_API_KEY,
    timeout: 30_000,
    maxRetries: 0,
  });

  const response = await client.chat.completions.create(
    {
      model: process.env.LLM_MODEL,
      messages: [
        { role: "user", content: "Reply with exactly the word: ready" },
      ],
    },
    {
      signal: AbortSignal.timeout(30_000),
    }
  );

  const text = response.choices?.[0]?.message?.content;

  if (typeof text !== "string" || !text.trim()) {
    throw new Error("The provider returned no text.");
  }

  console.log(text.trim());
}

main().catch((error) => {
  console.error(
    `LLM setup failed (${error.status ?? error.name}): ${error.message}`
  );
  process.exitCode = 1;
});
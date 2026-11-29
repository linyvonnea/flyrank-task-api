const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { OpenAI } = require("openai");
const { TriageOutputSchema } = require("./schema");

const PROMPT_VERSION = "triage-v1";

function invalidOutput(message) {
  const error = new Error(message);
  error.code = "INVALID_MODEL_OUTPUT";
  return error;
}

async function classifyMessage(text) {
  for (const name of ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"]) {
    if (!process.env[name]?.trim()) {
      const error = new Error(
        "Missing " + name + " in the API environment."
      );
      error.code = "LLM_NOT_CONFIGURED";
      throw error;
    }
  }

  const prompt = await readFile(
    path.join(__dirname, "../../prompts/" + PROMPT_VERSION + ".md"),
    "utf8"
  );

  const client = new OpenAI({
    baseURL: process.env.LLM_BASE_URL,
    apiKey: process.env.LLM_API_KEY,
    timeout: 30_000,
    maxRetries: 0,
  });

  const signal = AbortSignal.timeout(30_000);
  let response;

  try {
    response = await client.chat.completions.create(
      {
        model: process.env.LLM_MODEL,
        temperature: 0,
        max_tokens: 500,
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: JSON.stringify({ text }) },
        ],
      },
      { signal }
    );
  } catch (error) {
    if (signal.aborted) {
      const timeout = new Error("The model request exceeded 30 seconds.");
      timeout.name = "APIConnectionTimeoutError";
      throw timeout;
    }

    throw error;
  }

  console.log(JSON.stringify({
    event: "triage_model_response",
    prompt_version: PROMPT_VERSION,
    model: response.model ?? process.env.LLM_MODEL,
  }));

  const raw = response.choices?.[0]?.message?.content;
  let parsed;

  try {
    if (typeof raw !== "string" || !raw.trim()) {
      throw new Error("Empty response.");
    }

    parsed = JSON.parse(raw);
  } catch {
    throw invalidOutput("The model did not return valid JSON.");
  }

  const output = TriageOutputSchema.safeParse(parsed);

  if (!output.success) {
    throw invalidOutput(
      "The model response did not match the output schema."
    );
  }

  return output.data;
}

module.exports = { classifyMessage };
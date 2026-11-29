const { OpenAI } = require("openai");
const { randomUUID } = require("node:crypto");
const { setTimeout: sleep } = require("node:timers/promises");

function timeoutError() {
  const error = new Error("The model request timed out.");
  error.name = "APIConnectionTimeoutError";
  return error;
}

function retryAfterMs(headers) {
  const raw = typeof headers?.get === "function"
    ? headers.get("retry-after")
    : headers?.["retry-after"];

  if (raw == null || String(raw).trim() === "") return null;

  const value = String(raw).trim();
  const seconds = Number(value);

  if (Number.isFinite(seconds)) {
    return seconds >= 0 ? seconds * 1000 : null;
  }

  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

function createContext(promptVersion) {
  for (const name of ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"]) {
    if (!process.env[name]?.trim()) {
      const error = new Error(
        "Missing " + name + " in the API environment."
      );
      error.code = "LLM_NOT_CONFIGURED";
      throw error;
    }
  }

  return {
    client: new OpenAI({
      baseURL: process.env.LLM_BASE_URL,
      apiKey: process.env.LLM_API_KEY,
      timeout: 30_000,
      maxRetries: 0,
    }),
    requestId: randomUUID(),
    promptVersion,
    deadline: performance.now() + 60_000,
    retries: 0,
    calls: 0,
  };
}

async function complete(context, messages, repairCount) {
  while (true) {
    const remaining = context.deadline - performance.now();
    if (remaining <= 0) throw timeoutError();

    const timeout = Math.max(
      1,
      Math.floor(Math.min(30_000, remaining))
    );
    const signal = AbortSignal.timeout(timeout);
    const started = performance.now();
    const callNumber = ++context.calls;

    let data;
    let failure;

    try {
      const result = await context.client.chat.completions.create(
        {
          model: process.env.LLM_MODEL,
          temperature: 0,
          max_tokens: 500,
          messages,
        },
        { timeout, signal }
      ).withResponse();

      data = result.data;

      const providerError = data.error ?? data.choices?.[0]?.error;

      if (providerError) {
        const error = new Error("The model provider reported a failure.");
        const status = Number(providerError.code);

        error.status = status >= 400 && status <= 599 ? status : 502;
        error.headers = result.response.headers;
        throw error;
      }
    } catch (error) {
      failure = signal.aborted ? timeoutError() : error;
    }

    console.log(JSON.stringify({
      event: "llm_call",
      timestamp: new Date().toISOString(),
      request_id: context.requestId,
      prompt_version: context.promptVersion,
      requested_model: process.env.LLM_MODEL,
      model: data?.model ?? null,
      call_number: callNumber,
      repair_count: repairCount,
      input_tokens: data?.usage?.prompt_tokens ?? null,
      output_tokens: data?.usage?.completion_tokens ?? null,
      cost_credits: data?.usage?.cost ?? null,
      duration_ms: Math.round(performance.now() - started),
      outcome: failure ? "error" : "success",
      error_type: failure?.name ?? null,
      provider_status: failure?.status ?? null,
    }));

    if (!failure) return data;

    const retryable =
      failure.name === "APIConnectionTimeoutError" ||
      failure.status === 408 ||
      failure.status === 429 ||
      (failure.status >= 500 && failure.status <= 599);

    if (!retryable || context.retries >= 3) throw failure;

    const headerDelay = retryAfterMs(failure.headers);
    const delay = headerDelay ??
      (1000 * 2 ** context.retries + Math.floor(Math.random() * 251));

    if (delay >= context.deadline - performance.now()) {
      if (headerDelay !== null) {
        const error = new Error(
          "The provider requested a longer wait. Try again later."
        );
        error.code = "LLM_RETRY_LATER";
        error.retryAfterSeconds = Math.ceil(headerDelay / 1000);
        throw error;
      }

      throw timeoutError();
    }

    context.retries++;

    console.log(JSON.stringify({
      event: "llm_retry",
      request_id: context.requestId,
      retry_number: context.retries,
      repair_count: repairCount,
      delay_ms: delay,
    }));

    await sleep(delay);
  }
}

module.exports = { createContext, complete };
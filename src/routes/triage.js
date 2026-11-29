const express = require("express");
const {
  TriageInputSchema,
  TriageOutputSchema,
} = require("../llm/schema");
const { classifyMessage } = require("../llm/triage");

const router = express.Router();

router.post("/", async (req, res) => {
  const input = TriageInputSchema.safeParse(req.body);

  if (!input.success) {
    return res.status(400).json({
      error: "Invalid request body.",
      issues: input.error.issues.map((issue) => ({
        field: issue.path.join(".") || "body",
        message: issue.message,
      })),
    });
  }

  const disabled =
    process.env.LLM_ENABLED?.trim().toLowerCase() === "false";

  const stub = process.env.LLM_STUB === "1";

  if (disabled || stub) {
    const output = TriageOutputSchema.safeParse({
      category: "other",
      urgency: "normal",
      confidence: 0,
      reason: disabled
        ? "AI triage is disabled; manual review is required."
        : "Stub mode returned this fixed response without a model call.",
    });

    if (!output.success) {
      return res.status(500).json({
        error: "The fallback failed output validation.",
      });
    }

    console.log(JSON.stringify({
      event: disabled ? "triage_disabled" : "triage_stub",
      model_calls: 0,
    }));

    return res.status(200).json(output.data);
  }

  try {
    const result = await classifyMessage(input.data.text);
    return res.status(200).json(result);
  } catch (error) {
    console.error(JSON.stringify({
      event: "triage_error",
      name: error.name,
      code: error.code ?? null,
      provider_status: error.status ?? null,
    }));

    if (error.code === "INVALID_MODEL_OUTPUT") {
      return res.status(422).json({ error: error.message });
    }

    if (
      error.name === "APIConnectionTimeoutError" ||
      error.status === 408 ||
      error.status === 504
    ) {
      return res.status(504).json({
        error: "The model request timed out.",
      });
    }

    if (
      error.code === "LLM_NOT_CONFIGURED" ||
      error.code === "QUARANTINE_WRITE_FAILED"
    ) {
      return res.status(500).json({ error: error.message });
    }

    if (error.code === "LLM_RETRY_LATER") {
      res.set("Retry-After", String(error.retryAfterSeconds));
      return res.status(503).json({ error: error.message });
    }

    if (error.status === 401 || error.status === 403) {
      return res.status(502).json({
        error: "The model provider rejected API access. Check the API key and permissions.",
        provider_status: error.status,
      });
    }

    if (error.status === 429 || error.status === 503) {
      const retryAfter = error.headers?.get?.("retry-after");
      if (retryAfter) res.set("Retry-After", retryAfter);

      return res.status(503).json({
        error: "The model provider is busy or rate-limited. Try again later.",
        provider_status: error.status,
      });
    }

    return res.status(502).json({
      error: "Unable to get a successful response from the model provider.",
      provider_status: error.status ?? null,
    });
  }
});

module.exports = router;
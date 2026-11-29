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

  if (process.env.LLM_STUB === "1") {
    const output = TriageOutputSchema.safeParse({
      category: "other",
      urgency: "normal",
      confidence: 0,
      reason: "Stub mode returned this fixed response without a model call.",
    });

    if (!output.success) {
      return res.status(500).json({
        error: "The configured stub failed output validation.",
      });
    }

    console.log(JSON.stringify({
      event: "triage_stub",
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

    if (error.name === "APIConnectionTimeoutError") {
      return res.status(504).json({
        error: "The model did not respond within 30 seconds.",
      });
    }

    if (
      error.code === "LLM_NOT_CONFIGURED" ||
      error.code === "QUARANTINE_WRITE_FAILED"
    ) {
      return res.status(500).json({ error: error.message });
    }

    return res.status(502).json({
      error: "Unable to get a successful response from the model provider.",
      provider_status: error.status ?? null,
    });
  }
});

module.exports = router;
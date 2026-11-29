const express = require("express");
const {
  TriageInputSchema,
  TriageOutputSchema,
} = require("../llm/schema");

const router = express.Router();

router.post("/", (req, res) => {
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

  if (process.env.LLM_STUB !== "1") {
    return res.status(503).json({
      error: "Real model integration is not wired yet. Set LLM_STUB=1.",
    });
  }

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

  console.log(JSON.stringify({ event: "triage_stub", model_calls: 0 }));
  return res.status(200).json(output.data);
});

module.exports = router;
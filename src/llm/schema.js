const { z } = require("zod");

const TriageInputSchema = z.strictObject({
  text: z
    .string()
    .max(2000, "text must be at most 2000 characters.")
    .trim()
    .min(1, "text must contain non-whitespace characters."),
});

const TriageOutputSchema = z.strictObject({
  category: z.enum(["billing", "bug", "feature", "other"]),
  urgency: z.enum(["low", "normal", "high"]),
  confidence: z.number().min(0).max(1),
  reason: z.string().trim().min(1).max(200),
});

module.exports = { TriageInputSchema, TriageOutputSchema };
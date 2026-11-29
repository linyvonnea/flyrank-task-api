const { TriageOutputSchema } = require("./schema");

function parseTriageOutput(raw) {
  if (typeof raw !== "string" || !raw.trim()) {
    return { success: false, error: "The model returned no text." };
  }

  const text = raw.trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  let parsed;

  try {
    parsed = JSON.parse(text);
  } catch (initialError) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");

    if (start < 0 || end < start) {
      return { success: false, error: initialError.message };
    }

    try {
      parsed = JSON.parse(text.slice(start, end + 1));
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  const output = TriageOutputSchema.safeParse(parsed);

  if (!output.success) {
    return {
      success: false,
      error: JSON.stringify(output.error.issues),
    };
  }

  return { success: true, data: output.data };
}

module.exports = { parseTriageOutput };
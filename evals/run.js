const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const {
  TriageInputSchema,
  TriageOutputSchema,
} = require("../src/llm/schema");

const root = path.resolve(__dirname, "..");
process.chdir(root);

function docker(args) {
  return execFileSync("docker", ["compose", ...args], {
    encoding: "utf8",
    timeout: 15_000,
    maxBuffer: 2 * 1024 * 1024,
  });
}

function hash(text) {
  return createHash("sha256").update(text).digest("hex");
}

async function main() {
  const cases = JSON.parse(await fs.readFile("evals/cases.json", "utf8"));

  if (
    !Array.isArray(cases) ||
    cases.length !== 8 ||
    new Set(cases.map((test) => test.id)).size !== 8
  ) {
    throw new Error("cases.json must contain eight cases with unique IDs.");
  }

  for (const test of cases) {
    if (typeof test.id !== "string" || !test.id.trim()) {
      throw new Error("Every case needs a non-empty string ID.");
    }

    TriageInputSchema.parse({ text: test.text });
    TriageOutputSchema.shape.category.parse(test.expected.category);
    TriageOutputSchema.shape.urgency.parse(test.expected.urgency);

    if (
      test.expected.uncertain !== undefined &&
      typeof test.expected.uncertain !== "boolean"
    ) {
      throw new Error("expected.uncertain must be a boolean.");
    }
  }

  const probe = [
    'const { PROMPT_VERSION } = require("./src/llm/triage");',
    'const fs = require("node:fs");',
    'const crypto = require("node:crypto");',
    'const prompt = fs.readFileSync("./prompts/" + PROMPT_VERSION + ".md");',
    'console.log(JSON.stringify({',
    '  enabled: process.env.LLM_ENABLED?.trim().toLowerCase() !== "false",',
    '  stub: process.env.LLM_STUB === "1",',
    '  key_configured: Boolean(process.env.LLM_API_KEY?.trim()),',
    '  model: process.env.LLM_MODEL,',
    '  prompt_version: PROMPT_VERSION,',
    '  prompt_sha256: crypto.createHash("sha256").update(prompt).digest("hex")',
    '}));',
  ].join("\n");

  const settings = JSON.parse(
    docker(["exec", "-T", "api", "node", "-e", probe])
  );

  if (!settings.enabled || settings.stub || !settings.key_configured) {
    throw new Error(
      "Enable real mode: LLM_ENABLED=true, LLM_STUB=0, and a configured key."
    );
  }

  const localPrompt = await fs.readFile(
    "prompts/" + settings.prompt_version + ".md"
  );

  if (hash(localPrompt) !== settings.prompt_sha256) {
    throw new Error(
      "The container has a different prompt. Rebuild before evaluating."
    );
  }

  let ready = false;

  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const response = await fetch("http://127.0.0.1:3000/health", {
        signal: AbortSignal.timeout(1000),
      });

      ready = response.ok;
      await response.body?.cancel();

      if (ready) break;
    } catch {}

    await sleep(500);
  }

  if (!ready) {
    throw new Error(
      "The API is not ready. Check docker compose logs api."
    );
  }

  const startedAt = new Date().toISOString();
  const results = [];
  let stoppedReason = null;

  for (const test of cases) {
    try {
      const response = await fetch("http://127.0.0.1:3000/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: test.text }),
        signal: AbortSignal.timeout(75_000),
      });

      const body = await response.json().catch(() => ({
        error: "The API returned non-JSON data.",
      }));

      const checked = TriageOutputSchema.safeParse(body);
      const output = response.status === 200 && checked.success
        ? checked.data
        : null;

      if (
        output &&
        [
          "AI triage is disabled; manual review is required.",
          "Stub mode returned this fixed response without a model call.",
        ].includes(output.reason)
      ) {
        throw new Error(
          "The API returned a fallback. This is not a real-model eval."
        );
      }

      const categoryMatch =
        output?.category === test.expected.category;

      const urgencyMatch =
        output?.urgency === test.expected.urgency;

      const unsureMatch = !test.expected.uncertain ||
        (output?.category === "other" &&
         output?.urgency === "normal" &&
         output?.confidence < 0.5);

      results.push({
        ...test,
        status: response.status,
        output,
        category_match: categoryMatch,
        urgency_match: urgencyMatch,
        unsure_match: unsureMatch,
        passed: Boolean(
          output && categoryMatch && urgencyMatch && unsureMatch
        ),
        error: output
          ? null
          : (body?.error ?? "Response failed output validation."),
      });

      console.log(
        test.id + ": expected=" + test.expected.category +
        ", actual=" + (output?.category ?? "ERROR") +
        ", checks=" + (results.at(-1).passed ? "PASS" : "FAIL")
      );

      if (response.status >= 500 || response.status === 429) {
        stoppedReason = "Stopped after HTTP " + response.status +
          " to avoid further calls during a provider or server failure.";
        break;
      }
    } catch (error) {
      stoppedReason = "Stopped on " + test.id + ": " + error.message;
      break;
    }

    await sleep(1000);
  }

  const complete = results.length === cases.length && !stoppedReason;
  let calls = [];
  let logError = null;

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      await sleep(250);

      const lines = docker([
        "logs", "--no-color", "--no-log-prefix",
        "--since", startedAt, "api",
      ]);

      calls = lines.split("\n").flatMap((line) => {
        try {
          const row = JSON.parse(line);

          return row.event === "llm_call" &&
            Date.parse(row.timestamp) >= Date.parse(startedAt)
            ? [row] : [];
        } catch {
          return [];
        }
      });

      if (
        new Set(calls.map((call) => call.request_id)).size ===
        results.length
      ) {
        break;
      }
    }
  } catch (error) {
    logError = error.message;
  }

  const categoryMatched =
    results.filter((row) => row.category_match).length;

  const allChecksPassed =
    results.filter((row) => row.passed).length;

  const logGroups =
    new Set(calls.map((call) => call.request_id)).size;

  const evidenceComplete = complete && !logError &&
    logGroups === results.length &&
    calls.every(
      (call) => call.prompt_version === settings.prompt_version
    );

  const evidence = {
    complete,
    cost_evidence_complete: evidenceComplete,
    date_manila: new Date(startedAt).toLocaleDateString("en-CA", {
      timeZone: "Asia/Manila",
    }),
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    prompt_version: settings.prompt_version,
    prompt_sha256: settings.prompt_sha256,
    configured_model: settings.model,
    observed_models: [
      ...new Set(calls.map((call) => call.model).filter(Boolean)),
    ],
    tested: results.length,
    total: cases.length,
    category_matched: categoryMatched,
    category_accuracy_percent: complete
      ? categoryMatched / cases.length * 100
      : null,
    all_checks_passed: allChecksPassed,
    failed_cases: results
      .filter((row) => !row.passed)
      .map((row) => row.id),
    stopped_reason: stoppedReason,
    log_error: logError,
    captured_provider_calls: calls.length,
    example: results.find(
      (row) => row.status === 200 && row.output
    ) ?? null,
    cost_log: calls.find(
      (call) => call.outcome === "success"
    ) ?? null,
  };

  await fs.writeFile(
    "evals/results.json",
    JSON.stringify({ ...evidence, results, calls }, null, 2) + "\n"
  );

  console.log("\nREADME EVIDENCE:");
  console.log(JSON.stringify(evidence, null, 2));

  if (!complete) {
    console.error("INCOMPLETE: this run has no final eval score.");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Eval setup failed: " + error.message);
  process.exitCode = 1;
});
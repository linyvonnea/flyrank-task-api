const { createClient } = require("@supabase/supabase-js");

function createSupabaseClient() {
  const { SUPABASE_URL, SUPABASE_KEY } = process.env;

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("SUPABASE_URL and SUPABASE_KEY are required.");
  }

  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}

async function checkSupabaseConnection() {
  const client = createSupabaseClient();

  const response = await fetch(
    new URL("/auth/v1/health", process.env.SUPABASE_URL),
    {
      headers: {
        apikey: process.env.SUPABASE_KEY
      },
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) {
    throw new Error(
      "Supabase Auth check failed (HTTP " + response.status + ")."
    );
  }

  return client;
}

module.exports = {
  createSupabaseClient,
  checkSupabaseConnection
};
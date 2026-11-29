const { createSupabaseClient } = require("./supabaseClient");

async function requireAuth(req, res, next) {
  const header = req.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    res.set("WWW-Authenticate", "Bearer");

    return res.status(401).json({
      error: "Provide an Authorization header with a Bearer access token.",
    });
  }

  const token = match[1];

  try {
    const supabase = createSupabaseClient();
    const { data, error } = await supabase.auth.getUser(token);

    if (error && (!error.status || error.status >= 500)) {
      return res.status(502).json({
        error: "Authentication service unavailable. Try again later.",
      });
    }

    if (error?.status === 429) {
      return res.status(429).json({
        error: "Too many attempts. Try again later.",
      });
    }

    if (error || !data?.user) {
      res.set("WWW-Authenticate", 'Bearer error="invalid_token"');

      return res.status(401).json({
        error: "Invalid or expired access token.",
      });
    }

    req.user = data.user;
    req.accessToken = token;
    return next();
  } catch {
    return res.status(500).json({
      error: "Authentication failed unexpectedly.",
    });
  }
}

module.exports = requireAuth;
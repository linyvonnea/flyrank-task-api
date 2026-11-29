const express = require("express");
const { createSupabaseClient } = require("./supabaseClient");
const requireAuth = require("./requireAuth");

const router = express.Router();

// Keep service failures separate from invalid user input.
function sendAuthError(res, error, defaultStatus) {
  if (!error.status || error.status >= 500) {
    return res.status(502).json({
      error: "Authentication service unavailable. Try again later.",
    });
  }

  if (error.status === 429) {
    return res.status(429).json({
      error: "Too many attempts. Try again later.",
    });
  }

  return res.status(defaultStatus).json({ error: error.message });
}

router.post("/signup", async (req, res) => {
  const { email, password } = req.body ?? {};

  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password.trim()
  ) {
    return res.status(400).json({
      error: "Email and password are required.",
    });
  }

  try {
    const supabase = createSupabaseClient();

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });

    if (error) {
      return sendAuthError(res, error, 400);
    }

    return res.status(201).json({
      message: data.session
        ? "Signup successful. You can now log in."
        : "Signup request accepted. Check your email for confirmation.",
      user: {
        id: data.user.id,
        email: data.user.email,
      },
    });
  } catch {
    return res.status(500).json({ error: "Signup failed unexpectedly." });
  }
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};

  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password.trim()
  ) {
    return res.status(400).json({
      error: "Email and password are required.",
    });
  }

  try {
    const supabase = createSupabaseClient();

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      return sendAuthError(res, error, 401);
    }

    return res.status(200).json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      token_type: data.session.token_type,
      expires_in: data.session.expires_in,
      user: {
        id: data.user.id,
        email: data.user.email,
      },
    });
  } catch {
    return res.status(500).json({ error: "Login failed unexpectedly." });
  }
});


router.post("/logout", requireAuth, async (req, res) => {
  try {
    const supabase = createSupabaseClient();

    const { error } = await supabase.auth.admin.signOut(
      req.accessToken,
      "local"
    );

    if (error) {
      return sendAuthError(res, error, 401);
    }

    return res.status(204).end();
  } catch {
    return res.status(500).json({
      error: "Logout failed unexpectedly.",
    });
  }
});


module.exports = router;
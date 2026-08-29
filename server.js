const express = require("express");
const crypto = require("crypto");
const path = require("path");
const { createClient } = require("@libsql/client");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const SESSION_SECRET = process.env.SESSION_SECRET || "development-only-change-me";
const ROOT = __dirname;

if (!process.env.TURSO_DATABASE_URL) {
  console.error(
    "TURSO_DATABASE_URL is not set. Create a Turso database and set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN."
  );
}

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

app.set("trust proxy", 1);

const contestants = [
  {
    id: "male-01",
    category: "male",
    name: "Kairo Cole",
    handle: "@kairo.cole",
    city: "Lagos",
    age: 24,
    image_url: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=900&q=88",
    accent: "#d8ff3e",
    bio: "Quiet confidence. A clean silhouette with a sharp point of view.",
  },
  {
    id: "male-02",
    category: "male",
    name: "Milan Ade",
    handle: "@milan.ade",
    city: "Abuja",
    age: 26,
    image_url: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=900&q=88",
    accent: "#ff775f",
    bio: "Modern tailoring, old-soul presence, and a camera-ready calm.",
  },
  {
    id: "male-03",
    category: "male",
    name: "Tobi West",
    handle: "@tobi.west",
    city: "Port Harcourt",
    age: 23,
    image_url: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe6?auto=format&fit=crop&w=900&q=88",
    accent: "#9b8cff",
    bio: "Athletic energy with an instinct for movement and light.",
  },
  {
    id: "male-04",
    category: "male",
    name: "Eli Grant",
    handle: "@eli.grant",
    city: "Ibadan",
    age: 25,
    image_url: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=900&q=88",
    accent: "#ffca6b",
    bio: "A precise face, an expressive gaze, and a taste for the unexpected.",
  },
  {
    id: "female-01",
    category: "female",
    name: "Nia James",
    handle: "@nia.james",
    city: "Lagos",
    age: 22,
    image_url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=900&q=88",
    accent: "#d8ff3e",
    bio: "Soft power and a luminous presence built for the big frame.",
  },
  {
    id: "female-02",
    category: "female",
    name: "Zuri Okafor",
    handle: "@zuri.okafor",
    city: "Enugu",
    age: 25,
    image_url: "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=900&q=88",
    accent: "#ff775f",
    bio: "A bold point of view with effortless editorial energy.",
  },
  {
    id: "female-03",
    category: "female",
    name: "Maya Bello",
    handle: "@maya.bello",
    city: "Abuja",
    age: 23,
    image_url: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=900&q=88",
    accent: "#9b8cff",
    bio: "Thoughtful, magnetic, and impossible to miss in a room.",
  },
  {
    id: "female-04",
    category: "female",
    name: "Sade Lane",
    handle: "@sade.lane",
    city: "Calabar",
    age: 24,
    image_url: "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?auto=format&fit=crop&w=900&q=88",
    accent: "#ffca6b",
    bio: "Graphic beauty, grounded confidence, and a playful edge.",
  },
];

async function initDb() {
  await client.execute("PRAGMA foreign_keys = ON;");

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS contestants (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL CHECK (category IN ('male', 'female')),
      name TEXT NOT NULL,
      handle TEXT NOT NULL,
      city TEXT NOT NULL,
      age INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      accent TEXT NOT NULL,
      bio TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL CHECK (category IN ('male', 'female')),
      contestant_id TEXT NOT NULL REFERENCES contestants(id),
      device_hash TEXT NOT NULL,
      ip_hash TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (category, device_hash)
    );

    CREATE INDEX IF NOT EXISTS idx_votes_category_contestant
      ON votes(category, contestant_id);
    CREATE INDEX IF NOT EXISTS idx_votes_ip_hash_created
      ON votes(ip_hash, created_at);

    CREATE TABLE IF NOT EXISTS voter_locks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL CHECK (category IN ('male', 'female')),
      fingerprint_hash TEXT NOT NULL,
      locked_until TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (category, fingerprint_hash)
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await client.batch(
    contestants.map((c) => ({
      sql: `
        INSERT OR IGNORE INTO contestants
        (id, category, name, handle, city, age, image_url, accent, bio)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [c.id, c.category, c.name, c.handle, c.city, c.age, c.image_url, c.accent, c.bio],
    })),
    "write"
  );

  await client.batch(
    [
      { sql: "INSERT OR IGNORE INTO app_settings(key, value) VALUES (?, ?)", args: ["voting_open", "0"] },
      { sql: "INSERT OR IGNORE INTO app_settings(key, value) VALUES (?, ?)", args: ["lock_until", ""] },
      { sql: "INSERT OR IGNORE INTO app_settings(key, value) VALUES (?, ?)", args: ["lock_minutes", "1440"] },
    ],
    "write"
  );
}

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "img-src 'self' https://images.unsplash.com data:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "script-src 'self'",
      "script-src-attr 'unsafe-inline'",
      "connect-src 'self'",
      "font-src 'self' https://fonts.gstatic.com",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ")
  );
  next();
});

const requestWindows = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const address = getClientIp(req);
  const existing = requestWindows.get(address) || { start: now, count: 0 };
  if (now - existing.start > 60_000) {
    existing.start = now;
    existing.count = 0;
  }
  existing.count += 1;
  requestWindows.set(address, existing);
  if (existing.count > 120) {
    return res.status(429).json({ error: "Too many requests. Please try again shortly." });
  }
  next();
}
app.use("/api", rateLimit);

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  return String(forwarded ? forwarded.split(",")[0] : req.socket.remoteAddress || "unknown").trim();
}

function getDeviceSignal(req) {
  return [
    getClientIp(req),
    req.headers["user-agent"] || "",
    req.headers["accept-language"] || "",
    req.headers["sec-ch-ua"] || "",
    req.headers["sec-ch-ua-platform"] || "",
    req.headers["sec-ch-ua-mobile"] || "",
  ].join("|");
}

function digest(value) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(String(value)).digest("hex");
}

function createDeviceToken() {
  const raw = crypto.randomBytes(32).toString("base64url");
  return `${raw}.${digest(raw)}`;
}

function readCookie(header, name) {
  const cookies = String(header || "").split(";").map((item) => item.trim());
  const found = cookies.find((item) => item.startsWith(`${name}=`));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

function validDeviceToken(token) {
  if (!token || !token.includes(".")) return false;
  const [raw, signature] = token.split(".");
  const expected = digest(raw);
  return signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function ensureDeviceCookie(req, res) {
  let token = readCookie(req.headers.cookie, "mv_device");
  if (!validDeviceToken(token)) {
    token = createDeviceToken();
    const flags = [
      `mv_device=${encodeURIComponent(token)}`,
      "Max-Age=31536000",
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      IS_PRODUCTION ? "Secure" : "",
    ].filter(Boolean).join("; ");
    res.setHeader("Set-Cookie", flags);
  }
  return token;
}

function validCategory(category) {
  return category === "male" || category === "female";
}

async function readSetting(executor, key) {
  const result = await executor.execute({ sql: "SELECT value FROM app_settings WHERE key = ?", args: [key] });
  return result.rows[0]?.value || "";
}

async function getSetting(key) {
  return readSetting(client, key);
}

async function setSetting(key, value) {
  await client.execute({
    sql: `
      INSERT INTO app_settings(key, value, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
    `,
    args: [key, String(value)],
  });
}

async function computeVotingWindow(executor) {
  const lockUntil = await readSetting(executor, "lock_until");
  const open = (await readSetting(executor, "voting_open")) === "1";
  const active = open && Boolean(lockUntil) && new Date(lockUntil).getTime() > Date.now();
  const lockMinutes = Number((await readSetting(executor, "lock_minutes")) || 1440);
  return {
    open: active,
    lockUntil: active ? lockUntil : null,
    lockMinutes,
  };
}

async function getVotingWindow() {
  return computeVotingWindow(client);
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const expected = `${req.protocol}://${req.get("host")}`;
  return origin === expected;
}

function adminKeyMatches(req) {
  const configured = process.env.ADMIN_KEY;
  const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!configured || !supplied || supplied.length !== configured.length) return false;
  return crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(configured));
}

function requireAdmin(req, res, next) {
  if (!adminKeyMatches(req)) {
    return res.status(process.env.ADMIN_KEY ? 401 : 503).json({
      error: process.env.ADMIN_KEY
        ? "Admin authorization required."
        : "ADMIN_KEY is not configured for this deployment.",
    });
  }
  next();
}

app.get("/api/session", async (req, res) => {
  const token = ensureDeviceCookie(req, res);
  const deviceHash = digest(token);
  const result = await client.execute({
    sql: "SELECT category FROM votes WHERE device_hash = ?",
    args: [deviceHash],
  });
  res.json({
    votedCategories: result.rows.map((row) => row.category),
    deviceProtected: true,
    votingWindow: await getVotingWindow(),
  });
});

app.get("/api/contestants", async (req, res) => {
  const category = String(req.query.category || "").toLowerCase();
  if (!validCategory(category)) {
    return res.status(400).json({ error: "Choose a valid category." });
  }
  const result = await client.execute({
    sql: `
      SELECT id, category, name, handle, city, age, image_url, accent, bio
      FROM contestants WHERE category = ? ORDER BY id
    `,
    args: [category],
  });
  res.json({ category, contestants: result.rows });
});

app.get("/api/results", async (req, res) => {
  const category = String(req.query.category || "").toLowerCase();
  if (!validCategory(category)) {
    return res.status(400).json({ error: "Choose a valid category." });
  }
  const result = await client.execute({
    sql: `
      SELECT c.id, c.name, c.category, COUNT(v.id) AS votes
      FROM contestants c
      LEFT JOIN votes v ON v.contestant_id = c.id AND v.category = c.category
      WHERE c.category = ?
      GROUP BY c.id
      ORDER BY votes DESC, c.id ASC
    `,
    args: [category],
  });
  const rows = result.rows.map((row, index) => ({ ...row, rank: index + 1, votes: Number(row.votes) }));
  const total = rows.reduce((sum, row) => sum + row.votes, 0);
  res.json({
    category,
    totalVotes: total,
    updatedAt: new Date().toISOString(),
    results: rows.map((row) => ({ ...row, percentage: total ? Math.round((row.votes / total) * 1000) / 10 : 0 })),
  });
});

app.get("/api/admin/status", requireAdmin, async (req, res) => {
  const window = await getVotingWindow();
  const result = await client.execute(`
    SELECT category, COUNT(*) AS votes
    FROM votes GROUP BY category ORDER BY category
  `);
  const counts = result.rows.map((row) => ({ category: row.category, votes: Number(row.votes) }));
  res.json({
    configured: true,
    votingWindow: window,
    counts,
    totalVotes: counts.reduce((sum, row) => sum + row.votes, 0),
  });
});

app.post("/api/admin/voting-window", requireAdmin, async (req, res) => {
  const action = req.body?.action;
  if (action === "close") {
    await setSetting("voting_open", "0");
    return res.json({ success: true, votingWindow: await getVotingWindow() });
  }
  if (action !== "open") {
    return res.status(400).json({ error: "Choose open or close." });
  }
  const lockMinutes = Math.min(10080, Math.max(1, Number(req.body?.lockMinutes || 1440)));
  if (!Number.isFinite(lockMinutes)) {
    return res.status(400).json({ error: "Lock period must be a valid number of minutes." });
  }
  const lockUntil = new Date(Date.now() + lockMinutes * 60 * 1000).toISOString();
  await setSetting("lock_minutes", Math.round(lockMinutes));
  await setSetting("lock_until", lockUntil);
  await setSetting("voting_open", "1");
  res.json({ success: true, votingWindow: await getVotingWindow() });
});

async function createVote({ category, contestantId, deviceHash, fingerprintHash, ipHash, userAgent, lockUntil }) {
  const tx = await client.transaction("write");
  try {
    const votingWindow = await computeVotingWindow(tx);
    if (!votingWindow.open) {
      const error = new Error("Voting is currently closed.");
      error.code = "VOTING_CLOSED";
      throw error;
    }

    const contestantResult = await tx.execute({
      sql: "SELECT id FROM contestants WHERE id = ? AND category = ?",
      args: [contestantId, category],
    });
    if (!contestantResult.rows[0]) {
      const error = new Error("That contestant is not available in this route.");
      error.code = "INVALID_CONTESTANT";
      throw error;
    }

    const existingResult = await tx.execute({
      sql: "SELECT 1 FROM votes WHERE category = ? AND device_hash = ?",
      args: [category, deviceHash],
    });
    if (existingResult.rows[0]) {
      const error = new Error("This device has already voted in this category.");
      error.code = "ALREADY_VOTED";
      throw error;
    }

    const lockResult = await tx.execute({
      sql: `
        SELECT 1 FROM voter_locks
        WHERE category = ? AND fingerprint_hash = ? AND locked_until > ?
      `,
      args: [category, fingerprintHash, new Date().toISOString()],
    });
    if (lockResult.rows[0]) {
      const error = new Error("This device has already voted in this division during the active voting window.");
      error.code = "FINGERPRINT_LOCKED";
      throw error;
    }

    await tx.execute({
      sql: `
        INSERT INTO votes(category, contestant_id, device_hash, ip_hash, user_agent)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [category, contestantId, deviceHash, ipHash, userAgent],
    });

    await tx.execute({
      sql: `
        INSERT INTO voter_locks(category, fingerprint_hash, locked_until)
        VALUES (?, ?, ?)
        ON CONFLICT(category, fingerprint_hash) DO UPDATE SET locked_until = excluded.locked_until
      `,
      args: [category, fingerprintHash, lockUntil],
    });

    await tx.commit();
  } catch (error) {
    await tx.rollback().catch(() => {});
    throw error;
  }
}

app.post("/api/votes", async (req, res) => {
  if (!sameOrigin(req) || req.headers["x-vote-intent"] !== "modeling-vote") {
    return res.status(403).json({ error: "Vote request could not be verified." });
  }
  const category = String(req.body?.category || "").toLowerCase();
  const contestantId = String(req.body?.contestantId || "");
  if (!validCategory(category) || !/^[a-z]+-\d{2}$/.test(contestantId)) {
    return res.status(400).json({ error: "Select a valid contestant." });
  }
  const token = ensureDeviceCookie(req, res);
  const deviceHash = digest(token);
  const fingerprintHash = digest(getDeviceSignal(req));
  const ipHash = digest(getClientIp(req));
  const votingWindow = await getVotingWindow();
  try {
    await createVote({
      category,
      contestantId,
      deviceHash,
      fingerprintHash,
      ipHash,
      userAgent: String(req.headers["user-agent"] || "").slice(0, 500),
      lockUntil: votingWindow.lockUntil,
    });
    res.status(201).json({ success: true, category, contestantId });
  } catch (error) {
    if (error.code === "VOTING_CLOSED") {
      return res.status(423).json({ error: error.message, votingClosed: true });
    }
    if (error.code === "ALREADY_VOTED") {
      return res.status(409).json({ error: error.message, voted: true });
    }
    if (error.code === "FINGERPRINT_LOCKED") {
      return res.status(409).json({ error: error.message, voted: true });
    }
    if (error.code === "INVALID_CONTESTANT") {
      return res.status(404).json({ error: error.message });
    }
    console.error("Vote transaction failed:", error);
    res.status(500).json({ error: "Your vote could not be saved. Please try again." });
  }
});

app.use(express.static(path.join(ROOT, "public"), { extensions: ["html"] }));
app.get("/{*splat}", (req, res) => res.sendFile(path.join(ROOT, "public", "index.html")));

initDb()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Modeling Vote is running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to initialize database:", error);
    process.exit(1);
  });

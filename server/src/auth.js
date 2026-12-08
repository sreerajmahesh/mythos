// Auth: scrypt password hashing + hand-rolled HS256 JWT in an httpOnly cookie.
// (No jsonwebtoken dependency — signing/verification is ~40 lines of node:crypto.)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { q } from "./db.js";

const COOKIE = "mythos_token";
const TOKEN_TTL_SEC = 7 * 24 * 60 * 60;

function devSecret() {
  const dir = path.join(process.cwd(), ".secrets");
  const file = path.join(dir, "jwt.txt");
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const secret = crypto.randomBytes(48).toString("hex");
    fs.writeFileSync(file, secret, { mode: 0o600 });
    console.warn("[auth] JWT_SECRET not set — generated a dev secret at .secrets/jwt.txt");
    return secret;
  }
}
const SECRET = process.env.JWT_SECRET || devSecret();

/* ── Passwords ────────────────────────────────────────────────────────── */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}
export function verifyPassword(password, stored) {
  try {
    const [scheme, saltHex, hashHex] = String(stored).split(":");
    if (scheme !== "scrypt") return false;
    const expected = Buffer.from(hashHex, "hex");
    const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/* ── Tokens ───────────────────────────────────────────────────────────── */
const b64url = (buf) => Buffer.from(buf).toString("base64url");
function hmac(data) {
  return crypto.createHmac("sha256", SECRET).update(data).digest();
}
export function signToken(payload) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + TOKEN_TTL_SEC }));
  const sig = b64url(hmac(`${header}.${body}`));
  return `${header}.${body}.${sig}`;
}
export function verifyToken(token) {
  try {
    const [header, body, sig] = String(token).split(".");
    if (!header || !body || !sig) return null;
    const expected = hmac(`${header}.${body}`);
    const given = Buffer.from(sig, "base64url");
    if (given.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(given, expected)) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

/* ── Cookies + middleware ─────────────────────────────────────────────── */
export function setAuthCookie(res, token) {
  const secure = process.env.COOKIE_SECURE === "1" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${TOKEN_TTL_SEC}${secure}`
  );
}
export function clearAuthCookie(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}
function readToken(req) {
  const cookie = req.headers.cookie || "";
  const m = cookie.match(new RegExp(`${COOKIE}=([^;]+)`));
  if (m) return decodeURIComponent(m[1]);
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7);
  return null;
}
export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    energy: row.energy,
    createdAt: row.created_at,
  };
}
export function requireAuth(req, res, next) {
  const token = readToken(req);
  const payload = token ? verifyToken(token) : null;
  if (!payload) return res.status(401).json({ error: "Not signed in." });
  const user = q.get("SELECT * FROM users WHERE id = ?", payload.sub);
  if (!user) return res.status(401).json({ error: "Account no longer exists." });
  req.user = user;
  next();
}
export function optionalAuth(req, res, next) {
  const token = readToken(req);
  const payload = token ? verifyToken(token) : null;
  req.user = payload ? q.get("SELECT * FROM users WHERE id = ?", payload.sub) || null : null;
  next();
}

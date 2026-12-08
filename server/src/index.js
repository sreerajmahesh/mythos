// Mythos server: Express API (SSE story turns) + static client serving.
import "./env.js"; // must run before other modules read process.env
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { router } from "./routes.js";
import { seedIfEmpty } from "./seed.js";
import { aiStatus } from "./ai.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

/* security headers (hand-rolled, no helmet dep) */
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
  });
  next();
});
app.use(express.json({ limit: "120kb" }));

/* request log (API only) */
app.use("/api", (req, res, next) => {
  const t0 = Date.now();
  res.on("finish", () => console.log(`${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - t0}ms)`));
  next();
});

app.use("/api", router);

/* static client + SPA fallback */
const dist = path.join(root, "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: "1d", index: false }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(dist, "index.html"));
  });
} else {
  app.get("/", (req, res) => res.json({ service: "mythos-api", hint: "Client not built. Run `npm run build` or `npm run dev:client`." }));
}

/* JSON error handler */
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error("[error]", err);
  res.status(err.status || 500).json({ error: err.message || "Internal server error." });
});

seedIfEmpty(); // idempotent — safe on every boot/import

export function startServer(port = Number(process.env.PORT || 3001)) {
  const server = app.listen(port, "0.0.0.0", () => {
    const ai = aiStatus();
    console.log(`\n✦ Mythos API listening on http://0.0.0.0:${port}`);
    console.log(`  AI provider: ${ai.provider} (${ai.model}) · demo login: demo@mythos.app / demo1234\n`);
  });
  return server;
}

/* Only auto-start when run directly (not when imported by tests). */
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) startServer();

export default app;

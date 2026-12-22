import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { createClient, type Client as LibsqlClient } from "@libsql/client";
import { drizzle as drizzleBunSqlite } from "drizzle-orm/bun-sqlite";
import { drizzle as drizzleLibsql } from "drizzle-orm/libsql";
import type { ActionDefinition, BlobStore, Ctx } from "@hatch/space-sdk";
import { Actions } from "./src/actions";
import * as schema from "./src/schema";

const ROOT = path.resolve(import.meta.dir, "..");
const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number(process.env.PORT ?? 8080);
const DB_PATH = path.resolve(ROOT, process.env.DATABASE_PATH ?? "./data/app.db");
const TURSO_URL = (process.env.TURSO_DATABASE_URL ?? "").trim();
const TURSO_AUTH_TOKEN = (process.env.TURSO_AUTH_TOKEN ?? "").trim() || undefined;
const BLOB_DIR = path.resolve(ROOT, process.env.BLOB_DIR ?? "./data/blobs");
const CLIENT_DIST = path.resolve(ROOT, "./client/dist");
const DRIZZLE_DIR = path.resolve(ROOT, "./drizzle");
const MAX_BODY_BYTES = 4 * 1024 * 1024; // 4 MB limit matching Caddy/Render

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  // Required so embedded YouTube players receive origin/referrer without Error 153
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
};

mkdirSync(BLOB_DIR, { recursive: true });

function loadMigrationEntries() {
  const journalPath = path.join(DRIZZLE_DIR, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: Array<{ tag: string }>;
  };
  return journal.entries.map((entry) => {
    const sqlPath = path.join(DRIZZLE_DIR, `${entry.tag}.sql`);
    const raw = readFileSync(sqlPath, "utf8");
    const statements = raw
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return { tag: entry.tag, statements };
  });
}

let sqlite: Database | null = null;
let libsql: LibsqlClient | null = null;
let db: unknown;
let dbModeLabel = "";

if (TURSO_URL) {
  libsql = createClient({ url: TURSO_URL, authToken: TURSO_AUTH_TOKEN });
  dbModeLabel = `Turso/libSQL (${TURSO_URL.replace(/\?.*$/, "")})`;

  await libsql.execute(
    "CREATE TABLE IF NOT EXISTS _local_migrations (tag TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);",
  );
  const existingRows = await libsql.execute("SELECT tag FROM _local_migrations");
  const applied = new Set(existingRows.rows.map((r) => String(r.tag)));

  for (const entry of loadMigrationEntries()) {
    if (applied.has(entry.tag)) continue;
    for (const stmt of entry.statements) {
      await libsql.execute(stmt);
    }
    await libsql.execute({
      sql: "INSERT INTO _local_migrations (tag, applied_at) VALUES (?, ?)",
      args: [entry.tag, Date.now()],
    });
    console.log(`[db:turso] applied migration ${entry.tag}`);
  }

  if (process.env.NODE_ENV === "production" && process.env.ALLOW_SEED_ADMIN !== "1") {
    const seedRes = await libsql.execute(
      "SELECT id, role, locked FROM accounts WHERE username = 'admin_quannhau' AND email = 'admin@quannhau.local' LIMIT 1",
    );
    const seedAdmin = seedRes.rows[0] as { id?: unknown; role?: unknown; locked?: unknown } | undefined;
    if (seedAdmin && (String(seedAdmin.role) === "admin" || Number(seedAdmin.locked) === 0)) {
      const seedId = Number(seedAdmin.id);
      await libsql.execute({ sql: "UPDATE accounts SET role = 'user', locked = 1 WHERE id = ?", args: [seedId] });
      await libsql.execute({ sql: "DELETE FROM sessions WHERE account_id = ?", args: [seedId] });
      console.log("[security] locked and demoted hardcoded seed account 'admin_quannhau'");
    }
  }

  const adminUsername = (process.env.ADMIN_USERNAME ?? "").trim();
  if (adminUsername) {
    const targetRes = await libsql.execute({
      sql: "SELECT id, username, role, locked FROM accounts WHERE lower(username) = lower(?) LIMIT 1",
      args: [adminUsername],
    });
    const target = targetRes.rows[0] as { id?: unknown; username?: unknown; role?: unknown; locked?: unknown } | undefined;
    if (target) {
      if (String(target.role) !== "admin" || Number(target.locked) !== 0) {
        await libsql.execute({ sql: "UPDATE accounts SET role = 'admin', locked = 0 WHERE id = ?", args: [Number(target.id)] });
        console.log(`[security] promoted '${String(target.username)}' to admin`);
      }
    } else {
      console.log(`[security] ADMIN_USERNAME='${adminUsername}' not registered yet; register it and restart to promote`);
    }
  }

  const maxAccounts = Number(process.env.MAX_ACCOUNTS);
  if (Number.isInteger(maxAccounts) && maxAccounts >= 10 && maxAccounts <= 1_000_000) {
    await libsql.execute({
      sql: "INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      args: ["max_accounts", String(maxAccounts)],
    });
  }
  const maxConcurrent = Number(process.env.MAX_CONCURRENT);
  if (Number.isInteger(maxConcurrent) && maxConcurrent >= 1 && maxConcurrent <= 1_000_000) {
    await libsql.execute({
      sql: "INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      args: ["max_concurrent", String(maxConcurrent)],
    });
  }

  db = drizzleLibsql(libsql, { schema });
} else {
  mkdirSync(path.dirname(DB_PATH), { recursive: true });
  sqlite = new Database(DB_PATH, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA busy_timeout = 5000;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  dbModeLabel = `SQLite (${DB_PATH})`;

  sqlite.exec(
    "CREATE TABLE IF NOT EXISTS _local_migrations (tag TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);",
  );
  const applied = new Set(
    (sqlite.query("SELECT tag FROM _local_migrations").all() as Array<{ tag: string }>).map(
      (r) => r.tag,
    ),
  );
  const insertMigration = sqlite.prepare(
    "INSERT INTO _local_migrations (tag, applied_at) VALUES (?, ?)",
  );

  for (const entry of loadMigrationEntries()) {
    if (applied.has(entry.tag)) continue;
    sqlite.exec("BEGIN;");
    try {
      for (const stmt of entry.statements) {
        sqlite.exec(stmt);
      }
      insertMigration.run(entry.tag, Date.now());
      sqlite.exec("COMMIT;");
      console.log(`[db] applied migration ${entry.tag}`);
    } catch (err) {
      sqlite.exec("ROLLBACK;");
      throw new Error(`Failed migration ${entry.tag}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (process.env.NODE_ENV === "production" && process.env.ALLOW_SEED_ADMIN !== "1") {
    const seedAdmin = sqlite
      .query("SELECT id, role, locked FROM accounts WHERE username = 'admin_quannhau' AND email = 'admin@quannhau.local' LIMIT 1")
      .get() as { id: number; role: string; locked: number } | null;
    if (seedAdmin && (seedAdmin.role === "admin" || seedAdmin.locked === 0)) {
      sqlite.prepare("UPDATE accounts SET role = 'user', locked = 1 WHERE id = ?").run(seedAdmin.id);
      sqlite.prepare("DELETE FROM sessions WHERE account_id = ?").run(seedAdmin.id);
      console.log("[security] locked and demoted hardcoded seed account 'admin_quannhau'");
    }
  }

  const adminUsername = (process.env.ADMIN_USERNAME ?? "").trim();
  if (adminUsername) {
    const target = sqlite
      .query("SELECT id, username, role, locked FROM accounts WHERE lower(username) = lower(?) LIMIT 1")
      .get(adminUsername) as { id: number; username: string; role: string; locked: number } | null;
    if (target) {
      if (target.role !== "admin" || target.locked !== 0) {
        sqlite.prepare("UPDATE accounts SET role = 'admin', locked = 0 WHERE id = ?").run(target.id);
        console.log(`[security] promoted '${target.username}' to admin`);
      }
    } else {
      console.log(`[security] ADMIN_USERNAME='${adminUsername}' not registered yet; register it and restart to promote`);
    }
  }

  const upsertConfig = sqlite.prepare(
    "INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  );
  const maxAccounts = Number(process.env.MAX_ACCOUNTS);
  if (Number.isInteger(maxAccounts) && maxAccounts >= 10 && maxAccounts <= 1_000_000) {
    upsertConfig.run("max_accounts", String(maxAccounts));
  }
  const maxConcurrent = Number(process.env.MAX_CONCURRENT);
  if (Number.isInteger(maxConcurrent) && maxConcurrent >= 1 && maxConcurrent <= 1_000_000) {
    upsertConfig.run("max_concurrent", String(maxConcurrent));
  }

  db = drizzleBunSqlite(sqlite, { schema });
}

function resolveBlobPath(key: string): string | null {
  if (!key || key.startsWith("/") || key.includes("\0")) return null;
  const normalized = path.posix.normalize(key.replaceAll("\\", "/"));
  if (normalized.startsWith("..") || normalized.includes("/../") || normalized === ".") {
    return null;
  }
  const full = path.resolve(BLOB_DIR, normalized);
  if (!full.startsWith(BLOB_DIR + path.sep)) return null;
  return full;
}

const blobs: BlobStore = {
  async put(key, data, options) {
    const filePath = resolveBlobPath(key);
    if (!filePath) throw new Error("Invalid blob key");
    mkdirSync(path.dirname(filePath), { recursive: true });
    await Bun.write(filePath, data);
    if (options?.contentType) {
      await Bun.write(`${filePath}.meta.json`, JSON.stringify({ contentType: options.contentType }));
    }
  },
  async getUrl(key) {
    const safeKey = key.replace(/^\/+/, "");
    return `/blobs/${safeKey.split("/").map(encodeURIComponent).join("/")}`;
  },
  async delete(key) {
    const filePath = resolveBlobPath(key);
    if (!filePath) return;
    rmSync(filePath, { force: true });
    rmSync(`${filePath}.meta.json`, { force: true });
  },
};

const ctx: Ctx = {
  db: (() => db) as Ctx["db"],
  blobs,
};

function mimeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html": return "text/html; charset=utf-8";
    case ".js":
    case ".mjs": return "text/javascript; charset=utf-8";
    case ".css": return "text/css; charset=utf-8";
    case ".json": return "application/json; charset=utf-8";
    case ".webp": return "image/webp";
    case ".png": return "image/png";
    case ".jpg":
    case ".jpeg": return "image/jpeg";
    case ".svg": return "image/svg+xml";
    case ".map": return "application/json; charset=utf-8";
    case ".woff2": return "font/woff2";
    default: return "application/octet-stream";
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...SECURITY_HEADERS,
    },
  });
}

const actionsMap = Actions as unknown as Record<string, ActionDefinition>;

const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = url.pathname;

    if (req.method === "GET" && pathname === "/health") {
      try {
        const res = await actionsMap.health!.handler(ctx, {});
        return jsonResponse(res);
      } catch (err) {
        return jsonResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
      }
    }

    if (req.method === "POST" && pathname === "/actions") {
      const contentLength = Number(req.headers.get("content-length") ?? "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
        return jsonResponse({ error: "Payload too large" }, 413);
      }
      let rawText: string;
      try {
        rawText = await req.text();
      } catch {
        return jsonResponse({ error: "Failed to read request body" }, 400);
      }
      if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
        return jsonResponse({ error: "Payload too large" }, 413);
      }
      let body: { action?: unknown; args?: unknown };
      try {
        body = JSON.parse(rawText) as { action?: unknown; args?: unknown };
      } catch {
        return jsonResponse({ error: "Invalid JSON body" }, 400);
      }
      const actionName = typeof body?.action === "string" ? body.action : "";
      const actionDef = Object.prototype.hasOwnProperty.call(actionsMap, actionName)
        ? actionsMap[actionName]
        : undefined;
      if (!actionDef) {
        return jsonResponse({ error: `Unknown action: ${actionName}` }, 404);
      }
      const parsed = actionDef.request.safeParse(body?.args ?? {});
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        const msg = firstIssue
          ? `${firstIssue.path.join(".") || "args"}: ${firstIssue.message}`
          : "Invalid action arguments";
        return jsonResponse({ error: msg }, 400);
      }
      try {
        const result = await actionDef.handler(ctx, parsed.data);
        return jsonResponse(result);
      } catch (err) {
        console.error(`[action:${actionName}]`, err);
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Internal server error" },
          500,
        );
      }
    }

    if (req.method === "GET" && pathname.startsWith("/blobs/")) {
      let decodedKey: string;
      try {
        decodedKey = pathname
          .slice("/blobs/".length)
          .split("/")
          .map(decodeURIComponent)
          .join("/");
      } catch {
        return new Response("Bad Request", { status: 400, headers: SECURITY_HEADERS });
      }
      const filePath = resolveBlobPath(decodedKey);
      if (!filePath || !existsSync(filePath)) {
        return new Response("Not Found", { status: 404, headers: SECURITY_HEADERS });
      }
      let contentType = mimeForPath(filePath);
      const metaPath = `${filePath}.meta.json`;
      if (existsSync(metaPath)) {
        try {
          const meta = JSON.parse(readFileSync(metaPath, "utf8")) as { contentType?: string };
          if (typeof meta.contentType === "string" && meta.contentType) {
            contentType = meta.contentType;
          }
        } catch {
          // ignore malformed meta
        }
      }
      return new Response(Bun.file(filePath), {
        headers: {
          "content-type": contentType,
          "cache-control": "public, max-age=3600",
          ...SECURITY_HEADERS,
        },
      });
    }

    if (req.method === "GET" || req.method === "HEAD") {
      let rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      try {
        rel = decodeURIComponent(rel);
      } catch {
        return new Response("Bad Request", { status: 400, headers: SECURITY_HEADERS });
      }
      const candidate = path.resolve(CLIENT_DIST, rel);
      if (candidate.startsWith(CLIENT_DIST + path.sep) && existsSync(candidate)) {
        const stat = await Bun.file(candidate).exists();
        if (stat) {
          const isHashed = rel.includes("-") && !rel.endsWith(".html");
          return new Response(Bun.file(candidate), {
            headers: {
              "content-type": mimeForPath(candidate),
              "cache-control": isHashed ? "public, max-age=31536000, immutable" : "no-cache",
              ...SECURITY_HEADERS,
            },
          });
        }
      }
      const indexFile = path.join(CLIENT_DIST, "index.html");
      if (existsSync(indexFile)) {
        return new Response(Bun.file(indexFile), {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-cache",
            ...SECURITY_HEADERS,
          },
        });
      }
      return new Response("Client bundle not built. Run `bun run build:client` first.", {
        status: 503,
        headers: SECURITY_HEADERS,
      });
    }

    return new Response("Method Not Allowed", { status: 405, headers: SECURITY_HEADERS });
  },
});

// Background simulated lottery draw runner (every 60s)
const drawTimer = setInterval(async () => {
  try {
    await actionsMap.runScheduledLotteryDraws!.handler(ctx, {});
  } catch (err) {
    console.error("[lottery-cron]", err);
  }
}, 60_000);
if (typeof drawTimer.unref === "function") drawTimer.unref();

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] received ${signal}, shutting down cleanly…`);
  clearInterval(drawTimer);
  try {
    server.stop(true);
  } catch { /* ignore */ }
  try {
    if (sqlite) {
      sqlite.exec("PRAGMA wal_checkpoint(TRUNCATE);");
      sqlite.close();
    }
    if (libsql) {
      libsql.close();
    }
  } catch (err) {
    console.error("[db] close error", err);
  }
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

console.log(`Game Quán Nhậu running at http://${HOST}:${server.port}`);
console.log(`Database: ${dbModeLabel}`);
console.log(`Blob storage: ${BLOB_DIR}`);

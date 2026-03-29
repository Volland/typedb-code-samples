/**
 * TypeQL Code Sample Runner
 *
 * Runs extracted TypeQL code samples against a TypeDB 3.x server via HTTP API.
 * Uses one-shot queries on port 8000.
 *
 * Usage:
 *   npx tsx run-samples.ts                     # Run all chapters
 *   npx tsx run-samples.ts --chapter ch05       # Run specific chapter
 *   npx tsx run-samples.ts --dry-run            # Parse-check only (no server)
 *   npx tsx run-samples.ts --chapter ch05 --verbose
 *
 * Environment:
 *   TYPEDB_HTTP=http://localhost:8000   (default)
 *   TYPEDB_USER=admin                  (default)
 *   TYPEDB_PASS=password               (default)
 */

import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const TYPEDB_HTTP = process.env.TYPEDB_HTTP ?? "http://localhost:8000";
const TYPEDB_USER = process.env.TYPEDB_USER ?? "admin";
const TYPEDB_PASS = process.env.TYPEDB_PASS ?? "password";
const CODE_DIR = __dirname;
const MANIFEST_PATH = path.join(CODE_DIR, "manifest.json");

interface BlockMeta {
  filename: string;
  type: "schema" | "insert" | "query" | "mixed";
  lineNumber: number;
  hasDefine: boolean;
  hasInsert: boolean;
  hasQuery: boolean;
}

interface ChapterMeta {
  title: string;
  manuscriptFile: string;
  blockCount: number;
  blocks: BlockMeta[];
}

interface Manifest {
  generatedAt: string;
  totalBlocks: number;
  chapters: Record<string, ChapterMeta>;
}

// ---------------------------------------------------------------------------
// TypeDB 3.x HTTP API helpers
// ---------------------------------------------------------------------------

let authToken: string | null = null;

function headers(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (authToken) h["Authorization"] = `Bearer ${authToken}`;
  return h;
}

async function typedbFetch(
  endpoint: string,
  method: "GET" | "POST" | "DELETE" = "GET",
  body?: unknown
): Promise<{ status: number; data: unknown }> {
  const opts: RequestInit = { method, headers: headers() };
  if (body !== undefined) opts.body = JSON.stringify(body);

  const res = await fetch(`${TYPEDB_HTTP}${endpoint}`, opts);
  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function signIn(): Promise<void> {
  // Try to sign in; TypeDB Core (open-source) may not require auth
  try {
    const { status, data } = await typedbFetch("/v1/signin", "POST", {
      username: TYPEDB_USER,
      password: TYPEDB_PASS,
    });
    if (status === 200 && data && typeof data === "object" && "token" in (data as Record<string, unknown>)) {
      authToken = (data as { token: string }).token;
      console.log("  Auth: signed in successfully");
    }
  } catch {
    // Auth not required (Core edition)
    console.log("  Auth: none required (TypeDB Core)");
  }
}

async function healthCheck(): Promise<boolean> {
  try {
    const { status } = await typedbFetch("/health");
    return status === 200 || status === 204;
  } catch {
    return false;
  }
}

async function listDatabases(): Promise<string[]> {
  const { data } = await typedbFetch("/v1/databases");
  if (data && typeof data === "object" && "databases" in (data as Record<string, unknown>)) {
    const dbs = (data as { databases: Array<{ name: string }> }).databases;
    return dbs.map((d) => d.name);
  }
  return [];
}

async function createDatabase(name: string): Promise<void> {
  await typedbFetch(`/v1/databases/${name}`, "POST");
}

async function deleteDatabase(name: string): Promise<void> {
  await typedbFetch(`/v1/databases/${name}`, "DELETE");
}

/** One-shot query: opens a temporary transaction, runs the query, commits if write/schema */
async function runQuery(
  database: string,
  query: string,
  transactionType: "schema" | "write" | "read"
): Promise<{ ok: boolean; data: unknown; error?: string }> {
  const { status, data } = await typedbFetch("/v1/query", "POST", {
    databaseName: database,
    transactionType,
    query,
    commit: transactionType !== "read",
  });

  if (status >= 200 && status < 300) {
    return { ok: true, data };
  }

  const errMsg =
    typeof data === "string"
      ? data
      : typeof data === "object" && data !== null
        ? JSON.stringify(data)
        : String(data);

  return { ok: false, data, error: errMsg };
}

// ---------------------------------------------------------------------------
// Query classification & splitting
// ---------------------------------------------------------------------------

function stripComments(source: string): string {
  return source
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n")
    .trim();
}

function getTransactionType(source: string): "schema" | "write" | "read" {
  const clean = stripComments(source);
  if (/^define\b/m.test(clean) || /^undefine\b/m.test(clean)) return "schema";
  if (/^insert\b/m.test(clean) || /^delete\b/m.test(clean)) return "write";
  // match...insert / match...delete = write
  if (/^match\b/m.test(clean) && (/\ninsert\b/m.test(clean) || /\ndelete\b/m.test(clean))) return "write";
  return "read";
}

/**
 * Split a code block into individual executable statements.
 * Handles multi-statement blocks (define + match, etc.).
 *
 * Key: `define` blocks can contain `fun` which internally has `match`/`return`.
 * We must NOT split at those inner keywords.
 */
function splitStatements(source: string): string[] {
  const clean = stripComments(source);
  if (!clean) return [];

  // If the block starts with `define`, keep it as one statement.
  // TypeDB 3.x `define` can contain entity/relation definitions AND `fun` definitions,
  // which internally contain `match`, `return`, etc.
  if (/^\s*define\b/m.test(clean)) {
    // Check if there's a top-level match/insert AFTER the define block ends.
    // A define block ends when a top-level match/insert appears that is NOT
    // inside a fun body. We detect this by checking indentation: fun bodies
    // are indented, top-level match is not.
    const lines = clean.split("\n");
    let inFun = false;
    let defineEnd = lines.length;

    for (let i = 1; i < lines.length; i++) {
      const trimmed = lines[i].trimStart();
      const indent = lines[i].length - lines[i].trimStart().length;

      if (/^fun\s/.test(trimmed)) {
        inFun = true;
        continue;
      }

      // A top-level (indent 0) match/insert after define means a new statement
      if (indent === 0 && /^(match|insert)\b/.test(trimmed) && !inFun) {
        defineEnd = i;
        break;
      }

      // End of fun body: next line at indentation 0 that isn't a continuation
      if (inFun && indent === 0 && !/^(match|return|let|not|select|fetch|reduce)\b/.test(trimmed)) {
        inFun = false;
      }
    }

    if (defineEnd < lines.length) {
      const definePart = lines.slice(0, defineEnd).join("\n").trim();
      const rest = lines.slice(defineEnd).join("\n").trim();
      const restStmts = splitStatements(rest);
      return [definePart, ...restStmts].filter((s) => s.length > 0);
    }

    return [clean];
  }

  const topLevelKw = /^(define|undefine|insert|match|fetch|get|group|reduce|select)\b/;
  const lines = clean.split("\n");
  const statements: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (topLevelKw.test(trimmed) && current.length > 0) {
      const prevKeyword = current[0].trimStart().split(/\s/)[0];
      const thisKeyword = trimmed.split(/\s/)[0];

      // These continuations are part of the same statement
      const isContinuation =
        (prevKeyword === "match" &&
          ["fetch", "get", "group", "reduce", "insert", "delete", "select"].includes(thisKeyword)) ||
        (prevKeyword === "delete" && thisKeyword === "insert");

      if (isContinuation) {
        current.push(line);
        continue;
      }

      statements.push(current.join("\n").trim());
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) {
    statements.push(current.join("\n").trim());
  }

  return statements.filter((s) => s.length > 0);
}

// ---------------------------------------------------------------------------
// Result tracking
// ---------------------------------------------------------------------------

interface SampleResult {
  chapter: string;
  filename: string;
  type: string;
  status: "pass" | "fail" | "skip";
  error?: string;
  duration: number;
}

// ---------------------------------------------------------------------------
// Main runner
// ---------------------------------------------------------------------------

async function runBlock(
  database: string,
  chapterId: string,
  block: BlockMeta,
  verbose: boolean
): Promise<SampleResult> {
  const filePath = path.join(CODE_DIR, chapterId, block.filename);
  const raw = fs.readFileSync(filePath, "utf-8");

  // Check for SKIP marker (intentional error demonstrations)
  if (/^#\s*SKIP:/m.test(raw)) {
    return { chapter: chapterId, filename: block.filename, type: block.type, status: "skip", duration: 0 };
  }

  const source = stripComments(raw);
  const start = Date.now();

  if (!source.trim()) {
    return { chapter: chapterId, filename: block.filename, type: block.type, status: "skip", duration: 0 };
  }

  const statements = splitStatements(source);

  for (const stmt of statements) {
    const txType = getTransactionType(stmt);

    if (verbose) {
      console.log(`    [${txType}] ${stmt.split("\n")[0].substring(0, 80)}...`);
    }

    const result = await runQuery(database, stmt, txType);

    if (!result.ok) {
      return {
        chapter: chapterId,
        filename: block.filename,
        type: block.type,
        status: "fail",
        error: result.error,
        duration: Date.now() - start,
      };
    }
  }

  return {
    chapter: chapterId,
    filename: block.filename,
    type: block.type,
    status: "pass",
    duration: Date.now() - start,
  };
}

async function runChapter(
  chapterId: string,
  chapter: ChapterMeta,
  verbose: boolean
): Promise<SampleResult[]> {
  const dbName = chapterId.replace(/[^a-zA-Z0-9_-]/g, "_");

  // Create a fresh database for each chapter
  const existing = await listDatabases();
  if (existing.includes(dbName)) {
    await deleteDatabase(dbName);
  }
  await createDatabase(dbName);

  // Check if there's a chapter-specific setup file
  const setupPath = path.join(CODE_DIR, chapterId, "_setup.tql");
  if (fs.existsSync(setupPath)) {
    const setupSource = stripComments(fs.readFileSync(setupPath, "utf-8"));
    if (setupSource.trim()) {
      const stmts = splitStatements(setupSource);
      for (const stmt of stmts) {
        const txType = getTransactionType(stmt);
        await runQuery(dbName, stmt, txType);
      }
      if (verbose) console.log(`    [setup] loaded _setup.tql`);
    }
  }

  console.log(`\n  ▸ ${chapterId} — "${chapter.title}" (${chapter.blockCount} blocks)`);

  const results: SampleResult[] = [];

  // Run blocks in manuscript order (sequential, since later blocks may depend on earlier ones)
  for (const block of chapter.blocks) {
    const result = await runBlock(dbName, chapterId, block, verbose);
    results.push(result);

    const icon = result.status === "pass" ? "✓" : result.status === "fail" ? "✗" : "○";
    const suffix = result.error ? ` — ${result.error.substring(0, 100)}` : "";
    console.log(`    ${icon} ${block.filename} (${result.duration}ms)${suffix}`);
  }

  return results;
}

async function dryRun(manifest: Manifest, chapterFilter?: string) {
  console.log("\n=== DRY RUN — Parse check only (no TypeDB server required) ===\n");

  let total = 0;
  let parsed = 0;
  let empty = 0;

  const chapters = Object.entries(manifest.chapters).filter(
    ([id]) => !chapterFilter || id.includes(chapterFilter)
  );

  for (const [chapterId, chapter] of chapters) {
    console.log(`  ${chapterId}: ${chapter.title}`);

    for (const block of chapter.blocks) {
      total++;
      const filePath = path.join(CODE_DIR, chapterId, block.filename);
      const raw = fs.readFileSync(filePath, "utf-8");
      const source = stripComments(raw);

      if (!source.trim()) {
        console.log(`    ○ ${block.filename} (empty)`);
        empty++;
        continue;
      }

      const statements = splitStatements(source);
      const types = statements.map((s) => getTransactionType(s));
      console.log(
        `    ✓ ${block.filename} → ${statements.length} stmt(s) [${types.join(", ")}]`
      );
      parsed++;
    }
  }

  console.log(`\n  Total: ${total} | Parsed: ${parsed} | Empty: ${empty}\n`);
}

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");
  const verbose = args.includes("--verbose");
  const chapterIdx = args.indexOf("--chapter");
  const chapterFilter = chapterIdx >= 0 ? args[chapterIdx + 1] : undefined;

  if (!fs.existsSync(MANIFEST_PATH)) {
    console.error("manifest.json not found. Run the extractor first: npx tsx extract-typeql.ts");
    process.exit(1);
  }

  const manifest: Manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf-8"));

  if (isDryRun) {
    await dryRun(manifest, chapterFilter);
    return;
  }

  // Check TypeDB is reachable
  const healthy = await healthCheck();
  if (!healthy) {
    console.error(`\n  Cannot reach TypeDB at ${TYPEDB_HTTP}`);
    console.error(`  Start TypeDB first:\n`);
    console.error(`    cd materials/code`);
    console.error(`    docker compose up -d --wait\n`);
    process.exit(1);
  }

  // Authenticate
  await signIn();

  console.log(`\n=== TypeQL Code Sample Runner ===`);
  console.log(`  Server: ${TYPEDB_HTTP}`);
  console.log(`  Blocks: ${manifest.totalBlocks}`);

  const chapters = Object.entries(manifest.chapters).filter(
    ([id]) => !chapterFilter || id.includes(chapterFilter)
  );

  const allResults: SampleResult[] = [];
  const startTime = Date.now();

  for (const [chapterId, chapter] of chapters) {
    const results = await runChapter(chapterId, chapter, verbose);
    allResults.push(...results);
  }

  // Summary
  const passed = allResults.filter((r) => r.status === "pass").length;
  const failed = allResults.filter((r) => r.status === "fail").length;
  const skipped = allResults.filter((r) => r.status === "skip").length;
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log(`\n${"=".repeat(50)}`);
  console.log(`  Results: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  console.log(`  Time: ${elapsed}s`);
  console.log(`${"=".repeat(50)}\n`);

  // Write results to JSON
  const reportPath = path.join(CODE_DIR, "test-results.json");
  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        runAt: new Date().toISOString(),
        server: TYPEDB_HTTP,
        summary: { passed, failed, skipped, elapsed: `${elapsed}s` },
        results: allResults,
      },
      null,
      2
    )
  );
  console.log(`  Report: ${reportPath}\n`);

  if (failed > 0) {
    console.log("  Failed samples:");
    for (const r of allResults.filter((r) => r.status === "fail")) {
      console.log(`    ✗ ${r.chapter}/${r.filename}`);
      console.log(`      ${r.error?.substring(0, 200)}`);
    }
    console.log();
  }

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

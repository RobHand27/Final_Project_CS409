#!/usr/bin/env node
/*
 * Export your Canvas assignments to a CSV file.
 *
 * You sign in every time in a real browser window (SSO / MFA work normally).
 * Nothing is saved: the login session lives only in memory and is discarded
 * when the script finishes. Your password is never seen or stored by this script.
 *
 *
 * Usage:
 *     node canvas_assignments.js --url https://canvas.illinois.edu
 *     node canvas_assignments.js                  # reuses the saved school URL
 *     node canvas_assignments.js --out my.csv     # custom output file
 *     node canvas_assignments.js --all-courses    # include past/concluded courses
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const { chromium } = require("playwright");

const APP_DIR = path.join(os.homedir(), ".canvas_assignments_js");
const STATE_FILE = path.join(APP_DIR, "session.json");
const CONFIG_FILE = path.join(APP_DIR, "config.json");

const FIELDS = [
  "course", "assignment", "due_local", "due_utc", "points_possible",
  "submission_types", "status", "score", "late", "missing", "url",
];

// ---------- helpers ----------

function parseArgs(argv) {
  const args = { url: null, out: "canvas_assignments.csv", allCourses: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--url") args.url = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--all-courses") args.allCourses = true;
    else if (a === "--help" || a === "-h") {
      console.log("Usage: node canvas_assignments.js [--url URL] [--out FILE] [--all-courses]");
      process.exit(0);
    } else {
      console.error(`Unknown option: ${a}`);
      process.exit(1);
    }
  }
  return args;
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    })
  );
}

async function loadUrl(cliUrl) {
  fs.mkdirSync(APP_DIR, { recursive: true });
  let url = cliUrl;
  if (!url && fs.existsSync(CONFIG_FILE)) {
    url = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")).url;
  }
  if (!url) {
    url = await ask("Your Canvas URL (e.g. https://canvas.illinois.edu): ");
  }
  if (!url) {
    console.error("A Canvas URL is required.");
    process.exit(1);
  }
  if (!url.startsWith("http")) url = "https://" + url;
  url = url.replace(/\/+$/, "");
  fs.writeFileSync(CONFIG_FILE, JSON.stringify({ url }));
  return url;
}

const pad = (n) => String(n).padStart(2, "0");

/** Convert Canvas's UTC timestamp to local time, e.g. '2026-12-04 23:59'. */
function localTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function csvCell(value) {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------- login ----------

async function isLoggedIn(ctx, base) {
  try {
    const r = await ctx.request.get(`${base}/api/v1/users/self`);
    return r.status() === 200;
  } catch {
    return false;
  }
}

/** Always opens a browser for a fresh sign-in. Nothing is saved to disk. */
async function getContext(base) {
  // Clean up any session file left over from an earlier version of this script
  if (fs.existsSync(STATE_FILE)) fs.unlinkSync(STATE_FILE);

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext(); // in-memory only
  const page = await ctx.newPage();
  try {
    await page.goto(base);
  } catch (err) {
    await browser.close();
    console.error(`Could not open ${base}\n${err.message.split("\n")[0]}`);
    console.error("Double-check the URL (for Illinois it is https://canvas.illinois.edu).");
    process.exit(1);
  }

  console.log("Please sign in in the browser window (waiting up to 5 minutes)...");
  let ok = false;
  for (let i = 0; i < 150; i++) {
    await page.waitForTimeout(2000);
    if (await isLoggedIn(ctx, base)) {
      ok = true;
      break;
    }
  }
  if (!ok) {
    await browser.close();
    console.error("Sign-in timed out.");
    process.exit(1);
  }

  await page.close();
  console.log("Signed in.");
  return { browser, ctx };
}

// ---------- API ----------

/** GET with automatic pagination. Returns what it has so far on 401/403/404. */
async function canvasGet(ctx, base, apiPath, params = {}) {
  const query = { per_page: 100, ...params };
  let url = `${base}/api/v1${apiPath}`;
  let first = true;
  const items = [];

  while (url) {
    const r = await ctx.request.get(url, first ? { params: query } : {});
    const status = r.status();
    if ([401, 403, 404].includes(status)) return items;
    if (!r.ok()) throw new Error(`HTTP ${status} for ${url}`);

    const data = await r.json();
    if (Array.isArray(data)) items.push(...data);
    else items.push(data);

    const m = (r.headers()["link"] || "").match(/<([^>]+)>;\s*rel="next"/);
    url = m ? m[1] : null;
    first = false;
  }
  return items;
}

// ---------- main ----------

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const base = await loadUrl(args.url);
  const { browser, ctx } = await getContext(base);

  try {
    const courseParams = args.allCourses ? {} : { enrollment_state: "active" };
    const courses = await canvasGet(ctx, base, "/courses", courseParams);

    const rows = [];
    for (const c of courses) {
      const name = c.name;
      if (!name) continue; // restricted/hidden course entries come back without a name
      console.log(`Fetching: ${name}`);

      const assignments = await canvasGet(ctx, base, `/courses/${c.id}/assignments`, {
        "include[]": "submission",
        order_by: "due_at",
      });

      for (const a of assignments) {
        const sub = a.submission || {};
        rows.push({
          course: name,
          assignment: a.name ?? "",
          due_local: localTime(a.due_at),
          due_utc: a.due_at || "",
          points_possible: a.points_possible ?? "",
          submission_types: (a.submission_types || []).join(", "),
          status: sub.workflow_state ?? "",
          score: sub.score ?? "",
          late: sub.late ?? "",
          missing: sub.missing ?? "",
          url: a.html_url ?? "",
        });
      }
    }

    // Sort by due date (assignments without a due date go last)
    rows.sort((x, y) => {
      if (!x.due_utc && !y.due_utc) return 0;
      if (!x.due_utc) return 1;
      if (!y.due_utc) return -1;
      return x.due_utc < y.due_utc ? -1 : x.due_utc > y.due_utc ? 1 : 0;
    });

    // UTF-8 BOM so Excel opens special characters correctly
    const lines = [FIELDS.join(",")];
    for (const row of rows) lines.push(FIELDS.map((f) => csvCell(row[f])).join(","));
    fs.writeFileSync(args.out, "\uFEFF" + lines.join("\r\n") + "\r\n", "utf8");

    console.log(`\nDone. Wrote ${rows.length} assignments from ${courses.length} courses to ${args.out}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

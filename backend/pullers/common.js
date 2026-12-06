// Shared helpers for all pullers.
const fs = require("fs");
const path = require("path");

const DEBUG_DIR = path.join(process.cwd(), "debug");
let DEBUG = false;
function setDebug(v) { DEBUG = !!v; }

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Opens a visible browser with an in-memory profile. Nothing is saved to disk. */
async function openBrowser() {
  const { chromium } = require("playwright"); // lazy so the parsers can be tested without it
  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext();
  return { browser, ctx };
}

/**
 * True if the browser is signed in to `origin`: the probe page loads on the same
 * origin, is not a login/SSO page, and its <title> doesn't say "sign in" / "log in".
 */
async function sessionActive(ctx, origin, probePath) {
  try {
    const r = await ctx.request.get(origin + probePath);
    if (!r.ok()) return false;
    const u = new URL(r.url());
    if (u.origin !== origin) return false;
    if (/login|sign_?in|saml|shibboleth/i.test(u.pathname)) return false;
    const html = await r.text();
    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "";
    return !/sign.?in|log.?in/i.test(title);
  } catch {
    return false;
  }
}

/** Opens the platform's login page and waits (up to 5 min) for the student to sign in. */
async function ensureLoggedIn(ctx, platform, timeoutMs = 5 * 60 * 1000) {
  if (await platform.isLoggedIn(ctx)) return;

  const page = await ctx.newPage();
  try {
    await page.goto(platform.loginUrl, { waitUntil: "domcontentloaded" });
  } catch (err) {
    await page.close().catch(() => {});
    throw new Error(`Could not open ${platform.loginUrl}: ${err.message.split("\n")[0]}`);
  }

  console.log(`Please sign in to ${platform.name} in the browser window...`);
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 3000));
    if (await platform.isLoggedIn(ctx)) {
      await page.close().catch(() => {});
      console.log(`Signed in to ${platform.name}.`);
      return;
    }
  }
  await page.close().catch(() => {});
  throw new Error(`Timed out waiting for ${platform.name} sign-in.`);
}

/** Loads a page, optionally dumps its HTML (--debug), runs fn(page), closes the page. */
async function withPage(ctx, url, debugName, fn) {
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => {});
    // let script-rendered content (course lists, tables) appear
    await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
    if (DEBUG) {
      fs.mkdirSync(DEBUG_DIR, { recursive: true });
      fs.writeFileSync(path.join(DEBUG_DIR, `${debugName}.html`), await page.content());
    }
    return await fn(page);
  } finally {
    await page.close().catch(() => {});
  }
}

function htmlToText(html, max = 2000) {
  if (!html) return null;
  const text = String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  return text ? text.slice(0, max) : null;
}

// ---------- dates ----------

/** Offset (ms) of time zone `tz` from UTC at instant `ts`. */
function tzOffsetMs(ts, tz) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(ts));
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - ts;
}

/** Wall-clock time in `tz` -> a real UTC Date. */
function zonedToUtc(y, mo, d, h, mi, tz, s = 0) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let ts = guess - tzOffsetMs(guess, tz);
  ts = guess - tzOffsetMs(ts, tz);
  return new Date(ts);
}

/**
 * Builds a Date from parts. If `year` is missing, picks the year (last, this or next)
 * that lands closest to `now`.
 */
function resolveDate({ month, day, year, hour = 23, minute = 59, second = 0 }, tz, now = new Date()) {
  if (year) return zonedToUtc(year, month, day, hour, minute, tz, second);
  const y = now.getUTCFullYear();
  return [y - 1, y, y + 1]
    .map((yy) => zonedToUtc(yy, month, day, hour, minute, tz, second))
    .sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}

// ---------- terms ----------

/** e.g. "Fall 2026" (Jan-May Spring, Jun-Jul Summer, otherwise Fall). */
function currentTermLabel(now = new Date()) {
  const m = now.getMonth() + 1;
  const season = m <= 5 ? "Spring" : m <= 7 ? "Summer" : "Fall";
  return `${season} ${now.getFullYear()}`;
}

/** True if `text` doesn't name a term, or names the wanted one. */
function termOk(text, opts = {}) {
  if (opts.allTerms) return true;
  const found = String(text || "").match(/(spring|summer|fall|winter)\s+(\d{4})/i);
  if (!found) return true;
  const want = (opts.term || currentTermLabel()).toLowerCase();
  return found[0].toLowerCase().replace(/\s+/g, " ") === want;
}

// ---------- filtering / output ----------

/**
 * Flags undated items and drops old ones. Undated items are KEPT by default
 * (lectures, homeworks without a deadline); pass excludeUndated to drop them.
 */
function finalize(records, opts = {}) {
  const daysBack = opts.daysBack ?? 60;
  const cutoff = Date.now() - daysBack * 86400000;
  const includeUndated = opts.includeUndated !== false;
  return records
    .map((r) => ({ ...r, undated: !r.dueAt }))
    .filter((r) => (r.dueAt ? new Date(r.dueAt).getTime() >= cutoff : includeUndated));
}

function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(records) {
  const fields = ["platform", "courseCode", "courseName", "category", "title", "dueAt", "undated", "description", "url", "externalId"];
  const lines = [fields.concat("alsoOn").join(",")];
  for (const r of records) {
    const also = (r.alsoOn || []).map((a) => a.platform).join("+");
    lines.push(fields.map((f) => csvCell(r[f])).concat(csvCell(also)).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

module.exports = {
  MONTHS, setDebug, openBrowser, sessionActive, ensureLoggedIn, withPage,
  htmlToText, zonedToUtc, resolveDate, currentTermLabel, termOk, finalize, toCsv,
};

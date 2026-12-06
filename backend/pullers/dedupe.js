// Removes duplicate assignments that show up on more than one platform
// (e.g. "HW 3" on Canvas AND on Gradescope). Canvas wins, then Gradescope,
// then PrairieLearn. The winner keeps its own title/due date, gains a `sources`
// list (every platform it appears on, with links) and fills in a missing due date
// or description from the duplicate.
//
// Two records are the same assignment when
//   1. they belong to the same course (a code like "CS 441" appears in both), AND
//   2. their titles match once normalized (case, punctuation, "Homework" = "HW",
//      course codes and terms removed, numbers compared exactly so HW 1 != HW 10), AND
//   3. they don't differ by a modifier word (Retake, Makeup, Practice, Extra, ...).
// A close-but-not-certain title match also needs due dates within 48 hours.
// Within one platform only exact title + due date (within 1 hour) counts.
const PRIORITY = { canvas: 0, gradescope: 1, prairielearn: 2 };

const COURSE_RE = /(?<![a-z])([a-z]{2,5})[\s_-]*(\d{3})(?!\d)/gi;
const STOP = new Set(["the", "a", "an", "of", "and", "for", "to", "in", "on"]);
const MODIFIERS = new Set(["retake", "makeup", "redo", "resubmission", "practice", "correction", "extra", "bonus"]);
const RANK = { exact: 3, strong: 2, weak: 1 };

function courseCodes(r) {
  const set = new Set();
  for (const s of [r.courseCode, r.courseName]) {
    for (const m of String(s || "").matchAll(COURSE_RE)) set.add(`${m[1].toLowerCase()} ${m[2]}`);
  }
  return set;
}

function normalize(text, codes) {
  let s = String(text || "").toLowerCase();
  for (const c of codes) s = s.replace(new RegExp(c.replace(" ", "\\s*"), "g"), " ");
  s = s
    .replace(/\b(spring|summer|fall|winter|fa|sp|su|wi)\s?-?\d{2,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/\bhomeworks?\b/g, "hw")
    .replace(/\bmachine problems?\b/g, "mp")
    .replace(/\bprogramming assignments?\b/g, "pa")
    .replace(/\bproblem sets?\b/g, "ps")
    .replace(/\bquizz?es\b/g, "quiz")
    .replace(/\bmake[\s-]?ups?\b/g, "makeup")
    .replace(/\bassignments?\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  const words = new Set();
  const nums = [];
  for (let t of s.split(" ")) {
    if (!t) continue;
    if (/^\d+$/.test(t)) { nums.push(String(Number(t))); continue; }
    if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) t = t.slice(0, -1);
    if (!STOP.has(t)) words.add(t);
  }
  const modifiers = new Set([...words].filter((w) => MODIFIERS.has(w)));
  return { words, nums, modifiers };
}

const setEq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const isSubset = (a, b) => [...a].every((x) => b.has(x));
function jaccard(a, b) {
  const inter = [...a].filter((x) => b.has(x)).length;
  return inter / (a.size + b.size - inter);
}

function compare(x, y) {
  if (!x.words.size || !y.words.size) return null;
  const numsEq = x.nums.join(",") === y.nums.join(",");
  if (numsEq) {
    if (setEq(x.words, y.words)) return "exact";
    if (isSubset(x.words, y.words) || isSubset(y.words, x.words)) return x.nums.length ? "strong" : "weak";
    return jaccard(x.words, y.words) >= 0.6 ? "weak" : null;
  }
  // one side has no number at all (e.g. "Background" vs "HW0: Background")
  if ((!x.nums.length || !y.nums.length) && (isSubset(x.words, y.words) || isSubset(y.words, x.words))) return "weak";
  return null;
}

function prep(r) {
  const codes = courseCodes(r);
  const variants = [r.title, r.label].filter(Boolean).map((t) => normalize(t, codes));
  const modifiers = new Set(variants.flatMap((v) => [...v.modifiers]));
  return { codes, variants, modifiers };
}

function bestMatch(a, b) {
  if (!setEq(a.modifiers, b.modifiers)) return null; // Retake / Makeup / Practice / ... must agree
  let best = null;
  for (const x of a.variants) {
    for (const y of b.variants) {
      const c = compare(x, y);
      if (c && (!best || RANK[c] > RANK[best])) best = c;
    }
  }
  return best;
}

function dueWithin(a, b, ms) {
  if (!a.dueAt && !b.dueAt) return true;
  if (!a.dueAt || !b.dueAt) return false;
  return Math.abs(new Date(a.dueAt) - new Date(b.dueAt)) <= ms;
}

function sameItem(ea, eb) {
  if (![...ea.info.codes].some((c) => eb.info.codes.has(c))) return false;
  const best = bestMatch(ea.info, eb.info);
  if (!best) return false;
  if (ea.rec.platform === eb.rec.platform) return best === "exact" && dueWithin(ea.rec, eb.rec, 3600000);
  if (best === "exact" || best === "strong") return true;
  return !!ea.rec.dueAt && !!eb.rec.dueAt && dueWithin(ea.rec, eb.rec, 48 * 3600000);
}

/**
 * @returns {{ records: object[], merged: number, merges: {kept: object, dropped: object}[] }}
 */
function dedupe(records) {
  const sorted = [...records].sort(
    (a, b) => (PRIORITY[a.platform] ?? 9) - (PRIORITY[b.platform] ?? 9) || String(a.dueAt).localeCompare(String(b.dueAt))
  );
  const kept = [];
  const merges = [];

  for (const r of sorted) {
    const entry = { rec: r, info: prep(r) };
    const hit = kept.find((k) => sameItem(k, entry));
    if (!hit) {
      kept.push({ rec: { ...r, sources: [{ platform: r.platform, url: r.url }], alsoOn: [] }, info: entry.info });
      continue;
    }
    const w = hit.rec;
    w.sources.push({ platform: r.platform, url: r.url });
    w.alsoOn.push({ platform: r.platform, externalId: r.externalId, title: r.title, dueAt: r.dueAt, url: r.url });
    if (!w.dueAt && r.dueAt) { w.dueAt = r.dueAt; w.undated = false; w.dueFrom = r.platform; }
    if (!w.description && r.description) w.description = r.description;
    merges.push({ kept: w, dropped: r });
  }
  return { records: kept.map((k) => k.rec), merged: merges.length, merges };
}

module.exports = { dedupe, _test: { courseCodes, normalize, compare } };

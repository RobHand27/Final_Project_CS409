#!/usr/bin/env node
/*
 * Pull assignments from Canvas, Gradescope and PrairieLearn.
 * You sign in in a real browser window. Nothing is saved: the session lives in
 * memory and is discarded when the script exits.
 *
 *   npm install
 *   npx playwright install chromium
 *   node pull_all.js                                  # all three platforms
 *   node pull_all.js --platforms canvas,gradescope    # just some
 *   node pull_all.js --out assignments.json --csv assignments.csv
 *   node pull_all.js --days-back 30 --exclude-undated
 *   node pull_all.js --term "Fall 2026"   (default: current term)   --all-terms
 *   node pull_all.js --no-dedupe                      # keep cross-platform duplicates
 *   node pull_all.js --canvas-url https://canvas.illinois.edu --tz America/Chicago
 *   node pull_all.js --debug                          # save page HTML to ./debug
 *
 * Other code can: const { pullAll } = require("./pull_all");
 */
const fs = require("fs");
const { openBrowser, ensureLoggedIn, setDebug, toCsv } = require("./common");
const { dedupe } = require("./dedupe");

const PLATFORMS = {
  canvas: require("./canvas"),
  gradescope: require("./gradescope"),
  prairielearn: require("./prairielearn"),
};

/**
 * Pulls from each requested platform, then removes cross-platform duplicates
 * (Canvas wins). One platform failing never stops the others.
 * Returns { assignments, errors, merged }.
 */
async function pullAll(ctx, opts = {}) {
  const wanted = opts.platforms || Object.keys(PLATFORMS);
  let assignments = [];
  const errors = [];

  for (const id of wanted) {
    const p = PLATFORMS[id];
    if (!p) {
      errors.push({ platform: id, error: "Unknown platform" });
      continue;
    }
    try {
      await ensureLoggedIn(ctx, p);
      console.log(`Pulling from ${p.name}...`);
      const records = await p.pull(ctx, opts);
      assignments.push(...records);

      const byCourse = new Map();
      for (const r of records) byCourse.set(r.courseName, (byCourse.get(r.courseName) || 0) + 1);
      console.log(`  ${p.name}: ${records.length} assignments in ${byCourse.size} course(s)`);
      for (const [course, n] of byCourse) console.log(`    - ${course}: ${n}`);
    } catch (err) {
      console.error(`  ${p.name} failed: ${err.message}`);
      errors.push({ platform: id, error: err.message });
    }
  }

  let merged = 0;
  if (opts.dedupe !== false) {
    const res = dedupe(assignments);
    assignments = res.records;
    merged = res.merged;
    if (merged) {
      console.log(`\nRemoved ${merged} duplicate(s) (Canvas version kept where one exists):`);
      for (const m of res.merges) {
        console.log(`  ${m.dropped.platform}: "${m.dropped.title}"  ->  kept ${m.kept.platform}: "${m.kept.title}"`);
      }
    }
  }
  return { assignments, errors, merged };
}

function parseArgs(argv) {
  const args = { out: "assignments.json", csv: null, daysBack: 60, includeUndated: true, platforms: null, tz: "America/Chicago", dedupe: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") args.out = argv[++i];
    else if (a === "--csv") args.csv = argv[++i];
    else if (a === "--days-back") args.daysBack = Number(argv[++i]);
    else if (a === "--exclude-undated") args.includeUndated = false;
    else if (a === "--platforms") args.platforms = argv[++i].split(",").map((s) => s.trim());
    else if (a === "--term") args.term = argv[++i];
    else if (a === "--all-terms") args.allTerms = true;
    else if (a === "--no-dedupe") args.dedupe = false;
    else if (a === "--canvas-url") process.env.CANVAS_URL = argv[++i];
    else if (a === "--tz") args.tz = argv[++i];
    else if (a === "--debug") args.debug = true;
    else {
      console.error(`Unknown option: ${a}`);
      process.exit(1);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  setDebug(args.debug);

  const { browser, ctx } = await openBrowser();
  try {
    const { assignments, errors, merged } = await pullAll(ctx, args);

    // dated first (by due date), undated last
    assignments.sort((a, b) => (a.dueAt ? 0 : 1) - (b.dueAt ? 0 : 1) || String(a.dueAt).localeCompare(String(b.dueAt)));

    fs.writeFileSync(
      args.out,
      JSON.stringify({ pulledAt: new Date().toISOString(), duplicatesMerged: merged, assignments, errors }, null, 2)
    );
    if (args.csv) fs.writeFileSync(args.csv, toCsv(assignments), "utf8");

    console.log(`\nDone. ${assignments.length} assignments written to ${args.out}${args.csv ? " and " + args.csv : ""}.`);
    if (errors.length) console.log(`Platforms with errors: ${errors.map((e) => e.platform).join(", ")}`);
  } finally {
    await browser.close();
  }
}

module.exports = { pullAll, PLATFORMS };

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}

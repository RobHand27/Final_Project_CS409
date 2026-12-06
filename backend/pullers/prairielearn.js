// PrairieLearn has no student API, so this reads the pages a student sees:
//   /pl                                   -> your courses
//   /pl/course_instance/:id/assessments   -> assessment list with availability text
//
// Included: assessments whose title is a link (homeworks, quizzes, exams you can open).
// Skipped:  rows with no title link (practice exams that only offer "New instance")
//           and rows for existing instances ("... instance #3", label "...#3").
//
// Due dates come from the "Available credit" text, e.g.
//   "100% until Wed, Dec 16, 12:00:03am" | "100% until Sat, Dec 5, end of day" |
//   "100% until Tue, Dec 15, 5am"
// There is no year on the page, so the year is inferred (closest to today) and times
// are read in the course's time zone (default America/Chicago). Rows with no deadline
// are kept and flagged undated. Each record keeps `dueSourceText` so you can verify.
const { MONTHS, sessionActive, withPage, finalize, resolveDate, termOk } = require("./common");

const ORIGIN = "https://us.prairielearn.com";

function slug(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** True for rows that are an existing "instance" of an assessment rather than the assessment itself. */
function isInstanceRow({ title, label }) {
  return /instance\s*#?\s*\d+/i.test(title || "") || /#\s*\d+\s*$/.test(label || "");
}

/** Reads the first deadline out of an availability string. Returns { iso, source } or null. */
function parseAvailability(text, tz = "America/Chicago", now = new Date()) {
  const idx = String(text || "").search(/until/i);
  if (idx < 0) return null;

  let seg = text.slice(idx + 5);
  const cut = seg.search(/\d+\s*%/); // stop at the next credit tier, e.g. "80% until ..."
  if (cut > 0) seg = seg.slice(0, cut);
  seg = seg.slice(0, 80);

  // date: first "Mon D" (optionally ", YYYY"); skips weekday names
  let month, day, year;
  for (const m of seg.matchAll(/([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/g)) {
    const mm = MONTHS[m[1].slice(0, 3).toLowerCase()];
    if (mm) {
      month = mm;
      day = Number(m[2]);
      year = m[3] ? Number(m[3]) : undefined;
      break;
    }
  }
  if (!month) return null;

  // time: "end of day" | "5am" / "5:30pm" / "12:00:03am" | 24-hour "23:59"
  let hour, minute = 0, second = 0, m;
  if (/end of day/i.test(seg)) {
    hour = 23; minute = 59; second = 59;
  } else if ((m = seg.match(/(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*([ap])\.?m\b/i))) {
    hour = (Number(m[1]) % 12) + (m[4].toLowerCase() === "p" ? 12 : 0);
    minute = Number(m[2] || 0);
    second = Number(m[3] || 0);
  } else if ((m = seg.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/))) {
    hour = Number(m[1]); minute = Number(m[2]); second = Number(m[3] || 0);
  } else {
    hour = 23; minute = 59; second = 59; // date only: treat as end of that day
  }

  const date = resolveDate({ month, day, year, hour, minute, second }, tz, now);
  return { iso: date.toISOString(), source: text.slice(idx, idx + 5 + seg.length).trim() };
}

async function pull(ctx, opts = {}) {
  const tz = opts.tz || "America/Chicago";

  const links = await withPage(ctx, `${ORIGIN}/pl`, "prairielearn_home", (page) =>
    page.$$eval('a[href*="/pl/course_instance/"]', (els) =>
      els.map((a) => ({ href: a.getAttribute("href"), text: a.textContent.replace(/\s+/g, " ").trim() }))
    )
  );

  const instances = new Map(); // id -> course label
  for (const l of links) {
    const m = (l.href || "").match(/\/pl\/course_instance\/(\d+)/);
    if (!m) continue;
    if (!instances.has(m[1]) || (!instances.get(m[1]) && l.text)) instances.set(m[1], l.text);
  }

  const out = [];
  let rowsFound = 0;

  for (const [id, label] of instances) {
    if (!termOk(label, opts)) continue; // skip course instances from other terms

    const rows = await withPage(ctx, `${ORIGIN}/pl/course_instance/${id}/assessments`, `prairielearn_${id}`, (page) =>
      page.evaluate(() => {
        const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
        const out = [];
        let group = null;
        for (const tr of document.querySelectorAll("table tr")) {
          const cells = Array.from(tr.children);
          if (!cells.length) continue;
          if (!cells.some((c) => c.tagName === "TD")) {
            // heading row ("Homeworks", "Exams", ...) or the column-header row
            const text = clean(tr.textContent);
            if (text && !/available credit/i.test(text)) group = text;
            continue;
          }
          const badge = tr.querySelector(".badge");
          const label = badge ? clean(badge.textContent) : null;
          // the title cell is the cell right after the one holding the label badge
          let titleIdx = badge ? cells.findIndex((c) => c.contains(badge)) + 1 : 0;
          if (titleIdx >= cells.length) titleIdx = Math.min(1, cells.length - 1);
          const titleCell = cells[titleIdx];
          const link = titleCell.querySelector('a[href*="/assessment/"], a[href*="/assessment_instance/"]');
          out.push({
            group,
            label,
            title: clean(titleCell.textContent),
            href: link ? link.getAttribute("href") : null,
            availability: clean(cells.slice(titleIdx + 1).map((c) => c.textContent).join(" ")),
          });
        }
        return out;
      })
    );
    rowsFound += rows.length;

    const courseName = label || `PrairieLearn course ${id}`;
    const courseCode = courseName.includes(":") ? courseName.split(":")[0].trim() : courseName;

    for (const r of rows) {
      if (!r.href) continue;       // not openable: practice exams that only offer "New instance"
      if (isInstanceRow(r)) continue; // existing instances of an assessment
      const due = parseAvailability(r.availability, tz);
      out.push({
        platform: "prairielearn",
        // label+title (not the URL) so the id stays stable when a link changes from
        // /assessment/ to /assessment_instance/ after the student starts it
        externalId: `prairielearn:${id}:${slug(r.label)}:${slug(r.title)}`,
        courseId: id,
        courseCode,
        courseName,
        category: r.group || null,
        label: r.label || null,
        title: r.title,
        dueAt: due ? due.iso : null,
        dueSourceText: due ? due.source : null,
        description: null, // not shown on the assessment list
        url: r.href.startsWith("http") ? r.href : `${ORIGIN}${r.href}`,
      });
    }
  }

  if (instances.size > 0 && rowsFound === 0) {
    console.warn("PrairieLearn: found courses but no assessment rows. Re-run with --debug and check debug/prairielearn_*.html.");
  }
  return finalize(out, opts);
}

module.exports = {
  id: "prairielearn",
  name: "PrairieLearn",
  loginUrl: `${ORIGIN}/pl`,
  isLoggedIn: (ctx) => sessionActive(ctx, ORIGIN, "/pl"),
  pull,
  _test: { parseAvailability, isInstanceRow },
};

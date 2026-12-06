// Gradescope has no student API, so this reads the same pages a student sees:
//   /account              -> course list (grouped by term)
//   /courses/:id          -> assignment table (name + due date)
// It reads names and due dates only. It does not read scores or submissions.
// Works with both the student table and the staff/"Name"-sortable table by finding
// the table that contains assignment links and locating the Name and Due columns
// from the header row.
// NOTE: written against Gradescope's page structure as I know it; run with --debug
// if a selector needs adjusting (see README).
const { MONTHS, sessionActive, withPage, finalize, resolveDate, termOk } = require("./common");

const ORIGIN = "https://www.gradescope.com";

/** "2026-11-10 23:59:00 -0600" (from a <time datetime>) -> ISO string (UTC) */
function parseGsDate(s) {
  if (!s) return null;
  const m = s.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s*([+-]\d{2}):?(\d{2})$/);
  const d = m ? new Date(`${m[1]}T${m[2]}${m[3]}:${m[4]}`) : new Date(s);
  return isNaN(d) ? null : d.toISOString();
}

/** Fallback for cells that show text like "Nov 10 at 11:59PM" (no year). */
function parseGsText(text, tz = "America/Chicago", now = new Date()) {
  const m = (text || "").match(/([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\s+at\s+(\d{1,2}):(\d{2})\s*([AP])\.?M/i);
  if (!m) return null;
  const month = MONTHS[m[1].slice(0, 3).toLowerCase()];
  if (!month) return null;
  const hour = (Number(m[4]) % 12) + (m[6].toUpperCase() === "P" ? 12 : 0);
  return resolveDate({ month, day: Number(m[2]), year: m[3] ? Number(m[3]) : undefined, hour, minute: Number(m[5]) }, tz, now).toISOString();
}

async function pull(ctx, opts = {}) {
  const tz = opts.tz || "America/Chicago";

  const boxes = await withPage(ctx, `${ORIGIN}/account`, "gradescope_account", (page) =>
    page.evaluate(() => {
      const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
      const out = [];
      let term = null;
      // document order, so each course picks up the term heading above it
      for (const el of document.querySelectorAll(".courseList--term, a.courseBox, a[href^='/courses/']")) {
        if (el.matches(".courseList--term")) { term = clean(el.textContent); continue; }
        const href = el.getAttribute("href") || "";
        if (!/^\/courses\/\d+\/?$/.test(href)) continue;
        const code = el.querySelector(".courseBox--shortname");
        const name = el.querySelector(".courseBox--name");
        out.push({
          href, term,
          code: code ? clean(code.textContent) : "",
          name: name ? clean(name.textContent) : code ? "" : clean(el.textContent),
        });
      }
      return out;
    })
  );

  const seen = new Set();
  const out = [];
  let totalRows = 0;

  for (const c of boxes) {
    const m = c.href.match(/^\/courses\/(\d+)/);
    if (!m || seen.has(m[1])) continue;
    if (!termOk(c.term, opts)) continue; // skip courses from other terms
    const cid = m[1];
    seen.add(cid);

    const rows = await withPage(ctx, `${ORIGIN}/courses/${cid}`, `gradescope_course_${cid}`, (page) =>
      page.evaluate(() => {
        const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
        const hasAssignment = (tr) => tr.querySelector("a[href*='/assignments/'], [data-assignment-id]");
        const tables = Array.from(document.querySelectorAll("table"));
        const table =
          tables.find((t) => Array.from(t.querySelectorAll("tbody tr")).some(hasAssignment)) ||
          tables.find((t) => /name/i.test(((t.querySelector("thead") || t).textContent || "")));
        if (!table) return [];

        const headers = Array.from(table.querySelectorAll("thead th")).map((h) => clean(h.textContent));
        const nameIdx = Math.max(0, headers.findIndex((h) => /name/i.test(h)));
        const dueIdx = headers.findIndex((h) => /due/i.test(h));

        const rows = [];
        for (const tr of table.querySelectorAll("tbody tr")) {
          const cells = Array.from(tr.children);
          const nameCell = cells[nameIdx] || cells[0];
          if (!nameCell) continue;
          const idEl = tr.querySelector("[data-assignment-id]");
          const link = nameCell.querySelector("a[href*='/assignments/']") || tr.querySelector("a[href*='/assignments/']");
          const dueCell = dueIdx >= 0 ? cells[dueIdx] : tr;
          const t = dueCell
            ? dueCell.querySelector("time.submissionTimeChart--dueDate") ||
              (dueIdx >= 0 ? dueCell.querySelector("time[datetime]") : null)
            : null;
          rows.push({
            title: clean(nameCell.textContent),
            href: link ? link.getAttribute("href") : null,
            assignmentId: idEl ? idEl.getAttribute("data-assignment-id") : null,
            dueAttr: t ? t.getAttribute("datetime") : null,
            dueText: dueIdx >= 0 && dueCell ? clean(dueCell.textContent) : "",
          });
        }
        return rows;
      })
    );
    totalRows += rows.length;

    for (const r of rows) {
      if (!r.title) continue;
      const aid = (r.href && (r.href.match(/assignments\/(\d+)/) || [])[1]) || r.assignmentId;
      out.push({
        platform: "gradescope",
        externalId: `gradescope:${cid}:${aid || r.title}`,
        courseId: cid,
        courseCode: c.code || null,
        courseName: c.name || c.code || `Course ${cid}`,
        title: r.title,
        dueAt: parseGsDate(r.dueAttr) || parseGsText(r.dueText, tz),
        description: null, // Gradescope doesn't expose descriptions on this page
        url: aid ? `${ORIGIN}/courses/${cid}/assignments/${aid}` : `${ORIGIN}/courses/${cid}`,
      });
    }
  }

  if (seen.size > 0 && totalRows === 0) {
    console.warn("Gradescope: found courses but no assignment rows. Re-run with --debug and check debug/gradescope_course_*.html.");
  }
  return finalize(out, opts);
}

module.exports = {
  id: "gradescope",
  name: "Gradescope",
  loginUrl: `${ORIGIN}/login`,
  isLoggedIn: (ctx) => sessionActive(ctx, ORIGIN, "/account"),
  pull,
  _test: { parseGsDate, parseGsText },
};

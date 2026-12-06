# Duely pullers

Pull assignment names, due dates and descriptions from Canvas, Gradescope and
PrairieLearn after the student signs in. Read-only. No grades or submissions are
requested. No passwords are seen and nothing is saved to disk.

## Run

    npm install
    npx playwright install chromium
    node pull_all.js

A browser window opens for each platform that needs a sign-in (Illinois SSO / Duo
work as normal; signing in to one may sign you in to the others). Output goes to
assignments.json (add --csv assignments.csv for a CSV).

Options:
    --platforms canvas,gradescope,prairielearn   which platforms (default all)
    --out FILE  --csv FILE                       output files
    --days-back N         drop dated items due more than N days ago (default 60)
    --exclude-undated     drop items with no due date (kept by default)
    --term "Fall 2026"    only this term (default: current term)   --all-terms
    --no-dedupe           keep cross-platform duplicates
    --tz America/Chicago  time zone for PrairieLearn / Gradescope text dates
    --canvas-url URL      default https://canvas.illinois.edu
    --debug               save the HTML of every page read into ./debug

## What gets included

- Canvas: every assignment in your active courses.
- Gradescope: every assignment in your current-term courses (works with the student
  table and the staff "Name"-sortable table).
- PrairieLearn: assessments whose title is a link (homeworks, quizzes, exams).
  Skipped: practice exams that only offer "New instance", and existing instances
  ("... instance #3").
- Items with no due date are KEPT and flagged `undated: true` (e.g. Gradescope
  lectures, PrairieLearn homeworks without a deadline). The calendar can show them in
  a "No due date" list.

## Duplicates

The same assignment often exists on two platforms (e.g. "HW 3" on Canvas and
Gradescope). After pulling, duplicates are merged. Canvas wins, then Gradescope, then
PrairieLearn. The kept record keeps its own title and due date, and gains:

    sources   every platform it appears on, with links, winner first
    alsoOn    the dropped duplicates (platform, title, dueAt, url)

Items match when they are in the same course (a code like "CS 441" appears in both),
the titles match after normalizing ("Homework" = "HW", numbers compared exactly so
HW 1 != HW 10), and they don't differ by Retake / Makeup / Practice / Extra / Bonus.
A looser title match also needs due dates within 48 hours.

## Output (hand this to whoever writes the MongoDB code)

assignments.json = { pulledAt, duplicatesMerged, assignments: [...], errors: [...] }

Each assignment:
    platform      "canvas" | "gradescope" | "prairielearn"
    externalId    stable unique id (use as the upsert key together with the user id)
    courseId      platform's course id (string)
    courseCode    e.g. "CS 225" (may be null or an SIS-style code on Canvas)
    courseName    e.g. "Data Structures"
    title         assignment name
    dueAt         ISO 8601 UTC string, or null
    undated       true when dueAt is null
    description   plain text or null (only Canvas provides one)
    url           link to open the assignment on the winning platform
    sources       [{ platform, url }]  all places it appears (winner first)
    alsoOn        [{ platform, externalId, title, dueAt, url }]  merged duplicates
    category      (PrairieLearn) section heading, e.g. "Homeworks"
    label         (PrairieLearn) short label badge, e.g. "HW0"
    dueSourceText (PrairieLearn) the text the date was parsed from

To use from code: const { pullAll } = require("./pull_all");
pullAll(ctx, opts) returns { assignments, errors, merged } and never lets one
platform's failure stop the others.

## Best-effort parts

Gradescope and PrairieLearn have no student API, so these read the pages students
already see. The PrairieLearn date formats and instance filtering were checked
against screenshots of your pages. The Gradescope table reading was not tested against
the real page. If a platform returns too few assignments, run with --debug and look at
./debug/*.html (it contains your own course data, so don't commit it), then adjust the
selectors in gradescope.js / prairielearn.js or send me the relevant snippet.

PrairieLearn dates have no year on the page: the year is inferred (closest to today)
and times are read in the --tz zone. "end of day" is treated as 11:59:59 pm.

## Keep requests modest

Run one pull per button click rather than polling in the background.

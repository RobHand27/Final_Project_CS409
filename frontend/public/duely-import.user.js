// ==UserScript==
// @name         Duely import
// @namespace    https://github.com/RobHand27/Final_Project_CS409
// @version      1.0.0
// @description  Reads your assignment due dates from PrairieLearn or Gradescope while you are signed in, and sends them to Duely.
// @match        https://www.gradescope.com/*
// @match        https://prairielearn.com/*
// @match        https://*.prairielearn.com/*
// @match        https://prairielearn.engr.illinois.edu/*
// @match        https://prairielearn.illinois.edu/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

/*
 * How it works: Duely opens this site in a new tab. You sign in as usual and click the "Send to Duely"
 * button this script adds. It reads the pages you can already see, using your own session, and posts
 * the list of assignments back to the Duely tab with postMessage. Duely tells the script its own address
 * first (a "hello" with no data in it, answered by Duely), and the message is addressed to that exact
 * origin only. You are asked to confirm before anything is sent. No passwords or cookies are read or sent.
 * If the link back to Duely is unavailable, the list is copied to your clipboard so you can paste it
 * into Duely instead.
 *
 * The same file works as a Tampermonkey/Violentmonkey userscript or as a bookmarklet
 * (Duely builds the bookmarklet from this file).
 *
 * Both adapters read the sites' HTML, which can change without notice. If a site changes and nothing is
 * found, only the matching `parse…` function below needs fixing.
 */
(function () {
  'use strict';

  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  /* ---------- small helpers ---------- */

  function clean(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** "2024-01-30 23:59:00 -0600" (Gradescope) or an ISO string → ISO UTC string, or null. */
  function isoFromDatetimeAttr(value) {
    var m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?(?:\s*(Z|[+-]\d{2}:?\d{2}))?$/.exec(clean(value));
    if (!m) return null;
    var zone = m[4] || '';
    if (/^[+-]\d{4}$/.test(zone)) zone = zone.slice(0, 3) + ':' + zone.slice(3);
    var d = new Date(m[1] + 'T' + m[2] + ':' + (m[3] || '00') + zone);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  /**
   * PrairieLearn shows deadlines like "23:59, Tue, Sep 10" or "11:59 PM, Tue, Sep 10" with no year.
   * Picks the year that puts the date closest to `now` (so a January deadline seen in December is next year).
   */
  function parseYearlessDate(str, now) {
    var m = /(\d{1,2}):(\d{2})\s*(am|pm)?[^A-Za-z0-9]+(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})\b/i.exec(str);
    if (!m) return null;
    var month = MONTHS.indexOf(m[4].slice(0, 3).toLowerCase());
    if (month < 0) return null;
    var hour = Number(m[1]);
    if (m[3]) hour = (hour % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0);
    var best = null;
    for (var dy = -1; dy <= 1; dy++) {
      var d = new Date(now.getFullYear() + dy, month, Number(m[5]), hour, Number(m[2]), 0, 0);
      if (!best || Math.abs(d - now) < Math.abs(best - now)) best = d;
    }
    return best.toISOString();
  }

  function absoluteUrl(href, base) {
    try {
      return new URL(href, base).toString();
    } catch (e) {
      return null;
    }
  }

  /* ---------- Gradescope ---------- */

  /** Course boxes on the Gradescope dashboard (the most recent term only). */
  function parseGradescopeDashboard(doc) {
    var groups = doc.querySelectorAll('.courseList--coursesForTerm');
    var scope = groups.length ? groups[0] : doc;
    var courses = [];
    var seen = {};
    scope.querySelectorAll('a.courseBox').forEach(function (a) {
      var m = /\/courses\/(\d+)/.exec(a.getAttribute('href') || '');
      if (!m || seen[m[1]]) return;
      seen[m[1]] = true;
      var code = clean((a.querySelector('.courseBox--shortname') || {}).textContent);
      var title = clean((a.querySelector('.courseBox--name') || {}).textContent);
      courses.push({ key: m[1], code: code || title || 'Course ' + m[1], title: title || code || '' });
    });
    return courses;
  }

  /** The due date among the <time> elements in an assignment row: the one labelled "Due", else the second (after "Released"). */
  function pickGradescopeDue(row) {
    var times = Array.prototype.slice.call(row.querySelectorAll('time[datetime]'));
    var labelled = times.filter(function (t) {
      var label = clean((t.parentElement || t).textContent);
      return /\bdue\b/i.test(label) && !/late|releas/i.test(label);
    });
    var due = labelled[0] || (times.length > 1 ? times[1] : times[0]);
    return due ? isoFromDatetimeAttr(due.getAttribute('datetime')) : null;
  }

  /** Assignments in a Gradescope course page (`/courses/ID`). */
  function parseGradescopeCourse(doc, course, baseUrl) {
    var items = [];
    doc.querySelectorAll('table tbody tr').forEach(function (row) {
      var link = row.querySelector('th a[href*="/assignments/"], a[href*="/assignments/"]');
      var button = row.querySelector('[data-assignment-id]');
      var id = '';
      var url = null;
      if (link) {
        var m = /\/assignments\/(\d+)/.exec(link.getAttribute('href') || '');
        if (m) id = m[1];
        url = absoluteUrl('/courses/' + course.key + '/assignments/' + id, baseUrl);
      } else if (button) {
        id = button.getAttribute('data-assignment-id') || '';
        url = id ? absoluteUrl('/courses/' + course.key + '/assignments/' + id, baseUrl) : null;
      }
      if (!id) return;

      var title = clean(((row.querySelector('th') || link || button) || {}).textContent);
      var dueAt = pickGradescopeDue(row);
      if (!title || !dueAt) return;

      var status = clean((row.querySelector('.submissionStatus--text, .submissionStatus') || {}).textContent);
      var submitted = /^submitted/i.test(status) || /\d\s*\/\s*\d/.test(status);
      items.push({ externalId: id, courseKey: course.key, title: title.replace(/\s*(Submitted|No Submission).*$/i, ''), dueAt: dueAt, url: url, submitted: submitted });
    });
    return items;
  }

  function readGradescope() {
    var base = location.origin;
    var courseMatch = /^\/courses\/(\d+)/.exec(location.pathname);

    function loadCourse(course) {
      return fetch('/courses/' + course.key, { credentials: 'same-origin' })
        .then(function (r) {
          if (!r.ok) throw new Error('Gradescope answered ' + r.status + ' for ' + course.code);
          return r.text();
        })
        .then(function (html) {
          return parseGradescopeCourse(new DOMParser().parseFromString(html, 'text/html'), course, base);
        });
    }

    var courses;
    if (courseMatch) {
      // On a course page: import just this course
      var header = document.querySelector('.courseHeader--title, h1');
      var name = clean(header && header.textContent) || 'Course ' + courseMatch[1];
      courses = [{ key: courseMatch[1], code: name, title: name }];
    } else {
      courses = parseGradescopeDashboard(document);
    }
    if (!courses.length) return Promise.reject(new Error('No Gradescope courses found. Open your Gradescope dashboard (or one course) and try again.'));

    return Promise.all(courses.map(loadCourse)).then(function (lists) {
      return { platform: 'gradescope', courses: courses, items: [].concat.apply([], lists) };
    });
  }

  /* ---------- PrairieLearn ---------- */

  /** Course instances listed on the PrairieLearn home page (`/pl`). */
  function parsePrairieLearnHome(doc) {
    var courses = [];
    var seen = {};
    doc.querySelectorAll('a[href*="/pl/course_instance/"]').forEach(function (a) {
      var m = /\/pl\/course_instance\/(\d+)/.exec(a.getAttribute('href') || '');
      if (!m || seen[m[1]]) return;
      seen[m[1]] = true;
      var name = clean(a.textContent);
      courses.push({ key: m[1], code: name || 'Course ' + m[1], title: name || '' });
    });
    return courses;
  }

  /** Assignments on a PrairieLearn assessments page (`/pl/course_instance/ID/assessments`). */
  function parsePrairieLearnAssessments(doc, course, baseUrl, now) {
    var items = [];
    var seen = {};
    doc.querySelectorAll('table tbody tr').forEach(function (row) {
      var link = row.querySelector('a[href*="/assessment/"]');
      var m = link && /\/assessment\/(\d+)/.exec(link.getAttribute('href') || '');
      if (!m || seen[m[1]]) return;

      // "100% until 11:59 PM, Tue, Sep 10": the first deadline is when full credit ends, i.e. the due date
      var cells = Array.prototype.map.call(row.children, function (c) { return clean(c.textContent); });
      var dueAt = null;
      for (var i = 0; i < cells.length && !dueAt; i++) {
        var until = /until\s+(.*)$/i.exec(cells[i]);
        if (until) dueAt = parseYearlessDate(until[1], now);
      }
      var title = clean(link.textContent);
      if (!title || !dueAt) return;
      seen[m[1]] = true;
      items.push({ externalId: course.key + '-' + m[1], courseKey: course.key, title: title, dueAt: dueAt, url: absoluteUrl(link.getAttribute('href'), baseUrl) });
    });
    return items;
  }

  function readPrairieLearn() {
    var base = location.origin;
    var instance = /\/pl\/course_instance\/(\d+)/.exec(location.pathname);

    function loadCourse(course) {
      return fetch('/pl/course_instance/' + course.key + '/assessments', { credentials: 'same-origin' })
        .then(function (r) {
          if (!r.ok) throw new Error('PrairieLearn answered ' + r.status + ' for ' + course.code);
          return r.text();
        })
        .then(function (html) {
          return parsePrairieLearnAssessments(new DOMParser().parseFromString(html, 'text/html'), course, base, new Date());
        });
    }

    var courses;
    if (instance) {
      var name = clean((document.querySelector('.navbar-brand, h1') || {}).textContent) || 'Course ' + instance[1];
      courses = [{ key: instance[1], code: name, title: name }];
    } else {
      courses = parsePrairieLearnHome(document);
    }
    if (!courses.length) return Promise.reject(new Error('No PrairieLearn courses found. Open a course (or the PrairieLearn home page) and try again.'));

    return Promise.all(courses.map(loadCourse)).then(function (lists) {
      return { platform: 'prairielearn', courses: courses, items: [].concat.apply([], lists) };
    });
  }

  /* ---------- sending ---------- */

  /**
   * Asks the tab that opened this one for its address. Duely answers a "hello" (which carries no data) with
   * a "duely:origin" message, and the browser fills in event.origin. Resolves null if nobody answers.
   */
  function askOpenerOrigin() {
    return new Promise(function (resolve) {
      var opener = window.opener;
      if (!opener || opener.closed) return resolve(null);
      var timer;
      function onMessage(e) {
        if (e.source !== opener || !e.data || e.data.type !== 'duely:origin') return;
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        resolve(e.origin);
      }
      window.addEventListener('message', onMessage);
      timer = setTimeout(function () {
        window.removeEventListener('message', onMessage);
        resolve(null);
      }, 1500);
      try {
        opener.postMessage({ type: 'duely:hello' }, '*');
      } catch (e) {
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        resolve(null);
      }
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    }
    return Promise.resolve(false);
  }

  function send(payload, origin) {
    var message = { type: 'duely:import', version: 1, platform: payload.platform, courses: payload.courses, items: payload.items };
    var count = payload.items.length;
    if (origin && window.opener && !window.opener.closed && window.confirm('Send ' + count + ' assignments to Duely (' + origin + ')?')) {
      try {
        window.opener.postMessage(message, origin);
        return 'Sent ' + count + ' assignments to Duely. You can close this tab.';
      } catch (e) {
        /* fall through to the clipboard */
      }
    }
    // The link back to Duely is gone (some sites block it), or the student declined: copy it so it can be pasted into Duely
    return copyText(JSON.stringify(message)).then(function (ok) {
      if (ok) return 'Copied ' + count + ' assignments. Paste them into the Duely import box.';
      window.prompt('Copy this and paste it into the Duely import box:', JSON.stringify(message));
      return 'Found ' + count + ' assignments.';
    });
  }

  /* ---------- the button ---------- */

  function addButton(read) {
    var button = document.createElement('button');
    button.id = 'duely-import-root';
    button.type = 'button';
    button.textContent = window.opener ? 'Send to Duely' : 'Copy for Duely';
    button.setAttribute('style', 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;padding:10px 16px;' +
      'background:#222;color:#fff;font:600 14px/1.2 system-ui,sans-serif;border:2px solid #fff;border-radius:999px;' +
      'box-shadow:0 2px 10px rgba(0,0,0,.35);cursor:pointer');
    button.addEventListener('click', function () {
      var label = button.textContent;
      button.disabled = true;
      button.textContent = 'Reading…';
      Promise.resolve()
        .then(read)
        .then(function (payload) {
          if (!payload.items.length) throw new Error('No assignments with due dates were found on this page.');
          return askOpenerOrigin().then(function (origin) {
            return send(payload, origin);
          });
        })
        .then(function (msg) { button.textContent = msg; })
        .catch(function (err) {
          button.textContent = label;
          window.alert('Duely import: ' + (err && err.message ? err.message : err));
        })
        .then(function () { button.disabled = false; });
    });
    document.body.appendChild(button);
  }

  function main() {
    if (document.getElementById('duely-import-root')) return;
    var host = location.hostname;
    var read = host === 'www.gradescope.com' || host === 'gradescope.com' ? readGradescope : /prairielearn/.test(host) ? readPrairieLearn : null;
    if (!read) return;
    addButton(read);
  }

  // Tests load this file with a hook instead of running it
  if (typeof globalThis.__DUELY_EXPORT__ === 'function') {
    globalThis.__DUELY_EXPORT__({
      isoFromDatetimeAttr: isoFromDatetimeAttr,
      parseYearlessDate: parseYearlessDate,
      parseGradescopeDashboard: parseGradescopeDashboard,
      parseGradescopeCourse: parseGradescopeCourse,
      parsePrairieLearnHome: parsePrairieLearnHome,
      parsePrairieLearnAssessments: parsePrairieLearnAssessments,
    });
  } else {
    main();
  }
})();

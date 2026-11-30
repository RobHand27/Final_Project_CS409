#!/usr/bin/env python3
"""
Export your Canvas assignments to a CSV file.

You sign in once in a real browser window (SSO / MFA work normally).
The script saves the session locally and reuses it on later runs.
Your password is never seen or stored by this script.

Setup (one time):
    pip install playwright
    playwright install chromium

Usage:
    python canvas_assignments.py --url https://yourschool.instructure.com
    python canvas_assignments.py                 # reuses the saved school URL
    python canvas_assignments.py --out my.csv    # custom output file
    python canvas_assignments.py --relogin       # force a fresh sign-in
    python canvas_assignments.py --all-courses   # include past/concluded courses
"""

import argparse
import csv
import json
import os
import re
import sys
from datetime import datetime

from playwright.sync_api import sync_playwright

APP_DIR = os.path.expanduser("~/.canvas_assignments")
STATE_FILE = os.path.join(APP_DIR, "session.json")
CONFIG_FILE = os.path.join(APP_DIR, "config.json")


# ---------- config ----------

def load_url(cli_url):
    os.makedirs(APP_DIR, exist_ok=True)
    if cli_url:
        url = cli_url
    elif os.path.exists(CONFIG_FILE):
        with open(CONFIG_FILE) as f:
            url = json.load(f).get("url")
    else:
        url = input("Your Canvas URL (e.g. https://yourschool.instructure.com): ").strip()
    if not url:
        sys.exit("A Canvas URL is required.")
    if not url.startswith("http"):
        url = "https://" + url
    url = url.rstrip("/")
    with open(CONFIG_FILE, "w") as f:
        json.dump({"url": url}, f)
    return url


# ---------- login ----------

def is_logged_in(ctx, base):
    try:
        return ctx.request.get(f"{base}/api/v1/users/self").status == 200
    except Exception:
        return False


def get_context(p, base, relogin=False):
    """Reuse a saved session if valid; otherwise open a browser to sign in."""
    if os.path.exists(STATE_FILE) and not relogin:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(storage_state=STATE_FILE)
        if is_logged_in(ctx, base):
            return browser, ctx
        browser.close()
        print("Saved session expired. Please sign in again.")

    browser = p.chromium.launch(headless=False)
    ctx = browser.new_context()
    page = ctx.new_page()
    page.goto(base)
    print("Please sign in in the browser window (waiting up to 5 minutes)...")
    for _ in range(150):
        page.wait_for_timeout(2000)
        if is_logged_in(ctx, base):
            break
    else:
        browser.close()
        sys.exit("Sign-in timed out.")

    ctx.storage_state(path=STATE_FILE)
    os.chmod(STATE_FILE, 0o600)
    page.close()
    print("Signed in. Session saved.")
    return browser, ctx


# ---------- API ----------

def canvas_get(ctx, base, path, params=None):
    """GET with automatic pagination. Returns [] on 401/403/404."""
    params = dict(params or {})
    params.setdefault("per_page", 100)
    url = f"{base}/api/v1{path}"
    items, first = [], True
    while url:
        r = ctx.request.get(url, params=params if first else None)
        if r.status in (401, 403, 404):
            return items
        if not r.ok:
            raise RuntimeError(f"HTTP {r.status} for {url}")
        data = r.json()
        items += data if isinstance(data, list) else [data]
        m = re.search(r'<([^>]+)>;\s*rel="next"', r.headers.get("link", ""))
        url = m.group(1) if m else None
        first = False
    return items


def local_time(iso):
    """Convert Canvas's UTC timestamp to local time, e.g. '2026-12-04 23:59'."""
    if not iso:
        return ""
    dt = datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone()
    return dt.strftime("%Y-%m-%d %H:%M")


# ---------- main ----------

FIELDS = [
    "course", "assignment", "due_local", "due_utc", "points_possible",
    "submission_types", "status", "score", "late", "missing", "url",
]


def main():
    ap = argparse.ArgumentParser(description="Export Canvas assignments to CSV.")
    ap.add_argument("--url", help="Your school's Canvas URL")
    ap.add_argument("--out", default="canvas_assignments.csv", help="Output CSV path")
    ap.add_argument("--relogin", action="store_true", help="Force a fresh sign-in")
    ap.add_argument("--all-courses", action="store_true",
                    help="Include concluded courses, not just active ones")
    args = ap.parse_args()

    base = load_url(args.url)

    with sync_playwright() as p:
        browser, ctx = get_context(p, base, args.relogin)

        course_params = {} if args.all_courses else {"enrollment_state": "active"}
        courses = canvas_get(ctx, base, "/courses", course_params)

        rows = []
        for c in courses:
            name = c.get("name")
            if not name:  # restricted/hidden course entries come back without a name
                continue
            print(f"Fetching: {name}")
            assignments = canvas_get(
                ctx, base, f"/courses/{c['id']}/assignments",
                {"include[]": "submission", "order_by": "due_at"},
            )
            for a in assignments:
                sub = a.get("submission") or {}
                rows.append({
                    "course": name,
                    "assignment": a.get("name", ""),
                    "due_local": local_time(a.get("due_at")),
                    "due_utc": a.get("due_at") or "",
                    "points_possible": a.get("points_possible", ""),
                    "submission_types": ", ".join(a.get("submission_types") or []),
                    "status": sub.get("workflow_state", ""),
                    "score": sub.get("score", ""),
                    "late": sub.get("late", ""),
                    "missing": sub.get("missing", ""),
                    "url": a.get("html_url", ""),
                })

        browser.close()

    # Sort by due date (assignments without a due date go last)
    rows.sort(key=lambda r: (r["due_utc"] == "", r["due_utc"]))

    with open(args.out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)

    print(f"\nDone. Wrote {len(rows)} assignments from {len(courses)} courses to {args.out}")


if __name__ == "__main__":
    main()

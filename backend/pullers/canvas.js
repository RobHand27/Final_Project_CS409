// Canvas: uses Canvas's own JSON API with the student's signed-in browser session.
// Reads course list + assignment names, due dates and descriptions only.
// It never requests submissions or grades.
const { htmlToText, finalize } = require("./common");

const origin = () => (process.env.CANVAS_URL || "https://canvas.illinois.edu").replace(/\/+$/, "");

async function api(ctx, apiPath, params = {}) {
  const query = { per_page: 100, ...params };
  let url = `${origin()}/api/v1${apiPath}`;
  let first = true;
  const items = [];
  while (url) {
    const r = await ctx.request.get(url, first ? { params: query } : {});
    if ([401, 403, 404].includes(r.status())) return items;
    if (!r.ok()) throw new Error(`Canvas returned HTTP ${r.status()} for ${apiPath}`);
    const data = await r.json();
    if (Array.isArray(data)) items.push(...data);
    else items.push(data);
    const m = (r.headers()["link"] || "").match(/<([^>]+)>;\s*rel="next"/);
    url = m ? m[1] : null;
    first = false;
  }
  return items;
}

async function isLoggedIn(ctx) {
  try {
    return (await ctx.request.get(`${origin()}/api/v1/users/self`)).status() === 200;
  } catch {
    return false;
  }
}

async function pull(ctx, opts = {}) {
  const courses = await api(ctx, "/courses", { enrollment_state: "active" });
  const out = [];
  for (const c of courses) {
    if (!c.name) continue; // restricted course entries come back without a name
    const assignments = await api(ctx, `/courses/${c.id}/assignments`, { order_by: "due_at" });
    for (const a of assignments) {
      out.push({
        platform: "canvas",
        externalId: `canvas:${a.id}`,
        courseId: String(c.id),
        courseCode: c.course_code || null,
        courseName: c.name,
        title: a.name || "",
        dueAt: a.due_at || null,
        description: htmlToText(a.description),
        url: a.html_url || null,
      });
    }
  }
  return finalize(out, opts);
}

module.exports = {
  id: "canvas",
  name: "Canvas",
  get loginUrl() { return `${origin()}/login`; },
  isLoggedIn,
  pull,
};

import { createSupabaseContext } from "@supabase/server";
import { cleanText, isEmail, json, readJson, toWebRequest, writeAudit } from "./certificates.js";

const uuid = (v) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const text = (v, max = 3000) => cleanText(v, max);
const link = (v, optional = false) => {
  if (!v && optional) return "";
  let url; try { url = new URL(v); } catch { fail("Enter a valid HTTPS URL."); }
  if (url.protocol !== "https:" || url.username || url.password) fail("Enter a valid HTTPS URL.");
  return url.href;
};
const date = (v) => {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) fail("Enter a valid date.");
  return v;
};
const required = (v, max = 160) => { const s = text(v, max); if (s.length < 2) fail("A name or title of at least two characters is required."); return s; };
const choice = (v, options, fallback) => { if (v == null || v === "") return fallback; if (!options.includes(v)) fail("Invalid selection."); return v; };
const id = (v) => { if (!uuid(v)) fail("Select a valid record."); return v; };
const bool = (v) => v === true;
const contributionCache = new Map();
const specs = {
  members: (b) => { const email = text(b.email, 254).toLowerCase(); if (!isEmail(email)) fail("Enter a valid email."); return { name: required(b.name), email, bio: text(b.bio), skills: text(b.skills, 1000), github_url: link(b.github_url, true), archived: bool(b.archived) }; },
  events: (b) => { const gdg_url = link(b.gdg_url); if (!["gdg.community.dev", "developers.google.com"].includes(new URL(gdg_url).hostname)) fail("Use an official GDG event URL."); return { title: required(b.title, 180), gdg_url, event_date: date(b.event_date), description: text(b.description), highlight_url: link(b.highlight_url, true), archived: bool(b.archived) }; },
  participations: (b) => ({ member_id: id(b.member_id), event_id: id(b.event_id), status: choice(b.status, ["registered","attended","verified"], "attended") }),
  badges: (b) => { const n = Number(b.min_count ?? 1); if (!Number.isInteger(n) || n < 1 || n > 1000) fail("Minimum count must be between 1 and 1000."); return { title: required(b.title, 120), description: text(b.description), rule: choice(b.rule, ["manual","verified_events","approved_projects"], "manual"), min_count: n, archived: bool(b.archived) }; },
  awards: (b) => ({ member_id: id(b.member_id), badge_id: id(b.badge_id) }),
  projects: (b) => ({ member_id: id(b.member_id), title: required(b.title), description: text(b.description), project_url: link(b.project_url), status: choice(b.status, ["pending","approved","featured","rejected"], "pending") }),
  resources: (b) => ({ title: required(b.title), description: text(b.description), kind: choice(b.kind, ["roadmap","tutorial","workshop"], "tutorial"), resource_url: link(b.resource_url), steps: text(b.steps, 12000), published: bool(b.published) }),
  announcements: (b) => ({ title: required(b.title), body: required(b.body, 6000), published: bool(b.published) }),
};
const table = (kind) => { if (!Object.hasOwn(specs, kind)) fail("Unknown collection.", 404); return "community_" + kind; };
const check = (r) => { if (r.error) { const e = r.error; if (e.code === "23505") fail("This record already exists.", 409); if (e.code === "23503") fail("A referenced record is missing or still in use.", 409); throw e; } return r.data; };
const canWrite = (role, kind) => role === "super_admin" || (role === "event_manager" && ["events","participations","members"].includes(kind)) || (role === "certificate_manager" && ["badges","awards"].includes(kind));
async function list(db, kind) {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const page = check(await db.from(table(kind)).select("*").order("created_at", { ascending: false }).order("id").range(start, start + 999));
    rows.push(...page); if (page.length < 1000) return rows;
  }
}
async function eligible(db, memberId, badgeId) {
  const badge = check(await db.from("community_badges").select("*").eq("id", badgeId).maybeSingle());
  if (!badge || badge.archived) fail("Badge is unavailable.");
  if (badge.rule === "manual") return true;
  const query = badge.rule === "verified_events"
    ? db.from("community_participations").select("id", { count: "exact", head: true }).eq("member_id", memberId).eq("status", "verified")
    : db.from("community_projects").select("id", { count: "exact", head: true }).eq("member_id", memberId).in("status", ["approved","featured"]);
  const r = await query; check(r); return r.count >= badge.min_count;
}
export async function communityAdmin(req, ctx, admin, email, parts) {
  const db = ctx.supabaseAdmin;
  const method = req.method || "GET";
  const kind = parts[0];
  if (kind === "event-options" && method === "GET") {
    const events = check(await db.from("community_events").select("id,title,event_date").eq("archived", false).order("event_date", { ascending: false }));
    return json({ events });
  }
  if (kind === "summary" && method === "GET") {
    const counts = {};
    await Promise.all(Object.keys(specs).map(async k => {
      const r = await db.from(table(k)).select("id", { count: "exact", head: true });
      check(r); counts[k] = r.count;
    }));
    const verified = await db.from("community_participations").select("id", { count: "exact", head: true }).eq("status", "verified");
    check(verified); counts.verified = verified.count;
    return json({ counts });
  }
  if (kind === "snapshot" && method === "GET") {
    const entries = await Promise.all(Object.keys(specs).map(async (k) => [k, await list(db, k)]));
    return json({ collections: Object.fromEntries(entries) });
  }
  if (kind === "eligibility" && method === "GET") {
    const url = new URL(req.url, "http://localhost");
    return json({ eligible: await eligible(db, id(url.searchParams.get("member_id")), id(url.searchParams.get("badge_id"))) });
  }
  if (kind === "import" && method === "POST") {
    if (!canWrite(admin.role, "events")) fail("Permission denied.", 403);
    const b = await readJson(await toWebRequest(req));
    if (!["events","participations"].includes(b.kind) || !Array.isArray(b.rows) || !b.rows.length || b.rows.length > 500) fail("Provide 1–500 event or participation rows.");
    let count = 0;
    if (b.kind === "events") {
      const rows = b.rows.map(specs.events);
      check(await db.from("community_events").insert(rows)); count = rows.length;
    } else {
      const eventId = id(b.event_id);
      const rows = b.rows.map((r) => { const email = text(r.email, 254).toLowerCase(); if (!isEmail(email)) fail("Each row needs a valid email."); return { name: required(r.name), email, status: choice(r.status, ["registered","attended","verified"], "attended") }; });
      if (new Set(rows.map(r => r.email)).size !== rows.length) fail("Duplicate email in import.");
      check(await db.from("community_members").upsert(rows.map(({name,email}) => ({name,email})), { onConflict: "email", ignoreDuplicates: true }));
      const members = check(await db.from("community_members").select("id,email").in("email", rows.map(r => r.email)));
      const lookup = new Map(members.map(m => [m.email,m.id]));
      check(await db.from("community_participations").upsert(rows.map(r => ({ member_id: lookup.get(r.email), event_id: eventId, status: r.status })), { onConflict: "member_id,event_id" })); count = rows.length;
    }
    await writeAudit(db, { actorId: ctx.userClaims?.sub, actorEmail: email, action: "community.imported", targetType: b.kind, metadata: { count } });
    return json({ count }, 201);
  }
  const target = table(kind);
  if (!["POST","PATCH","DELETE"].includes(method) || !canWrite(admin.role, kind)) fail("Permission denied.", 403);
  if (method !== "POST") id(parts[1]);
  let record = null;
  if (method === "DELETE") check(await db.from(target).delete().eq("id", parts[1]).select("id").maybeSingle());
  else {
    const body = await readJson(await toWebRequest(req));
    const values = specs[kind](body);
    if (kind === "awards") {
      if (method === "PATCH") fail("Remove and re-award a badge to change it.");
      if (!(await eligible(db, values.member_id, values.badge_id))) fail("This member has not met the badge requirements.");
    }
    const query = method === "POST" ? db.from(target).insert(values) : db.from(target).update(values).eq("id", parts[1]);
    record = check(await query.select("*").single());
  }
  await writeAudit(db, { actorId: ctx.userClaims?.sub, actorEmail: email, action: "community." + method.toLowerCase(), targetType: kind, targetId: record?.id || parts[1] });
  return json({ record, ok: true }, method === "POST" ? 201 : 200);
}

export async function communityStudent(req, parts) {
  const web = await toWebRequest(req);
  const { data: ctx, error } = await createSupabaseContext(web, { auth: "user" });
  if (error || !ctx?.userClaims?.sub) return json({ error: "Sign in required." }, 401);
  const db = ctx.supabaseAdmin;
  const { data: authData, error: authError } = await db.auth.admin.getUserById(ctx.userClaims.sub);
  const user = authData?.user;
  if (authError || !user?.email_confirmed_at || !user.email) return json({ error: "A verified email is required." }, 403);
  const email = user.email.trim().toLowerCase();
  const member = check(await db.from("community_members").select("*").eq("email", email).eq("archived", false).maybeSingle());
  if (req.method === "GET" && parts[0] === "contributions") {
    let github;
    try { github = new URL(member?.github_url); } catch { return json({ available: false, reason: "No GitHub profile linked." }); }
    const login = github.pathname.split("/").filter(Boolean)[0];
    if (github.hostname !== "github.com" || !login || !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login) || github.pathname.split("/").filter(Boolean).length !== 1) {
      return json({ available: false, reason: "Ask an administrator to link a GitHub profile URL." });
    }
    const key = login.toLowerCase();
    const cached = contributionCache.get(key);
    if (cached && cached.expires > Date.now()) return json(cached.data);
    try {
      const response = await fetch("https://api.github.com/repos/GDG-QU/GDG-QU-Website/commits?per_page=100&author=" + encodeURIComponent(login), {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "GDG-QU-Community" }, signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) return json({ available: false, reason: "GitHub contributions are temporarily unavailable." });
      const commits = await response.json();
      const result = { available: true, count: commits.length, has_more: (response.headers.get("link") || "").includes('rel="next"'),
        commits: commits.slice(0, 10).map(c => ({ sha: c.sha, url: c.html_url, message: c.commit?.message?.split("\n")[0] || "", date: c.commit?.author?.date })) };
      if (contributionCache.size >= 500) contributionCache.clear();
      contributionCache.set(key, { data: result, expires: Date.now() + 300000 });
      return json(result);
    } catch { return json({ available: false, reason: "GitHub contributions are temporarily unavailable." }); }
  }
  if (req.method === "GET" && parts[0] === "certificates" && parts[1]) {
    const certId = parts[1].toUpperCase();
    if (!/^GDGQU-[0-9]{4}-[A-F0-9]{16}$/.test(certId)) fail("Invalid certificate ID.");
    const cert = check(await db.from("certificates").select("pdf_storage_path").eq("certificate_id", certId).eq("recipient_email", email)
      .eq("status", "active").eq("generation_status", "ready").maybeSingle());
    if (!cert?.pdf_storage_path) fail("Certificate not found.", 404);
    const signed = check(await db.storage.from("certificate-files").createSignedUrl(cert.pdf_storage_path, 300, { download: certId + ".pdf" }));
    return json({ url: signed.signedUrl });
  }
  if (req.method === "POST" && parts[0] === "profile") {
    if (!member) fail("Ask an administrator to add your community profile first.", 403);
    const b = await readJson(web);
    const profile = { name: required(b.name), bio: text(b.bio), skills: text(b.skills, 1000) };
    check(await db.from("community_members").update(profile).eq("id", member.id));
    return json({ ok: true });
  }
  if (req.method === "POST" && parts[0] === "saved") {
    if (!member) fail("Ask an administrator to add your community profile first.", 403);
    const b = await readJson(web); const resourceId = id(b.resource_id);
    const resource = check(await db.from("community_resources").select("id").eq("id", resourceId).eq("published", true).maybeSingle());
    if (!resource) fail("Resource not found.", 404);
    if (b.saved === false) check(await db.from("community_saved_resources").delete().eq("member_id", member.id).eq("resource_id", resourceId));
    else check(await db.from("community_saved_resources").upsert({ member_id: member.id, resource_id: resourceId }, { onConflict: "member_id,resource_id" }));
    return json({ ok: true });
  }
  if (req.method === "POST" && parts[0] === "projects") {
    if (!member) fail("Your community profile must be linked by an administrator first.", 403);
    const b = await readJson(web);
    const values = specs.projects({ ...b, member_id: member.id, status: "pending" });
    const record = check(await db.from("community_projects").insert(values).select("id,title,status").single());
    return json({ record }, 201);
  }
  if (req.method === "POST" && parts[0] === "progress") {
    if (!member) fail("Your community profile must be linked by an administrator first.", 403);
    const b = await readJson(web); const resourceId = id(b.resource_id); const step = Number(b.step);
    const resource = check(await db.from("community_resources").select("id,kind,steps").eq("id", resourceId).eq("published", true).maybeSingle());
    const steps = resource?.steps?.split("\n").map(s => s.trim()).filter(Boolean) || [];
    if (resource?.kind !== "roadmap" || !Number.isInteger(step) || step < 0 || step >= steps.length) fail("Invalid roadmap step.");
    if (b.completed === false) check(await db.from("community_progress").delete().eq("member_id", member.id).eq("resource_id", resourceId).eq("step", step));
    else check(await db.from("community_progress").upsert({ member_id: member.id, resource_id: resourceId, step }, { onConflict: "member_id,resource_id,step" }));
    return json({ ok: true });
  }
  if (req.method !== "GET") fail("Method not allowed.", 405);
  const [resources, announcements, certs, featured, badges] = await Promise.all([
    db.from("community_resources").select("*").eq("published", true).order("created_at", { ascending: false }),
    db.from("community_announcements").select("*").eq("published", true).order("created_at", { ascending: false }),
    db.from("certificates").select("certificate_id,category,issue_date,status,generation_status,certificate_events(name)").eq("recipient_email", email).eq("status", "active").eq("generation_status", "ready"),
    db.from("community_projects").select("id,title,description,project_url").eq("status", "featured").order("created_at", { ascending: false }).limit(50),
    db.from("community_badges").select("id,title,description,rule,min_count").eq("archived", false).order("title"),
  ]);
  let participations = [], awards = [], projects = [], progress = [], saved = [];
  if (member) {
    const results = await Promise.all([
      db.from("community_participations").select("status,community_events(id,title,gdg_url,event_date,description,highlight_url)").eq("member_id", member.id),
      db.from("community_awards").select("created_at,community_badges(id,title,description)").eq("member_id", member.id),
      db.from("community_projects").select("id,title,description,project_url,status,created_at").eq("member_id", member.id),
      db.from("community_progress").select("resource_id,step").eq("member_id", member.id),
      db.from("community_saved_resources").select("resource_id").eq("member_id", member.id),
    ]);
    [participations, awards, projects, progress, saved] = results.map(check);
  }
  return json({ member: member ? { name: member.name, email, bio: member.bio, skills: member.skills, github_url: member.github_url } : null,
    participations, awards, projects, progress, saved, email, badges: check(badges), resources: check(resources),
    announcements: check(announcements), certificates: check(certs), featured: check(featured) });
}

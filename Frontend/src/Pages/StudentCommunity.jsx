import { Link, Navigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { FiArrowLeft, FiAward, FiBookOpen, FiCalendar, FiCheckCircle, FiDownload, FiExternalLink, FiFolder, FiGitBranch, FiGrid, FiLogOut, FiMessageSquare, FiUser } from "react-icons/fi";
import gdgLogo from "../assets/logos/gdg_long.png";
import { supabase } from "../lib/supabase";
import { portalUrl, readPortalJson } from "../lib/portal-api";
import "./community-portal.css";

const tabs = ["Overview","My Events","My Certificates","My Badges","My Projects","My Learning","Announcements","My Profile"];
const icons = [FiGrid,FiCalendar,FiCheckCircle,FiAward,FiFolder,FiBookOpen,FiMessageSquare,FiUser];
const chapterUrl = "https://gdg.community.dev/gdg-on-campus-quantum-university-roorkee-india/";
async function request(path, token, body) {
  const response = await fetch(portalUrl("community/me" + path), {
    method: body ? "POST" : "GET",
    headers: { Authorization:"Bearer " + token, "Content-Type":"application/json" },
    ...(body ? { body:JSON.stringify(body) } : {})
  });
  const data = await readPortalJson(response);
  if (!response.ok) throw Error(data.error || "Unable to load community data.");
  return data;
}
const External = ({ href, children }) => href ? <a className="community-external" href={href} target="_blank" rel="noreferrer">{children} <FiExternalLink /></a> : null;
const Empty = ({ children }) => <p className="cert-empty">{children}</p>;
const Panel = ({ title, children }) => <section className="cert-panel"><h2>{title}</h2>{children}</section>;

export default function StudentCommunity() {
  const [session,setSession] = useState(null);
  const [ready,setReady] = useState(false);
  const [data,setData] = useState(null);
  const [section,setSection] = useState("Overview");
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [contributions,setContributions] = useState(null);
  const [learningTab,setLearningTab] = useState("Roadmap Progress");
  const [badgeTab,setBadgeTab] = useState("Earned Badges");
  useEffect(() => {
    if (!supabase) { setReady(true); return; }
    supabase.auth.getSession().then(({data}) => { setSession(data.session); setReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event,s) => { setSession(s); setReady(true); });
    return () => subscription.unsubscribe();
  }, []);
  const token = session?.access_token;
  const activeToken = useRef(token);
  activeToken.current = token;
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const result = await request("",token);
      if (activeToken.current === token) { setData(result); setError(""); }
    } catch (e) { if (activeToken.current === token) setError(e.message); }
  }, [token]);
  useEffect(() => { setData(null); setContributions(null); if (token) load(); }, [token,load]);
  const hasMember = Boolean(data?.member);
  const githubUrl = data?.member?.github_url;
  useEffect(() => {
    let alive = true;
    if (token && hasMember && githubUrl) request("/contributions",token).then(r => { if (alive) setContributions(r); }).catch(() => { if (alive) setContributions({available:false,reason:"GitHub contributions are temporarily unavailable."}); });
    return () => { alive = false; };
  }, [token,hasMember,githubUrl]);
  const perform = async (fn, success = "") => {
    setBusy(true); setError(""); setMessage("");
    try { await fn(); if (success) setMessage(success); }
    catch(e) { setError(e.message); } finally { setBusy(false); }
  };
  const submitProject = e => {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
    perform(async () => { await request("/projects",token,{ title:f.get("title"), description:f.get("description"), project_url:f.get("project_url") }); form.reset(); await load(); }, "Project submitted for review.");
  };
  const saveProfile = e => {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    perform(async () => { await request("/profile",token,{ name:f.get("name"), bio:f.get("bio"), skills:f.get("skills") }); await load(); }, "Profile updated.");
  };
  const progress = (resource_id,step,completed) => perform(async () => { await request("/progress",token,{ resource_id,step,completed }); await load(); });
  const saveResource = (resource_id,saved) => perform(async () => { await request("/saved",token,{resource_id,saved}); await load(); }, saved ? "Resource saved." : "Resource removed from saved items.");
  const download = id => perform(async () => {
    const { url } = await request("/certificates/" + encodeURIComponent(id),token);
    if (!url) throw Error("Certificate download is unavailable.");
    const a = document.createElement("a"); a.href = url; a.download = id + ".pdf"; a.click();
  });
  if (!ready) return <main className="community-student"><p>Loading community…</p></main>;
  if (!session) return <Navigate to="/signin" replace />;
  const participated = data?.participations.filter(p => ["attended","verified"].includes(p.status)).length || 0;
  const savedIds = new Set((data?.saved || []).map(r => r.resource_id));
  const awardedIds = new Set((data?.awards || []).map(a => a.community_badges?.id));
  const verified = data?.participations.filter(p => p.status === "verified").length || 0;
  const approved = data?.projects.filter(p => ["approved","featured"].includes(p.status)).length || 0;
  const resources = (data?.resources || []).filter(r => learningTab === "Saved Resources" ? savedIds.has(r.id) : r.kind === "roadmap");
  const card = (label,value,target) => <button className="cert-stat community-stat-button" key={label} onClick={() => setSection(target)}><span>{label}</span><strong>{value}</strong></button>;
  return <main className="community-student">
    <aside className="student-sidebar">
      <Link to="/" className="student-sidebar-brand"><img src={gdgLogo} alt="GDG on Campus Quantum University" /></Link>
      <p className="cert-kicker">Student dashboard</p>
      <nav className="community-student-nav" aria-label="Student dashboard">{tabs.map((t,i) => { const Icon = icons[i]; return <button key={t} className={section === t ? "selected" : ""} aria-current={section === t ? "page" : undefined} onClick={() => { setSection(t); setMessage(""); setError(""); }}><Icon />{t}</button>; })}</nav>
      <div className="student-sidebar-bottom"><span>{data?.member?.name || session.user.email}</span>
        <Link to="/"><FiArrowLeft /> Back to website</Link>
        <button onClick={() => supabase.auth.signOut()}><FiLogOut /> Sign out</button>
      </div>
    </aside>
    <div className="community-student-inner">
    <header className="community-student-header"><div><span className="cert-kicker">GDG QU Community</span><h1>{section === "Overview" && data?.member?.name ? "Welcome, " + data.member.name : section}</h1><p>{section === "Overview" ? "Track your community achievements and learning." : "Your student workspace"}</p></div></header>
    {error && <p className="cert-alert cert-error" role="alert">{error}</p>}{message && <p className="cert-alert" role="status">{message}</p>}
    {!data && !error && <p>Loading your community records…</p>}
    {data && !data.member && <p className="cert-alert">Ask an administrator to add your community profile using your sign-in email. Your certificates appear when issued to this email.</p>}
    {data && section === "Overview" && <>
      <div className="community-stats">
        {card("Events Participated",participated,"My Events")}
        {card("Certificates Earned",data.certificates.length,"My Certificates")}
        {card("Badges Earned",data.awards.length,"My Badges")}
        {card("Projects",data.projects.length,"My Projects")}
      </div>
      <Panel title="Projects & Contributions">
        <p>{approved} approved projects</p>
          {contributions?.available ? <><p>{contributions.count}{contributions.has_more ? "+" : ""} commits in mayo-byte07/GDG-QU</p>
          {contributions.commits.map(c => <article className="community-row" key={c.sha}><div><strong>{c.message}</strong><p>{c.date?.slice(0,10)}</p><External href={c.url}>View commit</External></div></article>)}</>
          : <p className="cert-muted">{contributions?.reason || "Contribution data appears after a GitHub profile is linked."}</p>}
      </Panel>
    </>}
    {data && section === "My Events" && <>
      <Panel title="Participation History">{data.participations.length ? data.participations.map((p,i) => <article className="community-row" key={i}><div><strong>{p.community_events?.title}</strong><p>{p.community_events?.event_date || "Date unavailable"} · {p.status}</p><External href={p.community_events?.gdg_url}>Official GDG page</External><External href={p.community_events?.highlight_url}>Highlights</External></div></article>) : <Empty>No participation records yet.</Empty>}</Panel>
      <Panel title="Discover Events"><p>Find official event pages and registration on GDG Community Dev.</p><External href={chapterUrl}>Visit GDG Community Dev</External></Panel>
    </>}
    {data && section === "My Certificates" && <Panel title="My Certificates">
      {data.certificates.length ? data.certificates.map(c => <article className="community-row" key={c.certificate_id}><div><strong>{c.certificate_events?.name}</strong><p>{c.category} · {c.issue_date}</p><div className="community-actions">
        <button className="cert-secondary" disabled={busy} onClick={() => download(c.certificate_id)}><FiDownload /> Download PDF</button>
        <a href={"/verify/" + encodeURIComponent(c.certificate_id)}>Verify Certificate</a>
      </div></div></article>) : <Empty>No certificates linked to your sign-in email yet.</Empty>}
    </Panel>}
    {data && section === "My Badges" && <>
      <div className="community-tabs">{["Earned Badges","Badge Requirements"].map(t => <button key={t} className={badgeTab === t ? "selected" : ""} onClick={() => setBadgeTab(t)}>{t}</button>)}</div>
      {badgeTab === "Earned Badges" ? <Panel title="Earned Badges">{data.awards.length ? data.awards.map((a,i) => <article className="community-row" key={i}><div><strong><FiAward /> {a.community_badges?.title}</strong><p>{a.community_badges?.description}</p></div></article>) : <Empty>No badges awarded yet.</Empty>}</Panel>
      : <Panel title="Badge Requirements">{data.badges.length ? data.badges.map(b => {
        const count = b.rule === "verified_events" ? verified : b.rule === "approved_projects" ? approved : null;
        return <article className="community-row" key={b.id}><div><strong><FiAward /> {b.title}</strong><p>{b.description}</p><p>{count === null ? "Awarded by an administrator" : count + " / " + b.min_count + (b.rule === "verified_events" ? " verified events" : " approved projects")}</p><p>{awardedIds.has(b.id) ? "Earned" : count !== null && count >= b.min_count ? "Eligible for review" : "Not yet awarded"}</p></div></article>;
      }) : <Empty>No badge requirements published yet.</Empty>}</Panel>}
    </>}
    {data && section === "My Projects" && <>
      <Panel title="Submit Project"><form className="cert-form-grid" onSubmit={submitProject}><label>Project title<input name="title" required minLength={2} /></label><label>Project URL<input name="project_url" type="url" required /></label><label className="wide">Description<textarea name="description" rows={3} /></label><button disabled={busy || !data.member}>Submit for review</button></form></Panel>
      <Panel title="Submission Status">{data.projects.length ? data.projects.map(p => <article className="community-row" key={p.id}><div><strong>{p.title}</strong><p>{p.status}</p><External href={p.project_url}>Open project</External></div></article>) : <Empty>No projects submitted yet.</Empty>}</Panel>
      <Panel title="Featured Projects">{data.featured.length ? data.featured.map(p => <article className="community-row" key={p.id}><div><strong>{p.title}</strong><p>{p.description}</p><External href={p.project_url}>Open project</External></div></article>) : <Empty>No featured projects yet.</Empty>}</Panel>
    </>}
    {data && section === "My Learning" && <>
      <div className="community-tabs">{["Roadmap Progress","Saved Resources"].map(t => <button key={t} className={learningTab === t ? "selected" : ""} onClick={() => setLearningTab(t)}>{t}</button>)}</div>
      <Panel title={learningTab}>{resources.length ? resources.map(r => <article className="community-row" key={r.id}><div><strong>{r.title}</strong><p>{r.kind} · {r.description}</p><External href={r.resource_url}>Open resource</External>
        <button className="cert-secondary" disabled={busy || !data.member} onClick={() => saveResource(r.id,!savedIds.has(r.id))}>{savedIds.has(r.id) ? "Remove from saved" : "Save resource"}</button>
        {r.kind === "roadmap" && <div className="community-steps">{r.steps.split("\n").map(s => s.trim()).filter(Boolean).map((s,i) => <label key={i}><input type="checkbox" disabled={busy || !data.member} checked={data.progress.some(p => p.resource_id === r.id && p.step === i)} onChange={e => progress(r.id,i,e.target.checked)} />{s}</label>)}</div>}
      </div></article>) : <Empty>{learningTab === "Saved Resources" ? "No saved resources yet." : "No published roadmaps yet."}</Empty>}</Panel>
      {learningTab === "Roadmap Progress" && <Panel title="Explore Resources">{data.resources.map(r => <article className="community-row" key={r.id}><div><strong>{r.title}</strong><p>{r.kind} · {r.description}</p><External href={r.resource_url}>Open resource</External>
        <button className="cert-secondary" disabled={busy || !data.member} onClick={() => saveResource(r.id,!savedIds.has(r.id))}>{savedIds.has(r.id) ? "Remove from saved" : "Save resource"}</button></div></article>)}{!data.resources.length && <Empty>No published resources yet.</Empty>}</Panel>}
    </>}
    {data && section === "Announcements" && <Panel title="Announcements">{data.announcements.length ? data.announcements.map(a => <article className="community-row" key={a.id}><div><strong>{a.title}</strong><p>{a.body}</p></div></article>) : <Empty>No announcements yet.</Empty>}</Panel>}
    {data && section === "My Profile" && <Panel title="My Profile">{data.member ? <form className="cert-form-grid" onSubmit={saveProfile}>
      <label>Name<input name="name" defaultValue={data.member.name} required minLength={2} /></label>
      <label>Sign-in email<input value={data.email} readOnly /></label>
      <label className="wide">Bio<textarea name="bio" defaultValue={data.member.bio} rows={3} /></label>
      <label className="wide">Skills<input name="skills" defaultValue={data.member.skills} /></label>
      <label className="wide">Linked GitHub profile<input value={data.member.github_url || "Not linked"} readOnly /></label>
      <p className="cert-muted wide"><FiGitBranch /> Ask an administrator to update your linked GitHub profile.</p>
      <button disabled={busy}>Save profile</button>
    </form> : <Empty>Your community profile has not been added yet.</Empty>}</Panel>}
  </div></main>;
}

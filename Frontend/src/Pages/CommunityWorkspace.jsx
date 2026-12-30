import { useCallback, useEffect, useMemo, useState } from "react";
import { FiActivity, FiAward, FiBarChart2, FiCheck, FiEdit2, FiExternalLink, FiPlus, FiSearch, FiTrash2, FiUpload } from "react-icons/fi";
import { parseCsv } from "../lib/certificate-import";
import "./community-portal.css";

const sections = {
  Members: ["Student directory", "Roles & permissions"],
  "Event Records": ["GDG events", "Participation", "Import CSV"],
  Badges: ["Badge library", "Awards", "Eligibility"],
  Projects: ["Submissions", "Featured"],
  Resources: ["Learning roadmaps", "Tutorials", "Workshop materials"],
  Announcements: ["Announcements"],
  Analytics: ["Community analytics"],
};
const kinds = {
  members: [
    ["name","Student name","text",true], ["email","Email","email",true], ["bio","Bio","textarea"], ["skills","Skills","text"], ["github_url","GitHub URL","url"], ["archived","Archived","checkbox"]
  ],
  events: [
    ["title","Event title","text",true], ["gdg_url","Official GDG event URL","url",true], ["event_date","Event date","date"], ["description","Description","textarea"], ["highlight_url","Highlights URL","url"], ["archived","Archived","checkbox"]
  ],
  participations: [
    ["member_id","Student","members",true], ["event_id","GDG event","events",true], ["status","Participation status",["registered","attended","verified"]]
  ],
  badges: [
    ["title","Badge name","text",true], ["description","Description","textarea"], ["rule","Eligibility rule",["manual","verified_events","approved_projects"]], ["min_count","Required count","number"], ["archived","Archived","checkbox"]
  ],
  awards: [["member_id","Student","members",true], ["badge_id","Badge","badges",true]],
  projects: [
    ["member_id","Student","members",true], ["title","Project title","text",true], ["description","Description","textarea"], ["project_url","Project URL","url",true], ["status","Review status",["pending","approved","featured","rejected"]]
  ],
  resources: [
    ["title","Title","text",true], ["description","Description","textarea"], ["kind","Type",["roadmap","tutorial","workshop"]], ["resource_url","Resource URL","url",true], ["steps","Roadmap steps, one per line","textarea"], ["published","Published","checkbox"]
  ],
  announcements: [["title","Title","text",true], ["body","Announcement","textarea",true], ["published","Published","checkbox"]],
};
const mapping = {
  Members: ["members","permissions"], "Event Records": ["events","participations","import"],
  Badges: ["badges","awards","eligibility"], Projects: ["projects","projects"],
  Resources: ["resources","resources","resources"], Announcements: ["announcements"], Analytics: ["analytics"],
};
const pretty = (v) => String(v || "").replaceAll("_"," ").replace(/^./, c => c.toUpperCase());
const labelOf = (kind, row) => row?.name || row?.title || (kind === "participations" ? row?.status : row?.id) || "";
const initial = (kind, tab) => {
  const row = {};
  for (const [key,,type] of kinds[kind] || []) {
    row[key] = type === "checkbox" ? false : type === "number" ? 1 : Array.isArray(type) ? type[0] : "";
  }
  if (kind === "resources") row.kind = ({ "Learning roadmaps":"roadmap", Tutorials:"tutorial", "Workshop materials":"workshop" })[tab] || "tutorial";
  if (kind === "participations") row.status = "attended";
  return row;
};

export function CommunityStats({ api, token, revision }) {
  const [summary,setSummary] = useState(null);
  useEffect(() => { let alive = true; if (token) api("community/summary",token).then(r => { if (alive) setSummary(r.counts); }).catch(() => {}); return () => { alive = false; }; }, [api,token,revision]);
  if (!summary) return null;
  return <><h2 className="community-heading">Community overview</h2><div className="community-stats">{[["Students",summary.members],["GDG events",summary.events],["Verified participation",summary.verified],["Badges awarded",summary.awards],["Projects",summary.projects]].map(([name,n]) => <article className="cert-stat" key={name}><span>{name}</span><strong>{n ?? 0}</strong></article>)}</div></>;
}

export default function CommunityWorkspace({ section, api, token, role, onChange, onNavigate, revision }) {
  const tabs = sections[section] || [];
  const [tabIndex,setTabIndex] = useState(0);
  const [data,setData] = useState(null);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [editing,setEditing] = useState(null);
  const [form,setForm] = useState({});
  const [search,setSearch] = useState("");
  const [busy,setBusy] = useState(false);
  const [eligible,setEligible] = useState(null);
  const [selection,setSelection] = useState({ member_id:"", badge_id:"" });
  const [importKind,setImportKind] = useState("events");
  const [importEvent,setImportEvent] = useState("");
  const [importRows,setImportRows] = useState([]);
  const [filename,setFilename] = useState("");
  const tab = tabs[tabIndex] || tabs[0];
  const kind = mapping[section]?.[tabIndex] || mapping[section]?.[0];
  const load = useCallback(async () => {
    try { const r = await api("community/snapshot",token); setData(r.collections); setError(""); }
    catch (e) { setError(e.message + " Check that community-portal.sql has been applied."); }
  }, [api,token]);
  useEffect(() => { setTabIndex(0); setEditing(null); setSearch(""); setNotice(""); setEligible(null); }, [section]);
  useEffect(() => { load(); }, [load,revision]);
  const canWrite = (k) => role === "super_admin" || (role === "event_manager" && ["members","events","participations"].includes(k)) || (role === "certificate_manager" && ["badges","awards"].includes(k));
  const resolve = (k,id) => labelOf(k, data?.[k]?.find(r => r.id === id));
  const rows = useMemo(() => {
    let list = data?.[kind] || [];
    if (section === "Projects" && tabIndex === 1) list = list.filter(r => r.status === "featured");
    if (kind === "resources") list = list.filter(r => r.kind === ({ "Learning roadmaps":"roadmap", Tutorials:"tutorial", "Workshop materials":"workshop" })[tab]);
    return list.filter(r => JSON.stringify(r).toLowerCase().includes(search.toLowerCase()));
  }, [data,kind,section,tabIndex,tab,search]);
  const perform = async (fn,msg) => {
    setBusy(true); setError(""); setNotice("");
    try { await fn(); setNotice(msg); setEditing(null); await load(); onChange?.(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const start = (row) => { setEditing(row || {}); setForm(row ? { ...row } : initial(kind,tab)); setError(""); setNotice(""); };
  const save = (e) => { e.preventDefault(); perform(() => api("community/" + kind + (editing?.id ? "/" + editing.id : ""),token,{ method: editing?.id ? "PATCH" : "POST", body: JSON.stringify(form) }),"Record saved."); };
  const remove = (row) => { if (window.confirm("Delete this record? Linked records may prevent deletion.")) perform(() => api("community/" + kind + "/" + row.id,token,{ method:"DELETE" }),"Record deleted."); };
  const field = ([key,label,type,required]) => {
    const value = form[key] ?? "";
    const update = (v) => setForm(f => ({ ...f, [key]:v }));
    if (type === "checkbox") return <label key={key} className="community-check"><input type="checkbox" checked={!!value} onChange={e => update(e.target.checked)} />{label}</label>;
    if (Array.isArray(type) || Object.hasOwn(kinds,type)) {
      const options = Array.isArray(type) ? type.map(v => [v,pretty(v)]) : (data?.[type] || []).filter(r => !r.archived || r.id === value).map(r => [r.id,labelOf(type,r)]);
      return <label key={key}>{label}<select required={required} value={value} onChange={e => update(e.target.value)}><option value="">Select {label.toLowerCase()}</option>{options.map(([v,n]) => <option key={v} value={v}>{n}</option>)}</select></label>;
    }
    return <label key={key} className={type === "textarea" ? "wide" : ""}>{label}{type === "textarea" ? <textarea rows={3} required={required} value={value} onChange={e => update(e.target.value)} /> : <input type={type} min={type === "number" ? 1 : undefined} max={type === "number" ? 1000 : undefined} required={required} value={value} onChange={e => update(type === "number" ? Number(e.target.value) : e.target.value)} />}</label>;
  };
  const readFile = async (file) => {
    setImportRows([]); setFilename(file?.name || ""); setError("");
    if (!file) return;
    try {
      const [headers,...values] = parseCsv((await file.text()).replace(/^\uFEFF/,""));
      if (!headers) throw Error("CSV is empty.");
      const normalized = headers.map(h => h.trim().toLowerCase());
      const needed = importKind === "events" ? ["title","gdg_url"] : ["name","email"];
      if (needed.some(h => !normalized.includes(h))) throw Error("Required columns: " + needed.join(", "));
      const records = values.filter(r => r.some(Boolean)).map(r => Object.fromEntries(normalized.map((h,i) => [h,r[i]?.trim() || ""])));
      if (!records.length || records.length > 500) throw Error("Upload between 1 and 500 rows.");
      setImportRows(records);
    } catch (e) { setError(e.message); }
  };
  const detail = (r) => {
    if (kind === "members") return [r.email,r.skills,r.archived && "Archived"].filter(Boolean).join(" · ");
    if (kind === "events") return [r.event_date,r.archived && "Archived"].filter(Boolean).join(" · ");
    if (kind === "participations") return [resolve("events",r.event_id),pretty(r.status)].join(" · ");
    if (kind === "awards") return resolve("badges",r.badge_id);
    if (kind === "projects") return [resolve("members",r.member_id),pretty(r.status)].join(" · ");
    if (kind === "badges") return pretty(r.rule) + (r.rule === "manual" ? "" : " · " + r.min_count);
    if (kind === "resources") return pretty(r.kind) + " · " + (r.published ? "Published" : "Draft");
    return r.published ? "Published" : "Draft";
  };
  if (!tabs.length) return null;
  return <div className="community-workspace">
    <div className="community-tabs" role="tablist" aria-label={section}>{tabs.map((t,i) => <button role="tab" aria-selected={i === tabIndex} className={i === tabIndex ? "selected" : ""} key={t} onClick={() => { setTabIndex(i); setEditing(null); setSearch(""); setError(""); setNotice(""); setEligible(null); }}>{t}</button>)}</div>
    {error && <div className="cert-alert cert-error" role="alert">{error}</div>}
    {notice && <div className="cert-alert" role="status">{notice}</div>}
    {!data && !error && <p className="cert-muted">Loading community records…</p>}
    {kind === "permissions" && <section className="cert-panel"><h2>Roles & permissions</h2>
      {[["Super admin","Manage all community and certificate settings."],["Event manager","Manage student records, GDG event records and participation."],["Certificate manager","Manage certificates, badges and badge awards."],["Viewer","Read administrative records."]].map(([name,description]) => <article className="community-row" key={name}><div><strong>{name}</strong><p>{description}</p></div></article>)}
      {role === "super_admin" && <button className="cert-secondary" onClick={() => onNavigate("Administrators")}>Manage administrator roles</button>}
    </section>}
    {data && kind === "import" && <section className="cert-panel"><h2>Import GDG records</h2><p className="cert-muted">Use an authorized CSV export. Official registration stays on GDG Community Dev.</p>
      <div className="cert-form-grid"><label>Import type<select value={importKind} onChange={e => { setImportKind(e.target.value); setImportRows([]); setFilename(""); }}><option value="events">Events</option><option value="participations">Participation</option></select></label>
      {importKind === "participations" && <label>GDG event<select value={importEvent} onChange={e => setImportEvent(e.target.value)}><option value="">Select event</option>{data.events.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}</select></label>}
      <label className="wide">CSV file<input key={importKind} type="file" accept=".csv,text/csv" onChange={e => readFile(e.target.files?.[0])} /></label></div>
      <p className="cert-muted">Required columns {importKind === "events" ? "title, gdg_url" : "name, email"}. Optional {importKind === "events" ? "event_date, description, highlight_url" : "status (registered, attended, verified)"}.</p>
      {!!importRows.length && <><p>{filename} · {importRows.length} rows ready</p><button className="cert-secondary" disabled={busy || (importKind === "participations" && !importEvent)} onClick={() => perform(async () => { await api("community/import",token,{ method:"POST", body:JSON.stringify({ kind:importKind, event_id:importEvent, rows:importRows }) }); setImportRows([]); setFilename(""); },"Import completed.")}><FiUpload /> Import records</button></>}
    </section>}
    {data && kind === "eligibility" && <section className="cert-panel"><h2>Check badge eligibility</h2><div className="cert-form-grid">
      {[["member_id","Student","members"],["badge_id","Badge","badges"]].map(([k,l,c]) => <label key={k}>{l}<select value={selection[k]} onChange={e => { setSelection(s => ({ ...s,[k]:e.target.value })); setEligible(null); }}><option value="">Select {l.toLowerCase()}</option>{data[c].filter(r => !r.archived).map(r => <option key={r.id} value={r.id}>{labelOf(c,r)}</option>)}</select></label>)}
      <button disabled={busy || !selection.member_id || !selection.badge_id} onClick={async () => { setError(""); try { const r = await api("community/eligibility?" + new URLSearchParams(selection),token); setEligible(r.eligible); } catch(e) { setError(e.message); } }}>Check eligibility</button></div>
      {eligible !== null && <p role="status">{eligible ? "Eligible for this badge." : "Requirements not yet met."}</p>}</section>}
    {data && kind === "analytics" && <section className="cert-panel"><h2>Community analytics</h2><div className="community-stats">{[
      ["Students",data.members.filter(r => !r.archived).length],["GDG events",data.events.length],["Verified participations",data.participations.filter(r => r.status === "verified").length],["Badges awarded",data.awards.length],["Approved projects",data.projects.filter(r => ["approved","featured"].includes(r.status)).length],["Published resources",data.resources.filter(r => r.published).length]
    ].map(([l,n]) => <article className="cert-stat" key={l}><span>{l}</span><strong>{n}</strong></article>)}</div>
      <h3>Participation by event</h3>{data.events.length ? data.events.map(e => { const n = data.participations.filter(p => p.event_id === e.id && p.status === "verified").length; const max = Math.max(1,...data.events.map(x => data.participations.filter(p => p.event_id === x.id && p.status === "verified").length)); return <div className="community-bar" key={e.id}><span>{e.title}</span><div><i style={{ width:(n/max*100) + "%" }} /></div><strong>{n}</strong></div>; }) : <p className="cert-muted">No event records yet.</p>}
    </section>}
    {data && kinds[kind] && <section className="cert-panel">
      <div className="community-panel-head"><div><h2>{tab}</h2><p className="cert-muted">{rows.length} records</p></div>{canWrite(kind) && !editing && <button className="cert-secondary" onClick={() => start()}><FiPlus /> Add record</button>}</div>
      {editing && <form className="cert-form-grid community-editor" onSubmit={save}><h3 className="wide">{editing.id ? "Edit record" : "New record"}</h3>{kinds[kind].map(field)}<div className="wide community-actions"><button disabled={busy} type="submit"><FiCheck /> Save</button><button className="cert-secondary" type="button" onClick={() => setEditing(null)}>Cancel</button></div></form>}
      <div className="community-search"><FiSearch aria-hidden="true" /><input placeholder="Search records" value={search} onChange={e => setSearch(e.target.value)} /></div>
      {!rows.length ? <div className="cert-empty"><FiActivity /> No matching records yet.</div> : <div className="community-list">{rows.map(r => <article className="community-row" key={r.id}>
        <div><strong>{["participations","awards"].includes(kind) ? resolve("members",r.member_id) : labelOf(kind,r)}</strong><p>{detail(r)}</p>
          {kind === "members" && r.bio && <p>{r.bio}</p>}
          {kind === "projects" && <a href={r.project_url} target="_blank" rel="noreferrer">Open project <FiExternalLink /></a>}
          {kind === "events" && <a href={r.gdg_url} target="_blank" rel="noreferrer">GDG event page <FiExternalLink /></a>}
          {kind === "resources" && <a href={r.resource_url} target="_blank" rel="noreferrer">Open resource <FiExternalLink /></a>}
        </div><div className="community-actions">{canWrite(kind) && <>{kind !== "awards" && <button className="cert-secondary" onClick={() => start(r)}><FiEdit2 /> Edit</button>}<button className="cert-link danger" onClick={() => remove(r)}><FiTrash2 /> Delete</button></>}</div>
      </article>)}</div>}
    </section>}
  </div>;
}

/* ================================================================
   Activity log: when clients and employees open the portal and what they look at.
   Entries are written by each person's own browser (update-020); only the owner can read them.
   The owner's own use and "View as client / employee" previews are never logged.
   ================================================================ */
Object.assign(S, { act: null, actErr: "", actUser: "", actLoading: false });
const ACT_PAGES = { home: "My Project", ledger: "Project Costs", billing: "Billing & Payments", reports: "Reports", progress: "Progress", running: "Running Cost",
  report: "Weekly report", bill: "Progress billing", payreq: "Payment request", proposal: "Proposal" };
const actDevice = () => /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? (/iPad|Tablet/i.test(navigator.userAgent) ? "tablet" : "phone") : "computer";
let ACT_LAST = "", ACT_OFF = false;
function actLog(kind, page, ref, detail) {
  if (ACT_OFF || !sb || !ME || !ROLE || ROLE === "owner" || ROLE === "pending" || (typeof PV !== "undefined" && PV)) return;
  sb.from("activity_log").insert({ user_id: ME.id, kind, page: page || null, ref_id: ref || null, detail: detail || null, device: actDevice() })
    .then(r => { if (r && r.error && /activity_log|relation|does not exist|schema cache/i.test(r.error.message || "")) ACT_OFF = true; }, () => {});
}
function actDescribe(page) {
  if (page === "report") { const r = S.reports.find(x => x.id === S.viewReport); return [S.viewReport, r ? `${projName(r.project_id)} · ${weekRange(r)}` : ""]; }
  if (page === "bill") { const b = S.billings.find(x => x.id === S.viewBilling); return [S.viewBilling, b ? `${b.billing_no || ""} · ${projName(b.project_id)}` : ""]; }
  if (page === "payreq") { const m = S.milestones.find(x => x.id === S.viewReq); return [S.viewReq, m ? `${m.label} · ${projName(m.project_id)}` : ""]; }
  if (page === "proposal") { const p = (S.clientProposals || []).find(x => x.id === S.viewProposal); return [S.viewProposal, p ? p.proposal_no : ""]; }
  return ["", ""];
}
function actTick() {
  if (!ROLE || ROLE === "owner" || !S.loaded || (typeof PV !== "undefined" && PV)) return;
  const vk = "ldm-visit-" + ME.id;
  try { if (!sessionStorage.getItem(vk)) { sessionStorage.setItem(vk, "1"); actLog("visit", "", "", ""); } } catch (_) {}
  const page = current(), [ref, detail] = actDescribe(page), key = page + "|" + (ref || "");
  if (key === ACT_LAST) return; ACT_LAST = key;
  let seen = {}; try { seen = JSON.parse(sessionStorage.getItem("ldm-act-seen") || "{}"); } catch (_) {}
  if (seen[key] && Date.now() - seen[key] < 10 * 60e3) return; // same page again within 10 minutes: once is enough
  seen[key] = Date.now(); try { sessionStorage.setItem("ldm-act-seen", JSON.stringify(seen)); } catch (_) {}
  actLog("view", page, ref, detail);
}
{ const r0 = render; render = function () { r0.apply(this, arguments); try { actTick(); } catch (_) {} }; }

/* ---------- owner: Activity Log page ---------- */
async function actLoad() {
  S.actLoading = true;
  const r = await sb.from("activity_log").select("*").order("at", { ascending: false }).limit(3000);
  S.actLoading = false;
  if (r.error) { S.actErr = /activity_log|relation|does not exist|schema cache/i.test(r.error.message || "") ? "missing" : friendly(r.error); S.act = []; }
  else { S.actErr = ""; S.act = r.data || []; }
  if (current() === "activity") render();
}
function vActivity() {
  if (S.act === null && !S.actLoading) { actLoad(); }
  const head = `<div class="head"><div><h1>Activity Log</h1><p class="sub">When your clients and employees open the portal, and which pages and documents they look at. Your own use and View as Client / Employee previews aren't recorded. Updates every minute.</p></div>
    <div class="row"><button class="btn" data-a="act-reload">Refresh</button></div></div>`;
  if (S.act === null) return head + `<div class="empty">Loading activity…</div>`;
  if (S.actErr === "missing") return head + `<div class="card"><p style="margin:0">Run <b>update-020.sql</b> in Supabase (SQL Editor) to start recording visits. Activity is recorded from then on; earlier visits can't be recovered.</p></div>`;
  if (S.actErr) return head + `<div class="card"><p class="neg" style="margin:0">${esc(S.actErr)}</p></div>`;
  const people = (S.profiles || []).filter(u => u.role === "client" || u.role === "employee");
  const nameOf = id => { const u = (S.profiles || []).find(x => x.id === id); return u ? (u.full_name || (u.email || "").split("@")[0]) : (S.names && S.names[id]) || "Unknown"; };
  const roleOf = id => { const u = (S.profiles || []).find(x => x.id === id); return u ? u.role : ""; };
  const projOf = id => S.members.filter(m => m.user_id === id).map(m => projName(m.project_id)).filter(Boolean).join(", ");
  const since30 = Date.now() - 30 * 864e5, when = t => { const d = new Date(t); return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) + " · " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); };
  const ago = t => { const s = (Date.now() - Date.parse(t)) / 1000; return s < 90 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " hr ago" : Math.round(s / 86400) + " days ago"; };
  const what = e => e.kind === "visit" ? `<b>Opened the portal</b>` : `${ACT_PAGES[e.page] ? (["report", "bill", "payreq", "proposal"].includes(e.page) ? "Opened " + ACT_PAGES[e.page].toLowerCase() : "Viewed " + ACT_PAGES[e.page]) : "Viewed " + esc(e.page || "")}${e.detail ? ` <span class="muted">· ${esc(e.detail)}</span>` : ""}`;
  const summary = people.map(u => { const mine = S.act.filter(e => e.user_id === u.id), last = mine[0];
    return { u, last, visits: mine.filter(e => e.kind === "visit" && Date.parse(e.at) > since30).length, views: mine.filter(e => e.kind === "view" && Date.parse(e.at) > since30).length }; })
    .sort((a, b) => (b.last ? Date.parse(b.last.at) : 0) - (a.last ? Date.parse(a.last.at) : 0));
  const list = S.actUser ? S.act.filter(e => e.user_id === S.actUser) : S.act.slice(0, 200);
  let day = "";
  const timeline = list.map(e => { const d = new Date(e.at).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }), hdr = d !== day ? `<li class="actday">${d}</li>` : ""; day = d;
    return hdr + `<li class="${e.kind === "visit" ? "visit" : ""}"><span class="t">${new Date(e.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span><div>${S.actUser ? "" : `<b>${esc(nameOf(e.user_id))}</b> <span class="small muted">${esc(roleOf(e.user_id))}</span> · `}${what(e)}${e.device && e.kind === "visit" ? ` <span class="small muted">on ${esc(e.device)}</span>` : ""}</div></li>`; }).join("");
  return head + `
  <div class="card pvlist">${summary.map(x => `<div class="pvrow actrow ${S.actUser === x.u.id ? "sel" : ""}" data-a="act-user" data-id="${x.u.id}">
      <div class="pvn"><b>${esc(nameOf(x.u.id))}</b><span class="small muted">${x.u.role === "client" ? "Client" : "Employee"}${projOf(x.u.id) ? " · " + esc(projOf(x.u.id)) : ""}</span></div>
      <div class="pvm"><span class="small">${x.last ? `Last seen <b>${ago(x.last.at)}</b> <span class="muted">(${when(x.last.at)})</span>` : `<span class="muted">No visits recorded yet</span>`}</span><span class="small muted">${x.visits} visit${x.visits === 1 ? "" : "s"} · ${x.views} page view${x.views === 1 ? "" : "s"} in 30 days</span></div>
      <button class="btn sm ${S.actUser === x.u.id ? "primary" : ""}" data-a="act-user" data-id="${x.u.id}">${S.actUser === x.u.id ? "Showing" : "History"}</button></div>`).join("") || `<div class="empty">No client or employee accounts yet.</div>`}</div>
  <div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2>${S.actUser ? esc(nameOf(S.actUser)) + "'s history" : "Latest activity"}</h2>${S.actUser ? `<a href="#" data-a="act-user" data-id="">Show everyone</a>` : ""}</div>
    ${timeline ? `<ul class="actlist">${timeline}</ul>` : `<div class="empty">${S.actUser ? "No visits recorded for this person yet." : "No activity recorded yet. It starts as soon as clients and employees open the portal."}</div>`}</div>`;
}
VIEWS.activity = vActivity;
// always show fresh entries: reload when the page is opened, and every minute while it stays open
let ACT_PAGE_WAS = "";
setInterval(() => { if (IS("owner") && current() === "activity" && !S.actLoading && document.visibilityState === "visible") actLoad(); }, 60000);
window.addEventListener("hashchange", () => { const now = current(); if (now === "activity" && ACT_PAGE_WAS !== "activity" && IS("owner")) { S.act = null; } ACT_PAGE_WAS = now; });
NAV.owner.push(["activity", "Activity Log"]);
document.addEventListener("click", e => { const el = e.target.closest && e.target.closest("[data-a=act-user],[data-a=act-reload]"); if (!el) return; e.preventDefault();
  if (el.dataset.a === "act-reload") { S.act = null; render(); return; }
  S.actUser = S.actUser === el.dataset.id ? "" : el.dataset.id; render(); window.scrollTo(0, 0); });
if (ROLE && S.loaded) { buildNav(); render(); }

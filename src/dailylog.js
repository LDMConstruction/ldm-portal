/* ================================================================
   Daily accomplishment logs (update-021).
   Employees log what they accomplished each working day; the owner sees who logged and what.
   Weekly reports can be filled from the week's daily logs.
   ================================================================ */
Object.assign(S, { daily: null, dailyErr: "", dailyDate: "", dailyEmp: "", dailyLoading: false });
let DDRAFT = null;
const DL_WORKDAY = d => new Date(d + "T00:00:00").getDay() !== 0;          // Monday to Saturday are working days
const dlToday = () => ymd(new Date());
const dlDays = (n, end) => { const out = [], d = new Date((end || dlToday()) + "T00:00:00"); for (let i = 0; i < n; i++) { out.push(ymd(d)); d.setDate(d.getDate() - 1); } return out; };
const dlOf = (uid, date) => (S.daily || []).find(x => x.user_id === uid && x.log_date === date);
const dlEmployees = () => (S.profiles || []).filter(u => u.role === "employee");
const dlName = uid => { const u = (S.profiles || []).find(x => x.id === uid); return u ? (u.full_name || (u.email || "").split("@")[0]) : (S.names && S.names[uid]) || "Employee"; };
const dlDayName = d => new Date(d + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
// days before someone's first log don't count as missed (the log didn't exist for them yet)
// counting starts from the first log anyone made (when daily logs began), so someone who never logs still shows missed days
const dlStart = uid => (S.daily || []).reduce((a, l) => l.log_date < a ? l.log_date : a, dlToday());
const dlDue = (uid, d) => DL_WORKDAY(d) && d >= dlStart(uid);
const dlMissing = () => IS("employee") && S.daily && !S.dailyErr && DL_WORKDAY(dlToday()) && !dlOf(ME.id, dlToday());

async function dlLoad() {
  if (S.dailyLoading || !sb) return; S.dailyLoading = true;
  const since = dlDays(60).pop();
  const r = await sb.from("daily_logs").select("*").gte("log_date", since).order("log_date", { ascending: false });
  S.dailyLoading = false;
  if (r.error) { S.dailyErr = /daily_logs|relation|does not exist|schema cache/i.test(r.error.message || "") ? "missing" : friendly(r.error); S.daily = []; }
  else { S.dailyErr = ""; S.daily = r.data || []; }
  render();
}

/* ---------- employee: today's log ---------- */
function dlDraftFor(date) {
  const ex = dlOf(ME.id, date), projs = S.projects.filter(p => !["Proposal", "Completed", "Terminated"].includes(p.status));
  DDRAFT = ex ? JSON.parse(JSON.stringify(ex)) : { log_date: date, items: [{ project_id: (projs[0] || {}).id || "", task: "", status: "done", hours: "" }], notes: "" };
  if (!DDRAFT.items.length) DDRAFT.items.push({ project_id: (projs[0] || {}).id || "", task: "", status: "done", hours: "" });
}
function vDaily() {
  if (S.daily === null) { dlLoad(); return `<div class="empty">Loading…</div>`; }
  if (S.dailyErr === "missing") return `<div class="head"><div><h1>Daily Log</h1></div></div><div class="card"><p style="margin:0">Daily logs aren't switched on yet. ${IS("owner") ? "Run <b>update-021.sql</b> in Supabase (SQL Editor)." : "Please ask LDM to finish the setup."}</p></div>`;
  if (IS("owner")) return vDailyOwner();
  const date = S.dailyDate || dlToday();
  if (!DDRAFT || DDRAFT.log_date !== date) dlDraftFor(date);
  const projs = S.projects.filter(p => p.status !== "Proposal"), ex = dlOf(ME.id, date), isToday = date === dlToday();
  const strip = dlDays(14).reverse().map(d => { const l = dlOf(ME.id, d), work = dlDue(ME.id, d), cls = l ? "ok" : !work ? "off" : d === dlToday() ? "due" : "miss";
    return `<button type="button" class="dlday ${cls} ${d === date ? "sel" : ""}" data-a="dl-date" data-d="${d}" title="${dlDayName(d)}${l ? ": " + l.items.length + " task" + (l.items.length === 1 ? "" : "s") : work ? ": not logged" : ": Sunday"}"><span>${new Date(d + "T00:00:00").toLocaleDateString("en-US", { weekday: "narrow" })}</span><b>${+d.slice(8)}</b><i>${l ? "✓" : work ? (cls === "due" ? "•" : "✕") : ""}</i></button>`; }).join("");
  const missed = dlDays(14).filter(d => d !== dlToday() && dlDue(ME.id, d) && !dlOf(ME.id, d)).length;
  return `<div class="head"><div><h1>Daily Log</h1><p class="sub">Log what you accomplished each working day, Monday to Saturday. It takes a minute and goes into the weekly report.</p></div></div>
  <div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2>Last 14 days</h2><span class="small ${missed ? "neg" : "muted"}">${missed ? `${missed} working day${missed > 1 ? "s" : ""} not logged` : "All caught up"}</span></div><div class="dlstrip">${strip}</div></div>
  <div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2>${isToday ? "Today" : dlDayName(date)} <span class="small muted" style="font-weight:400">${new Date(date + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span></h2>
      ${ex ? `<span class="chip Ongoing">Logged${ex.updated_at ? " · " + new Date(ex.updated_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : ""}</span>` : `<span class="chip ${isToday ? "Proposal" : "Unconfirmed"}">${isToday ? "Not logged yet" : "Not logged"}</span>`}</div>
    <div class="dlitems">${DDRAFT.items.map((it, i) => `<div class="dlit">
      <select data-dl="${i}" data-k="project_id" aria-label="Project">${projs.map(p => `<option value="${p.id}" ${p.id === it.project_id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}<option value="" ${!it.project_id ? "selected" : ""}>Office / other</option></select>
      <textarea data-dl="${i}" data-k="task" rows="2" placeholder="What did you accomplish? e.g. Supervised rebar works on 2F slab, checked delivery of 120 bags cement" aria-label="Task">${esc(it.task)}</textarea>
      <select data-dl="${i}" data-k="status" aria-label="Status"><option value="done" ${it.status === "done" ? "selected" : ""}>Done</option><option value="ongoing" ${it.status === "ongoing" ? "selected" : ""}>Ongoing</option></select>
      <input data-dl="${i}" data-k="hours" type="number" min="0" max="24" step="0.5" placeholder="Hrs" value="${esc(it.hours)}" aria-label="Hours">
      <button type="button" class="btn sm" data-a="dl-rm" data-i="${i}" aria-label="Remove task" ${DDRAFT.items.length < 2 ? "disabled" : ""}>✕</button></div>`).join("")}</div>
    <button type="button" class="btn sm" data-a="dl-add">+ Add task</button>
    <label class="f wide" for="dl-notes" style="margin-top:12px">Remarks, issues or needs (optional)<textarea id="dl-notes" rows="2" placeholder="e.g. Need 20 more sheets of plywood by Wednesday">${esc(DDRAFT.notes)}</textarea></label>
    <div class="row" style="margin-top:12px;gap:8px"><button class="btn primary" data-a="dl-save">${ex ? "Save changes" : "Submit today's log"}</button>${ex ? `<button class="btn danger" data-a="dl-del">Delete</button>` : ""}</div></div>`;
}
function dlRead() {
  document.querySelectorAll("[data-dl]").forEach(e => { const it = DDRAFT.items[+e.dataset.dl]; if (it) it[e.dataset.k] = e.value; });
  const n = document.getElementById("dl-notes"); if (n) DDRAFT.notes = n.value;
}

/* ---------- owner: who logged, and what ---------- */
function vDailyOwner() {
  const emps = dlEmployees(), days = dlDays(14), pf = S.dailyProj || "";
  const forProj = l => !pf || (l.items || []).some(it => it.project_id === pf);
  const todayLogged = emps.filter(u => dlOf(u.id, dlToday())).length;
  const head = `<div class="head"><div><h1>Daily Logs</h1><p class="sub">What each employee accomplished each working day. Missing working days (Monday to Saturday) are marked in red.</p></div>
    <div class="row"><select id="dl-proj" data-local="dailyProj" aria-label="Project"><option value="">All projects</option>${S.projects.filter(p => p.status !== "Proposal").map(p => `<option value="${p.id}" ${pf === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select><button class="btn" data-a="dl-reload">Refresh</button></div></div>`;
  if (!emps.length) return head + `<div class="empty">No employee accounts yet.</div>`;
  const grid = `<div class="card scroll"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2>Last 14 days</h2><span class="small ${DL_WORKDAY(dlToday()) && todayLogged < emps.length ? "neg" : "muted"}">Today: ${todayLogged} of ${emps.length} logged</span></div>
    <table class="dlgrid"><thead><tr><th>Employee</th>${days.slice().reverse().map(d => `<th class="${DL_WORKDAY(d) ? "" : "off"}">${new Date(d + "T00:00:00").toLocaleDateString("en-US", { weekday: "narrow" })}<br>${+d.slice(8)}</th>`).join("")}<th class="num">Missed</th></tr></thead><tbody>
    ${emps.map(u => { const miss = days.filter(d => d !== dlToday() && dlDue(u.id, d) && !dlOf(u.id, d)).length;
      return `<tr class="${S.dailyEmp === u.id ? "sel" : ""}"><td><a href="#" data-a="dl-emp" data-id="${u.id}"><b>${esc(dlName(u.id))}</b></a></td>${days.slice().reverse().map(d => { const l = dlOf(u.id, d), work = dlDue(u.id, d);
        return `<td class="c ${l ? (forProj(l) ? "ok" : "oth") : work ? (d === dlToday() ? "due" : "miss") : "off"}">${l ? `<a href="#" data-a="dl-emp" data-id="${u.id}" data-d="${d}" title="${esc((l.items || []).length + " task(s)")}">${(l.items || []).length}</a>` : work ? (d === dlToday() ? "·" : "✕") : ""}</td>`; }).join("")}<td class="num ${miss ? "neg" : ""}">${miss}</td></tr>`; }).join("")}
    </tbody></table><p class="small muted" style="margin:8px 0 0">Numbers are tasks logged that day; click one to read it. ✕ = working day not logged · = today, not logged yet. Days before an employee's first log aren't counted.</p></div>`;
  const logs = (S.daily || []).filter(l => (!S.dailyEmp || l.user_id === S.dailyEmp) && forProj(l) && (!S.dailyFocus || l.log_date === S.dailyFocus)).slice(0, 60);
  const list = `<div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2>${S.dailyEmp ? esc(dlName(S.dailyEmp)) + "'s logs" : "Latest logs"}${S.dailyFocus ? " · " + dlDayName(S.dailyFocus) : ""}</h2>${S.dailyEmp || S.dailyFocus ? `<a href="#" data-a="dl-emp" data-id="">Show everyone</a>` : ""}</div>
    ${logs.length ? logs.map(l => `<div class="dllog"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:6px"><b>${dlDayName(l.log_date)}${S.dailyEmp ? "" : " · " + esc(dlName(l.user_id))}</b><span class="small muted">${(l.items || []).reduce((a, it) => a + (+it.hours || 0), 0) ? (l.items || []).reduce((a, it) => a + (+it.hours || 0), 0) + " hrs · " : ""}logged ${new Date(l.updated_at || l.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span></div>
      <ul>${(l.items || []).filter(it => !pf || it.project_id === pf).map(it => `<li><span class="chip ${it.status === "done" ? "Ongoing" : "Proposal"}">${it.status === "done" ? "Done" : "Ongoing"}</span> <span class="small muted">${esc(it.project_id ? projName(it.project_id) : "Office / other")}${+it.hours ? " · " + it.hours + " hrs" : ""}</span><div>${esc(it.task).replace(/\n/g, "<br>")}</div></li>`).join("")}</ul>
      ${l.notes ? `<p class="small" style="margin:4px 0 0"><b>Remarks:</b> ${esc(l.notes)}</p>` : ""}</div>`).join("") : `<div class="empty">No logs ${S.dailyEmp ? "from this employee " : ""}in the last 60 days${pf ? " for this project" : ""}.</div>`}</div>`;
  return head + grid + list;
}

/* ---------- weekly report: fill from daily logs ---------- */
function dlWeekText(pid, ws, we) {
  const logs = (S.daily || []).filter(l => l.log_date >= ws && l.log_date <= we).sort((a, b) => a.log_date.localeCompare(b.log_date));
  const lines = []; logs.forEach(l => (l.items || []).filter(it => it.project_id === pid && (it.task || "").trim()).forEach(it =>
    lines.push(`${new Date(l.log_date + "T00:00:00").toLocaleDateString("en-US", { weekday: "short" })}: ${it.task.trim().replace(/\s*\n\s*/g, "; ")}${it.status === "ongoing" ? " (ongoing)" : ""}`)));
  return lines.join("\n");
}

/* ---------- wiring ---------- */
VIEWS.daily = vDaily;
NAV.employee.unshift(["daily", "Daily Log"]);
{ const i = NAV.owner.findIndex(e => e[0] === "reports"); NAV.owner.splice(i + 1, 0, ["daily", "Daily Logs"]); }
{ const r0 = render; render = function () {
  if ((IS("employee") || IS("owner")) && S.loaded && S.daily === null && !S.dailyLoading && !(typeof PV !== "undefined" && PV)) dlLoad();
  r0.apply(this, arguments);
  const a = document.querySelector('#nav a[data-v="daily"]');
  if (a) { let n = a.querySelector(".n"); if (!n) { n = document.createElement("span"); n.className = "n"; a.appendChild(document.createTextNode(" ")); a.appendChild(n); }
    n.textContent = IS("employee") ? (dlMissing() ? "!" : "") : IS("owner") && S.daily && !S.dailyErr && DL_WORKDAY(dlToday()) ? (dlEmployees().filter(u => !dlOf(u.id, dlToday())).length || "") : ""; }
  // reminder on the employee's pages
  const v = document.getElementById("view");
  if (v && dlMissing() && current() !== "daily" && !v.querySelector(".dlremind"))
    v.insertAdjacentHTML("afterbegin", `<div class="card dlremind"><div><b>You haven't logged today's accomplishments yet.</b><span class="small muted">It takes a minute. Log what you did today before you go.</span></div><a href="#daily" class="btn primary sm">Log today</a></div>`);
}; }
document.addEventListener("click", async e => {
  const el = e.target.closest && e.target.closest("[data-a^=dl-]"); if (!el) return;
  const a = el.dataset.a; e.preventDefault();
  if (a === "dl-reload") { S.daily = null; render(); return; }
  if (a === "dl-emp") { S.dailyEmp = el.dataset.d ? el.dataset.id : (S.dailyEmp === el.dataset.id ? "" : el.dataset.id); S.dailyFocus = el.dataset.d || ""; render(); return; }
  if (a === "dl-fill") { // weekly report form
    const pid = document.getElementById("r-proj").value, ws = document.getElementById("r-ws").value, we = document.getElementById("r-we").value, t = dlWeekText(pid, ws, we), box = document.getElementById("r-act");
    if (!t) { toast("No daily log tasks for this project in that week."); return; }
    box.value = box.value.trim() ? box.value.trim() + "\n" + t : t; toast("Added " + t.split("\n").length + " task(s) from the daily logs. Edit them as needed."); return; }
  dlRead();
  if (a === "dl-date") { S.dailyDate = el.dataset.d; DDRAFT = null; render(); return; }
  if (a === "dl-add") { DDRAFT.items.push({ project_id: (DDRAFT.items[DDRAFT.items.length - 1] || {}).project_id || "", task: "", status: "done", hours: "" }); render();
    const t = document.querySelectorAll('[data-k="task"]'); if (t.length) t[t.length - 1].focus(); return; }
  if (a === "dl-rm") { DDRAFT.items.splice(+el.dataset.i, 1); render(); return; }
  if (a === "dl-save" || a === "dl-del") {
    if (typeof PV !== "undefined" && PV) { toast("This view is read only."); return; }
    try {
      el.disabled = true;
      if (a === "dl-del") { if (!el.dataset.armed) { el.dataset.armed = 1; el.disabled = false; el.textContent = "Click again to delete"; return; }
        const ex = dlOf(ME.id, DDRAFT.log_date); if (ex) await q(sb.from("daily_logs").delete().eq("id", ex.id)); toast("Log deleted"); }
      else {
        const items = DDRAFT.items.map(it => ({ project_id: it.project_id || null, task: (it.task || "").trim(), status: it.status === "ongoing" ? "ongoing" : "done", hours: +it.hours || null })).filter(it => it.task);
        if (!items.length) { toast("Write at least one task you accomplished."); el.disabled = false; return; }
        await q(sb.from("daily_logs").upsert({ user_id: ME.id, log_date: DDRAFT.log_date, items, notes: (DDRAFT.notes || "").trim(), updated_at: new Date().toISOString() }, { onConflict: "user_id,log_date" }));
        toast(DDRAFT.log_date === dlToday() ? "Today's log submitted. Thank you!" : "Log saved for " + dlDayName(DDRAFT.log_date)); }
      DDRAFT = null; S.daily = null; await dlLoad();
    } catch (err) { toast(friendly(err)); el.disabled = false; }
  }
});
document.addEventListener("change", e => { if (e.target.id === "dl-proj") { S.dailyProj = e.target.value; render(); } });
/* "Fill from daily logs" button on the weekly report form */
{ const f0 = reportForm; reportForm = function () { f0.apply(this, arguments);
  const lbl = document.querySelector('label[for="r-act"]');
  if (lbl && S.daily && S.daily.length && !document.querySelector("[data-a=dl-fill]")) lbl.insertAdjacentHTML("afterend", `<div class="wide" style="margin-top:-4px"><button type="button" class="btn sm" data-a="dl-fill">Fill from daily logs</button> <span class="small muted">adds the week's logged tasks for this project</span></div>`); }; }
if (ROLE && S.loaded) { buildNav(); render(); }

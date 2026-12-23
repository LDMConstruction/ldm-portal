/* ================================================================
   Owner: "View as client" and "View as employee". Shows a portal exactly as that
   person sees it, built from the owner's data with the same filters the database
   applies to their account (clients: approved reports, sent billings, requested
   payments; employees: assigned projects, their own costs and petty cash).
   Read only: anything that would change data is blocked while previewing.
   ================================================================ */
let PV = null;
const PV_KEYS = ["projects", "summary", "collections", "reports", "billings", "costs", "milestones", "clientProposals", "ledger", "ledgerErr", "viewReport", "viewBilling",
  "petty", "members", "runPid", "costLog", "costLogErr", "runMine", "runEmp", "runMonth", "openPh", "reportFilter"];
const PV_SAFE = new Set(["open-report", "open-bill", "open-prop", "print", "close", "nav-fold", "mr-doc", "pick-month", "pv-exit", "pv-enter", "pv-emp", "map-fit", "map-zin", "map-zout", "ph-open", "run-mine", "run-all"]);
const pvClone = x => JSON.parse(JSON.stringify(x));

function pvClientName(p) {
  const ids = (S.members || []).filter(m => m.project_id === p.id).map(m => m.user_id);
  const prof = (S.profiles || []).find(x => ids.includes(x.id) && x.role === "client");
  return { name: prof ? prof.full_name || (prof.email || "").split("@")[0] : "", hasAccount: !!prof };
}
function pvEmployees() { return (S.profiles || []).filter(x => x.role === "employee"); }
const pvEmpName = u => u.full_name || (u.email || "").split("@")[0];
function pvClientData(pid) {
  const p = S.projects.find(x => x.id === pid);
  const own = c => c.projectId === pid || c.project_id === pid;
  const cols = S.collections.filter(own), costs = S.costs.filter(c => own(c) && c.paidFrom === "client");
  return {
    projects: pvClone([p]),
    summary: [{ project_id: pid, contract: p.designContract + p.constructionContract, design_contract: p.designContract, construction_contract: p.constructionContract, design_discount: +p.designDiscount || 0, construction_discount: +p.constructionDiscount || 0,
      paid: cols.reduce((a, c) => a + c.amount, 0), reimbursed: costs.filter(c => c.reimbursed).reduce((a, c) => a + c.amount, 0), reimbursement_pending: costs.filter(c => !c.reimbursed).reduce((a, c) => a + c.amount, 0) }],
    collections: cols,
    reports: S.reports.filter(r => r.project_id === pid && r.status === "approved"),
    billings: S.billings.filter(b => b.project_id === pid && b.status !== "draft"),
    costs,
    milestones: (S.milestones || []).filter(m => m.project_id === pid && m.status !== "scheduled"),
    clientProposals: (S.proposals || []).filter(x => x.project_id === pid),
    ledger: (S.ledger || []).filter(x => x.project_id === pid), ledgerErr: "",
    viewReport: null, viewBilling: null, reportFilter: ""
  };
}
function pvEmpData(uid) {
  const pids = S.members.filter(m => m.user_id === uid).map(m => m.project_id);
  return {
    projects: pvClone(S.projects.filter(p => pids.includes(p.id))),
    members: S.members.filter(m => pids.includes(m.project_id)),
    costs: S.costs.filter(c => c.createdBy === uid),
    petty: S.petty.filter(x => x.employeeId === uid),
    reports: S.reports.filter(r => pids.includes(r.project_id)),
    costLog: S.costs.filter(c => pids.includes(c.projectId)), costLogErr: "",
    summary: [], collections: [], billings: [], milestones: [], clientProposals: [], ledger: [], ledgerErr: "",
    viewReport: null, viewBilling: null, runMine: false, runEmp: null, openPh: {}, reportFilter: ""
  };
}
/* kind: "client" (id = project id) or "employee" (id = profile id) */
function pvEnter(id, kind = "client") {
  if (!IS("owner") && !PV) return;
  if (PV) pvRestore();
  let data, me, label, note;
  if (kind === "employee") {
    const u = pvEmployees().find(x => x.id === id); if (!u) return;
    data = pvEmpData(id); me = { ...ME, id: u.id, full_name: pvEmpName(u), email: u.email, role: "employee" };
    label = "Viewing as employee";
    note = data.projects.length ? `What ${esc(pvEmpName(u))} sees on ${data.projects.length} assigned project${data.projects.length > 1 ? "s" : ""}.` : `${esc(pvEmpName(u))} has no projects assigned yet. Assign them in Team & Access.`;
  } else {
    const p = S.projects.find(x => x.id === id); if (!p) return;
    const who = pvClientName(p);
    data = pvClientData(id); me = { ...ME, full_name: who.name || p.client || "", role: "client" };
    label = "Viewing as client";
    note = who.hasAccount ? `What ${esc(who.name)} sees.` : `No client account is linked to this project yet. This is what they'll see once you link one in Team & Access.`;
  }
  const saved = {}; PV_KEYS.forEach(k => saved[k] = S[k]);
  PV = PV && PV.saved ? { ...PV, kind, id } : { kind, id, saved, me: ME, hash: location.hash || "#phases" };
  if (!PV.saved) PV.saved = saved;
  Object.assign(S, data); ME = me; ROLE = kind;
  if (typeof closeModal === "function") closeModal();
  pvBar(label, note);
  history.replaceState(null, "", kind === "employee" ? "#progress" : "#home"); buildNav();
  document.getElementById("sync").innerHTML = `<b>${esc(ME.full_name || (kind === "employee" ? "Employee" : "Client"))}</b><br><span>${kind === "employee" ? "Employee" : "Client"} view</span> · <a href="#" data-a="pv-exit">Exit</a>`;
  render(); window.scrollTo(0, 0);
}
function pvRestore() { PV_KEYS.forEach(k => S[k] = PV.saved[k]); ME = PV.me; ROLE = "owner"; }
function pvExit() {
  if (!PV) return; const back = PV.hash; pvRestore(); PV = null;
  const bar = document.getElementById("pvbar"); if (bar) bar.remove();
  document.body.classList.remove("previewing");
  history.replaceState(null, "", back); buildNav(); render(); window.scrollTo(0, 0);
}
function pvBar(label, note) {
  let bar = document.getElementById("pvbar");
  if (!bar) { bar = document.createElement("div"); bar.id = "pvbar"; bar.className = "pvbar no-print"; document.querySelector(".app main").prepend(bar); }
  const projs = PV ? PV.saved.projects : S.projects;
  const opts = `<optgroup label="Clients">${projs.filter(x => x.status !== "Proposal").map(x => `<option value="client|${x.id}">${esc(x.name)}</option>`).join("")}</optgroup>
    <optgroup label="Employees">${pvEmployees().map(u => `<option value="employee|${u.id}">${esc(pvEmpName(u))}</option>`).join("")}</optgroup>`;
  bar.innerHTML = `<b>${label}</b><select id="pv-pick" aria-label="Whose portal to preview">${opts}</select>
    <span class="small">${note} Read only: nothing you click here changes anything.</span>
    <button class="btn sm" data-a="pv-exit">Exit</button>`;
  bar.querySelector("#pv-pick").value = PV.kind + "|" + PV.id;
  document.body.classList.add("previewing");
}

/* the owner's picker page */
function vClientView() {
  const ord = ["Ongoing", "Onboarded", "On Hold", "Unconfirmed", "Completed", "Terminated"];
  const live = S.projects.filter(p => p.status !== "Proposal").sort((a, b) => ord.indexOf(a.status) - ord.indexOf(b.status));
  const emps = pvEmployees();
  return `<div class="head"><div><h1>View as Client / Employee</h1><p class="sub">See a portal exactly as that person sees it. Read only: nothing you click in their view changes anything.</p></div></div>
  <h3 class="sec">Clients</h3>
  <div class="card pvlist">${live.map(p => { const w = pvClientName(p); return `<div class="pvrow"><div class="pvn"><b>${esc(p.name)}</b><span class="small muted">${esc(p.client || "")}</span></div>
    <div class="pvm"><span class="small">${w.hasAccount ? `Account: ${esc(w.name)}` : `<span class="muted">No client account linked yet</span>`}</span>${chip(p.status)}</div>
    <button class="btn sm primary" data-a="pv-enter" data-id="${p.id}">View as client</button></div>`; }).join("") || `<div class="empty">No projects yet.</div>`}</div>
  <h3 class="sec">Employees</h3>
  <div class="card pvlist">${emps.map(u => { const ps = S.members.filter(m => m.user_id === u.id).map(m => projName(m.project_id)).filter(Boolean);
    return `<div class="pvrow"><div class="pvn"><b>${esc(pvEmpName(u))}</b><span class="small muted">${esc(u.email || "")}</span></div>
    <div class="pvm"><span class="small">${ps.length ? esc(ps.join(", ")) : `<span class="muted">No projects assigned yet</span>`}</span></div>
    <button class="btn sm primary" data-a="pv-emp" data-id="${u.id}">View as employee</button></div>`; }).join("") || `<div class="empty">No employee accounts yet. Give someone the Employee role in Team & Access.</div>`}</div>`;
}
VIEWS.clientview = vClientView;

/* read only while previewing: block anything that would change data */
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("[data-a]"); if (!el) return;
  const a = el.dataset.a;
  if (a === "pv-enter") { e.preventDefault(); e.stopImmediatePropagation(); pvEnter(el.dataset.id, "client"); return; }
  if (a === "pv-emp") { e.preventDefault(); e.stopImmediatePropagation(); pvEnter(el.dataset.id, "employee"); return; }
  if (a === "pv-exit") { e.preventDefault(); e.stopImmediatePropagation(); pvExit(); return; }
  if (PV && !PV_SAFE.has(a) && !/^open-|^ph-|^run-|^filter|^mob-/.test(a)) { e.preventDefault(); e.stopImmediatePropagation(); toast(`${PV.kind === "employee" ? "Employee" : "Client"} view is read only. Exit to make changes.`); }
}, true);
document.addEventListener("submit", e => { if (PV && !(e.target.id || "").startsWith("af-")) { e.preventDefault(); e.stopImmediatePropagation(); toast("This view is read only."); } }, true);
/* progress sliders and checkboxes: put them back instead of saving */
["input", "change"].forEach(type => document.addEventListener(type, e => {
  const t = e.target; if (!PV || !t.dataset || !(t.dataset.php || t.dataset.ipp || t.dataset.ipc)) return;
  e.stopImmediatePropagation();
  if (type === "change") { toast("This view is read only. Exit to update progress."); render(); }
}, true));
document.addEventListener("change", e => { if (e.target.id === "pv-pick" && PV) { const [k, id] = e.target.value.split("|"); pvEnter(id, k); } });
{ const w0 = write; write = async (...args) => { if (PV) { toast("This view is read only."); return false; } return w0(...args); }; }
if (ROLE && S.loaded) { buildNav(); render(); } // in case the portal rendered before this file loaded

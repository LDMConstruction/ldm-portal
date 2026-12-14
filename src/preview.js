/* ================================================================
   Owner: "View as client". Shows a project's client portal exactly as the client
   sees it, built from the owner's data with the same filters the database applies
   to client accounts (approved reports, sent billings, requested payments, etc.).
   Read only: anything that would change data is blocked while previewing.
   ================================================================ */
let PV = null;
const PV_KEYS = ["projects", "summary", "collections", "reports", "billings", "costs", "milestones", "clientProposals", "ledger", "ledgerErr", "viewReport", "viewBilling"];
const PV_SAFE = new Set(["open-report", "open-bill", "open-prop", "print", "close", "nav-fold", "mr-doc", "pick-month", "pv-exit", "pv-enter", "map-fit", "map-zin", "map-zout"]);

function pvClientName(p) {
  const ids = (S.members || []).filter(m => m.project_id === p.id).map(m => m.user_id);
  const prof = (S.profiles || []).find(x => ids.includes(x.id) && x.role === "client");
  return { name: prof ? prof.full_name || (prof.email || "").split("@")[0] : "", hasAccount: !!prof };
}
function pvData(pid) {
  const p = S.projects.find(x => x.id === pid);
  const own = c => c.projectId === pid || c.project_id === pid;
  const cols = S.collections.filter(own), costs = S.costs.filter(c => own(c) && c.paidFrom === "client");
  return {
    projects: [p],
    summary: [{ project_id: pid, contract: p.designContract + p.constructionContract, design_contract: p.designContract, construction_contract: p.constructionContract,
      paid: cols.reduce((a, c) => a + c.amount, 0), reimbursed: costs.filter(c => c.reimbursed).reduce((a, c) => a + c.amount, 0), reimbursement_pending: costs.filter(c => !c.reimbursed).reduce((a, c) => a + c.amount, 0) }],
    collections: cols,
    reports: S.reports.filter(r => r.project_id === pid && r.status === "approved"),
    billings: S.billings.filter(b => b.project_id === pid && b.status !== "draft"),
    costs,
    milestones: (S.milestones || []).filter(m => m.project_id === pid && m.status !== "scheduled"),
    clientProposals: (S.proposals || []).filter(x => x.project_id === pid),
    ledger: (S.ledger || []).filter(x => x.project_id === pid), ledgerErr: "",
    viewReport: null, viewBilling: null
  };
}
function pvEnter(pid) {
  if (!IS("owner") && !PV) return;
  if (PV) pvRestore();
  const p = S.projects.find(x => x.id === pid); if (!p) return;
  const saved = {}; PV_KEYS.forEach(k => saved[k] = S[k]);
  PV = { pid, saved, me: ME, hash: location.hash || "#phases" };
  const who = pvClientName(p);
  Object.assign(S, pvData(pid));
  ME = { ...ME, full_name: who.name || p.client || "" }; ROLE = "client";
  if (typeof closeModal === "function") closeModal();
  pvBar(p, who);
  history.replaceState(null, "", "#home"); buildNav();
  document.getElementById("sync").innerHTML = `<b>${esc(ME.full_name || "Client")}</b><br><span>Client view</span> · <a href="#" data-a="pv-exit">Exit</a>`;
  render(); window.scrollTo(0, 0);
}
function pvRestore() {
  PV_KEYS.forEach(k => S[k] = PV.saved[k]); ME = PV.me; ROLE = "owner";
}
function pvExit() {
  if (!PV) return; const back = PV.hash; pvRestore(); PV = null;
  const bar = document.getElementById("pvbar"); if (bar) bar.remove();
  document.body.classList.remove("previewing");
  history.replaceState(null, "", back); buildNav(); render(); window.scrollTo(0, 0);
}
function pvBar(p, who) {
  let bar = document.getElementById("pvbar");
  if (!bar) { bar = document.createElement("div"); bar.id = "pvbar"; bar.className = "pvbar no-print"; document.querySelector(".app main").prepend(bar); }
  const list = PV.saved.projects.filter(x => x.status !== "Proposal");
  bar.innerHTML = `<b>Viewing as client</b>
    <select id="pv-pick" aria-label="Project to preview">${list.map(x => `<option value="${x.id}" ${x.id === p.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
    <span class="small">${who.hasAccount ? `What ${esc(who.name)} sees.` : `No client account is linked to this project yet. This is what they'll see once you link one in Team & Access.`} Read only: nothing you click here changes anything.</span>
    <button class="btn sm" data-a="pv-exit">Exit client view</button>`;
  document.body.classList.add("previewing");
}

/* the owner's picker page */
function vClientView() {
  const live = S.projects.filter(p => p.status !== "Proposal").sort((a, b) => ["Ongoing", "Onboarded", "On Hold", "Unconfirmed", "Completed", "Terminated"].indexOf(a.status) - ["Ongoing", "Onboarded", "On Hold", "Unconfirmed", "Completed", "Terminated"].indexOf(b.status));
  return `<div class="head"><div><h1>View as Client</h1><p class="sub">See a project's portal exactly as your client sees it: progress, approved reports, billings, payment requests, proposals and project costs. Read only.</p></div></div>
  <div class="card"><table><thead><tr><th>Project</th><th>Client account</th><th>Status</th><th></th></tr></thead><tbody>
  ${live.map(p => { const w = pvClientName(p); return `<tr><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.client || "")}</div></td>
    <td class="small">${w.hasAccount ? esc(w.name) : `<span class="muted">Not linked yet</span>`}</td><td>${chip(p.status)}</td>
    <td class="num"><button class="btn sm primary" data-a="pv-enter" data-id="${p.id}">View as client</button></td></tr>`; }).join("") || `<tr><td colspan="4" class="muted">No projects yet.</td></tr>`}
  </tbody></table></div>`;
}
VIEWS.clientview = vClientView;

/* read only while previewing: block anything that would change data */
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("[data-a]"); if (!el) return;
  const a = el.dataset.a;
  if (a === "pv-enter") { e.preventDefault(); e.stopImmediatePropagation(); pvEnter(el.dataset.id); return; }
  if (a === "pv-exit") { e.preventDefault(); e.stopImmediatePropagation(); pvExit(); return; }
  if (PV && !PV_SAFE.has(a)) { e.preventDefault(); e.stopImmediatePropagation(); toast("Client view is read only. Exit client view to make changes."); }
}, true);
document.addEventListener("submit", e => { if (PV && !(e.target.id || "").startsWith("af-")) { e.preventDefault(); e.stopImmediatePropagation(); toast("Client view is read only."); } }, true);
document.addEventListener("change", e => { if (e.target.id === "pv-pick" && PV) pvEnter(e.target.value); });
{ const w0 = write; write = async (...args) => { if (PV) { toast("Client view is read only."); return false; } return w0(...args); }; }
if (ROLE && S.loaded) { buildNav(); render(); } // in case the portal rendered before this file loaded

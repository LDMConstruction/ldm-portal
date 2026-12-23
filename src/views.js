/* LDM Portal: shared project screens (ported from the LDM Project Hub). */

const PHASES = ["Design","Permitting","Mobilization","Demolition","Structural","Roofing & Masonry","MEPF Roughing","Finishing","Punchlist","Occupancy Permit","Turnover"];
const PHASE_COLORS = ["#a7e6e3","#74d7d3","#3fc9c4","#0ebcb6","#0b9a95","#087f7b","#06625f","#575757","#3d3d3d","#222222","#000000"];
/* The client success journey: four stages, each made of the detailed steps the team updates. */
const JOURNEY = [
  { name: "Design Phase", desc: "Floor plans, 3D perspectives and complete working drawings", phases: ["Design"] },
  { name: "Permitting Phase", desc: "Building permit application and Notice to Construct", phases: ["Permitting"] },
  { name: "Construction Phase", desc: "From mobilization and structural works to finishing and punchlist", phases: ["Mobilization", "Demolition", "Structural", "Roofing & Masonry", "MEPF Roughing", "Finishing", "Punchlist"] },
  { name: "Project Close Out", desc: "Occupancy permit, final inspection and turnover", phases: ["Occupancy Permit", "Turnover"] }];
const stageOfPhase = ph => (JOURNEY.find(s => s.phases.includes(ph)) || {}).name || "";
const STATUSES = ["Proposal","Onboarded","Ongoing","On Hold","Completed","Terminated","Unconfirmed"];
const ACTIVE = new Set(["Onboarded","Ongoing"]);
const RELEASE_PHASES = new Set(["Finishing","Punchlist","Occupancy Permit","Turnover"]);
const CATS = ["Mobilization","Temporary Facilities","Materials","Labor","Subcontract","Equipment","Permitting Cost","Overhead Costs","Misc"];
const DESIGN_CATS = ["Consultation","Survey & Soil Test","Printing of Plans","Sign & Seal of Plans","Overhead Costs","Transportation","Misc"];
const NO_FEE_CATS = ["Permitting Cost"]; // cost plus: permit fees are passed through without the PM fee
const CAT_RENAME = { "Permits & Fees": "Permitting Cost", "Overhead": "Overhead Costs", "Consultants": "Consultation", "Plans & Printing": "Printing of Plans" }; // older names still stored on earlier costs
const catName = c => CAT_RENAME[c] || c;
const STAGES = ["Design","Construction"];
const PAY_TYPES = ["Downpayment","Progress billing","Retention release","Final payment","Change order","Other"];
function colOf(id, st) { return S.collections.filter(c => c.projectId === id && (!st || (c.stage === "Design" ? "Design" : "Construction") === st)).reduce((a, c) => a + (+c.amount || 0), 0); }
function stageOf(c) { return c.stage === "Design" ? "Design" : "Construction"; }
function stageCost(id, st) { return S.costs.filter(c => c.projectId === id && stageOf(c) === st).reduce((a, c) => a + (+c.amount || 0), 0); }

const S = { projects: [], costs: [], settings: { capacity: 5, assumedMonths: 6, releaseMonths: 2 }, loaded: false, local: false,
  mapView: null, pinFor: "", collections: [], colYear: new Date().getFullYear(), costYear: new Date().getFullYear(), costMonth: ym(new Date()), costProject: "", dur: 6 };

/* ---------- helpers ---------- */
function ym(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
function ymd(d) { return ym(d) + "-" + String(d.getDate()).padStart(2, "0"); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function peso(n) { return "₱" + Math.round(n || 0).toLocaleString("en-PH"); }
function pesoS(n) { const a = Math.abs(n || 0), s = n < 0 ? "−" : ""; if (a >= 1e6) return s + "₱" + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + "M"; if (a >= 1e3) return s + "₱" + Math.round(a / 1e3) + "K"; return s + "₱" + Math.round(a); }
function parseD(s) { if (!s) return null; const [y, m, d] = String(s).split("-").map(Number); if (!y) return null; return new Date(y, (m || 1) - 1, d || 1); }
function fmtD(s) { const d = parseD(s); return d ? d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : "—"; }
function addMonths(d, n) { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; }
function qOf(d) { return d.getFullYear() * 4 + Math.floor(d.getMonth() / 3); }
function qLabel(q) { return "Q" + (q % 4 + 1) + " " + Math.floor(q / 4); }
function qStart(q) { return new Date(Math.floor(q / 4), (q % 4) * 3, 1); }
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const today = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };

function span(p) {
  const s = parseD(p.startDate) || parseD(p.mobilizationDate) || parseD(p.onboardDate) || today();
  let e = parseD(p.endDate), assumed = false;
  if (!e) { e = addMonths(s, +S.settings.assumedMonths || 6); assumed = true; }
  if (e < s) e = s;
  // Slot opens at the Finishing stage, or N months before closeout, whichever comes first
  let release = addMonths(e, -(+S.settings.releaseMonths || 0));
  const freed = RELEASE_PHASES.has(p.phase);
  if (freed) release = addMonths(today(), -1);
  return { s, e, assumed, release, freed };
}
function holdsSlot(p, q) { const { s, release } = span(p); return release >= s && qOf(s) <= q && q <= qOf(release); }
function actualCost(id) { return S.costs.filter(c => c.projectId === id).reduce((a, c) => a + (+c.amount || 0), 0); }
/* Progress weights. Inside each stage the phases are weighted (they add to 100 per stage); overall progress weights the stages.
   Phases marked not applicable are left out and the remaining weights are scaled back up. A project can override them. */
const PHASE_W = { "Design": 100, "Permitting": 100, "Mobilization": 3, "Demolition": 2, "Structural": 35, "Roofing & Masonry": 20, "MEPF Roughing": 12, "Finishing": 25, "Punchlist": 3, "Occupancy Permit": 50, "Turnover": 50 };
const STAGE_W = { "Design Phase": 10, "Permitting Phase": 5, "Construction Phase": 80, "Project Close Out": 5 };
const wPhase = (p, ph) => { const o = p && p.phaseWeights && p.phaseWeights.phases; return o && o[ph] != null && o[ph] !== "" ? +o[ph] : (PHASE_W[ph] ?? 1); };
const wStage = (p, st) => { const o = p && p.phaseWeights && p.phaseWeights.stages; return o && o[st] != null && o[st] !== "" ? +o[st] : (STAGE_W[st] ?? 1); };
function wAvg(items) { const tw = items.reduce((a, x) => a + Math.max(0, x.w), 0); return items.length ? (tw > 0 ? items.reduce((a, x) => a + Math.max(0, x.w) * x.v, 0) / tw : items.reduce((a, x) => a + x.v, 0) / items.length) : 0; }
/* Phase plan per project: the phases in each stage (renamed, added, reordered) and each phase's checklist items.
   Standard phases keep their name as their id; added phases get their own id. Item progress lives in phaseProgress["<phase>/<item>"]. */
const DEFAULT_ITEMS = {
  "Design": ["Schematic design and floor plan", "3D perspectives", "Working drawings", "Sign and seal of plans"],
  "Permitting": ["Building permit filing", "Permit release and Notice to Construct"],
  "Mobilization": ["Site clearing", "Temporary facilities", "Layout and staking"],
  "Demolition": ["Removal of existing works", "Hauling of debris"],
  "Structural": ["Excavation and footings", "Columns", "Beams and slabs", "Stairs", "Roof framing"],
  "Roofing & Masonry": ["Roofing installation", "CHB laying", "Plastering"],
  "MEPF Roughing": ["Electrical roughing", "Plumbing and sanitary roughing", "Mechanical and aircon roughing"],
  "Finishing": ["Tile works", "Ceiling works", "Painting", "Doors and windows", "Fixtures and accessories"],
  "Punchlist": ["Punchlist works", "Final cleaning"],
  "Occupancy Permit": ["Documents submission", "Inspection", "Permit release"],
  "Turnover": ["Turnover inspection", "As built documents", "Keys, manuals and warranties"] };
function standardItems(ph) { const l = DEFAULT_ITEMS[ph] || []; return l.map((name, i) => ({ id: "i" + (i + 1), name, w: i === l.length - 1 ? 100 - Math.floor(100 / l.length) * (l.length - 1) : Math.floor(100 / l.length) })); }
function defaultPlan() { const items = {}; PHASES.forEach(ph => { const l = standardItems(ph); if (l.length) items[ph] = l; }); return { items }; }
function planOf(p) { const o = p && p.phasePlan && p.phasePlan.order; return JOURNEY.map(s => ({ name: s.name, desc: s.desc, ids: o && Array.isArray(o[s.name]) ? o[s.name] : s.phases })); }
const allPhaseIds = p => planOf(p).flatMap(s => s.ids);
const phaseName = (p, id) => (p && p.phasePlan && p.phasePlan.names && p.phasePlan.names[id]) || id;
const itemsOf = (p, id) => (p && p.phasePlan && p.phasePlan.items && p.phasePlan.items[id]) || [];
const stageOfId = (p, id) => (planOf(p).find(s => s.ids.includes(id)) || {}).name || stageOfPhase(id);
const itemPct = (p, ph, it) => Math.max(0, Math.min(100, +((p.phaseProgress || {})[ph + "/" + it.id]) || 0));
function applicable(p) { const na = new Set(p.phasesNA || []); return allPhaseIds(p).filter(ph => !na.has(ph)); }
function phasePct(p, ph) { const its = itemsOf(p, ph); if (its.length) return Math.round(wAvg(its.map(it => ({ w: +it.w || 0, v: itemPct(p, ph, it) })))); return Math.max(0, Math.min(100, +((p.phaseProgress || {})[ph]) || 0)); }
function derive(p) {
  const a = applicable(p);
  if (!p.phaseProgress) return { progress: +p.progress || 0, phase: p.phase || "" };
  const stages = planOf(p).map(s => ({ s, ph: s.ids.filter(x => a.includes(x)) })).filter(x => x.ph.length);
  const progress = Math.round(wAvg(stages.map(x => ({ w: wStage(p, x.s.name), v: wAvg(x.ph.map(ph => ({ w: wPhase(p, ph), v: phasePct(p, ph) }))) }))));
  const phase = a.find(ph => phasePct(p, ph) < 100) || a[a.length - 1] || "";
  return { progress, phase };
}
function phaseVal(p, ph) { const d = derive(p), ids = allPhaseIds(p); return p.phaseProgress ? phasePct(p, ph) : (ids.indexOf(ph) < ids.indexOf(d.phase) ? 100 : 0); }
function journey(p) {
  const ap = applicable(p), d = derive(p);
  return planOf(p).map(s => { const ph = s.ids.filter(x => ap.includes(x)); const pct = ph.length ? Math.round(wAvg(ph.map(x => ({ w: wPhase(p, x), v: phaseVal(p, x) })))) : 0;
    return { ...s, ph, pct, cur: ph.includes(d.phase) && pct < 100 }; }).filter(s => s.ph.length);
}
function currentStage(p) { const j = journey(p); return j.find(s => s.cur) || j.find(s => s.pct < 100) || j[j.length - 1] || { name: "", ph: [], pct: 0 }; }
function journeyTracker(p) {
  const j = journey(p), cur = currentStage(p);
  return `<ol class="jtrack">${j.map((s, i) => { const st = s.pct >= 100 ? "done" : s.name === cur.name ? "cur" : "next";
    return `<li class="${st}"><span class="jdot">${st === "done" ? "✓" : i + 1}</span><b>${esc(s.name)}</b><span class="small">${st === "done" ? "Completed" : st === "cur" ? `In progress · ${s.pct}%` : "Upcoming"}</span></li>`; }).join("")}</ol>`;
}
function fin(p) {
  const bdD = billDisc(p.id, "Design"), bdC = p.contractType === "cost_plus" ? 0 : billDisc(p.id, "Construction");
  const contract = Math.max(0, (+p.contract || 0) - bdD - bdC), est = +p.estCost || 0, actual = stageCost(p.id, "Construction"), designActual = stageCost(p.id, "Design"), collected = colOf(p.id) || +p.collected || 0, collectedD = colOf(p.id, "Design"), collectedC = colOf(p.id, "Construction");
  const designC = Math.max(0, (+p.designContract || 0) - bdD), constrC = p.constructionContract != null && p.constructionContract !== "" ? Math.max(0, (+p.constructionContract || 0) - bdC) : Math.max(0, contract - designC);
  const designBudget = +p.designCost || 0, designBasis = designBudget || designActual;
  // direct cost = every cost logged on the project; the typed in figures are only budgets
  const designProfit = designC - designActual, constrProfit = constrC - actual;
  const spent = actual + designActual, projCost = spent, runConstr = est - spent, runDesign = 0;
  const profit = contract - spent, ok = contract > 0;
  const projected = contract - est - designBudget, projOk = contract > 0 && est > 0; // what you'd make if you spend exactly the budget
  let running = est - spent, actualProfit = profit, receivable = contract - collected;
  const cash = { d: collectedD - designActual, c: collectedC - actual, t: collected - spent }; // profit based on what was collected
  const cp = p.contractType === "cost_plus", k = (+p.feePct || 0) / 100;
  const cpAll = cp && !designC; // cost plus without a design contract: every logged cost is a direct cost
  const noFeeC = cp ? S.costs.filter(c => c.projectId === p.id && (cpAll || c.stage !== "Design") && NO_FEE_CATS.includes(c.category)).reduce((a, c) => a + c.amount, 0) : 0;
  const cpActual = cpAll ? spent : actual, fee = (cpActual - noFeeC) * k;
  if (cp) { // cost plus: client pays every direct cost plus the PM fee, so the fee is the construction profit
    const r2 = v => Math.round(v * 100) / 100, cpPlan = r2(est * (1 + k)), cpContract = r2(designC + cpPlan);
    actualProfit = r2(designC + cpActual + fee - spent); receivable = r2(designC + cpActual + fee - collected);
    const billed = r2(designC + cpActual + fee);
    // cost plus: what the client sends for the work is their money, not profit. Their funds pay the logged costs first;
    // only what is left over, up to the PM fee earned, counts as profit from collections. The rest is client funds on hand.
    const fundsIn = cpAll ? collected : collectedC, fundsCost = cpAll ? spent : actual;
    const feeIn = r2(Math.max(0, Math.min(fee, fundsIn - fundsCost))), fundsLeft = r2(fundsIn - fundsCost - feeIn);
    const cashD = cpAll ? 0 : r2(collectedD - designActual);
    const cashCP = { d: cashD, c: feeIn, t: r2(cashD + feeIn), funds: fundsLeft, feeIn };
    return { contract: cpContract, designC, constrC: cpPlan, est, actual, designActual, designBudget, designBasis, designProfit: cpAll ? 0 : r2(designC - designActual), constrProfit: r2(fee), spent, ok: cpContract > 0 || spent > 0, runConstr: est - spent, runDesign, running, actualProfit, collected, collectedD, collectedC, projCost, profit: actualProfit, margin: billed ? actualProfit / billed : null, projected: r2(designC - designBudget + est * k), projOk: est > 0, receivable, cash: cashCP, costPlus: true, feePct: +p.feePct || 0, fee: r2(fee) };
  }
  return { contract, designC, constrC, est, actual, designActual, designBudget, designBasis, designProfit, constrProfit, spent, ok, runConstr, runDesign, running, actualProfit, collected, collectedD, collectedC, projCost, profit, margin: contract ? profit / contract : null, projected, projOk, receivable, cash };
}
function isLate(p) { const e = parseD(p.endDate); return e && e < today() && p.status !== "Completed"; }
function chip(st) { return `<span class="chip ${esc(String(st || "").replace(/\s/g, ""))}">${esc(st || "—")}</span>`; }
function projName(id) { const p = S.projects.find(x => x.id === id); return p ? p.name : "(deleted project)"; }

function occupancy(q) {
  return S.projects.filter(p => ACTIVE.has(p.status)).filter(p => holdsSlot(p, q));
}
function tentative(q) {
  return S.projects.filter(p => p.status === "Proposal").filter(p => holdsSlot(p, q));
}
function earliestSlot(months) {
  const cap = +S.settings.capacity || 1, need = Math.max(1, Math.ceil(months / 3)), q0 = qOf(today());
  for (let q = q0; q < q0 + 24; q++) {
    let ok = true;
    for (let k = 0; k < need; k++) if (occupancy(q + k).length >= cap) { ok = false; break; }
    if (ok) return q;
  }
  return null;
}

function alerts() {
  const out = [];
  for (const p of S.projects) {
    const f = fin(p);
    if (isLate(p)) out.push({ t: "bad", p, m: `Past target completion (${fmtD(p.endDate)}) and still ${p.status.toLowerCase()}.` });
    if (f.est && f.actual > f.est && p.status !== "Completed") out.push({ t: "bad", p, m: `Spent ${peso(f.actual)}, over the ${peso(f.est)} budget by ${peso(f.actual - f.est)}.` });
    else if (f.est && p.status === "Ongoing" && f.actual > f.est * ((+p.progress || 0) / 100) * 1.1 && f.actual > 0) out.push({ t: "warn", p, m: `Spending (${Math.round(f.actual / f.est * 100)}% of budget) is ahead of progress (${+p.progress || 0}%).` });
    if (f.designBudget && f.designActual > f.designBudget) out.push({ t: "bad", p, m: `Design spending ${peso(f.designActual)} is over the ${peso(f.designBudget)} design cost by ${peso(f.designActual - f.designBudget)}.` });
    if (p.status === "Unconfirmed") out.push({ t: "info", p, m: "Status needs confirming." });
    if (ACTIVE.has(p.status) && !f.contract) out.push({ t: "warn", p, m: "No contract amount yet, so profit can't be worked out." });
    if (ACTIVE.has(p.status) && !p.endDate) out.push({ t: "info", p, m: `No target completion date. Capacity assumes ${S.settings.assumedMonths} months.` });
    if (p.status === "Ongoing" && !p.phase) out.push({ t: "info", p, m: "Current phase not set." });
  }
  const rank = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.t] - rank[b.t]);
}

/* ---------- views ---------- */
function vOverview() {
  const act = S.projects.filter(p => ACTIVE.has(p.status));
  const ongoing = S.projects.filter(p => p.status === "Ongoing");
  const props = S.projects.filter(p => p.status === "Proposal");
  const totContract = act.reduce((a, p) => a + fin(p).contract, 0);
  const withDC = act.filter(p => fin(p).ok);
  const totProfit = withDC.reduce((a, p) => a + fin(p).profit, 0), dcContract = withDC.reduce((a, p) => a + fin(p).contract, 0);
  const totRunning = act.filter(p => fin(p).est > 0).reduce((a, p) => a + fin(p).running, 0);
  const totBudget = act.reduce((a, p) => a + fin(p).est, 0), spentDC = act.filter(p => fin(p).est > 0).reduce((a, p) => a + fin(p).spent, 0);
  const totCollected = act.reduce((a, p) => a + fin(p).collected, 0);
  const totSpent = act.reduce((a, p) => a + fin(p).actual + fin(p).designActual, 0);
  const atHand = totCollected - totSpent;
  const mNow = ym(new Date());
  const spentMonth = S.costs.filter(c => (c.date || "").startsWith(mNow)).reduce((a, c) => a + (+c.amount || 0), 0);
  const slot = earliestSlot(S.dur);
  const al = alerts();
  const byPhase = PHASES.map((ph, i) => ({ ph, c: PHASE_COLORS[i], n: ongoing.concat(act.filter(p => p.status === "Onboarded")).filter(p => p.phase === ph).length })).filter(x => x.n);
  const totPh = byPhase.reduce((a, x) => a + x.n, 0);
  const q0 = qOf(today());
  const mobs = S.projects.filter(p => p.mobilizationDate && parseD(p.mobilizationDate) >= today() && p.status !== "Completed").sort((a, b) => a.mobilizationDate.localeCompare(b.mobilizationDate));
  return `
  <div class="head"><div><h1>Good day, ${esc((ME && ME.full_name) || "Engr. Miranda")}</h1><p class="sub">${new Date().toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · ${act.length} active projects, ${props.length} in proposal</p></div>
  <div class="row"><button class="btn" data-a="new-cost">Log a cost</button><button class="btn primary" data-a="new-project">Add client / project</button></div></div>
  <div class="grid-tiles">
    <div class="tile"><span class="k">Ongoing</span><span class="v">${ongoing.length}</span><span class="h">${act.length - ongoing.length} onboarded, not yet started</span></div>
    <div class="tile hi"><span class="k">Next open slot</span><span class="v">${slot === null ? "None in 6 yrs" : qLabel(slot)}</span><span class="h">for a ${S.dur} month project · ${S.settings.capacity} clients per cycle</span></div>
    <div class="tile"><span class="k">Active contract value</span><span class="v">${pesoS(totContract)}</span><span class="h">onboarded + ongoing</span></div>
    <div class="tile"><span class="k">Profit to date</span><span class="v ${totProfit < 0 ? "neg" : ""}">${withDC.length ? pesoS(totProfit) : "–"}</span><span class="h">${withDC.length ? `Design ${pesoS(withDC.reduce((a, p) => a + fin(p).designProfit, 0))} · Construction ${pesoS(withDC.reduce((a, p) => a + fin(p).constrProfit, 0))} · contract less logged costs` : "add contract amounts to compute"}</span></div>
    <div class="tile"><span class="k">Budget left</span><span class="v ${totRunning < 0 ? "neg" : ""}">${totBudget ? pesoS(totRunning) : "–"}</span><span class="h">${totBudget ? pesoS(totBudget) + " budget less " + pesoS(spentDC) + " logged" : "set budgets in each project to track"}</span></div>
    <div class="tile hi"><span class="k">Total budget at hand</span><span class="v ${atHand < 0 ? "neg" : ""}">${pesoS(atHand)}</span><span class="h">${pesoS(totCollected)} collected less ${pesoS(totSpent)} spent</span></div>
    <div class="tile"><span class="k">Collected in ${MONTHS[new Date().getMonth()]}</span><span class="v">${pesoS(S.collections.filter(c => (c.date || "").startsWith(mNow)).reduce((a, c) => a + (+c.amount || 0), 0))}</span><span class="h">${pesoS(act.reduce((a, p) => a + fin(p).receivable, 0))} still to collect</span></div>
    <div class="tile"><span class="k">Spent in ${MONTHS[new Date().getMonth()]}</span><span class="v">${pesoS(spentMonth)}</span><span class="h">${S.costs.filter(c => (c.date || "").startsWith(mNow)).length} cost entries</span></div>
  </div>
  <div class="card scroll"><div class="row" style="justify-content:space-between"><h2>Projects at a glance</h2><a href="#progress" class="small">Update progress</a></div>${summaryTable()}</div>
  ${mapPanel()}
  <div class="two">
    <div class="card"><div class="row" style="justify-content:space-between"><h2>Needs attention</h2><span class="muted small">${al.length} items</span></div>
      ${al.length ? `<div class="alerts">${al.slice(0, 9).map(a => `<div class="al ${a.t}"><div><b>${esc(a.p.name)}</b> <span class="muted small">${esc(a.p.client || "")}</span><div class="small">${esc(a.m)}</div></div><button class="btn sm" data-a="edit" data-id="${a.p.id}">Update</button></div>`).join("")}${al.length > 9 ? `<p class="muted small">+ ${al.length - 9} more. Open Projects &amp; Phases to review.</p>` : ""}</div>` : `<div class="empty">All clear. No overdue projects, overruns or missing data.</div>`}
    </div>
    <div class="card"><h2>Where active projects are</h2>
      ${totPh ? `<div class="phasebar">${byPhase.map(x => `<div style="flex:${x.n};background:${x.c};color:${PHASE_COLORS.indexOf(x.c) < 4 ? "#000" : "#fff"}" title="${esc(x.ph)}: ${x.n}">${x.n}</div>`).join("")}</div><div class="legend">${byPhase.map(x => `<span style="--c:${x.c}">${esc(x.ph)} (${x.n})</span>`).join("")}</div>` : `<div class="empty">Set a phase on active projects to see the spread.</div>`}
      <h2 style="margin-top:6px">Upcoming mobilizations</h2>
      ${mobs.length ? `<table><tbody>${mobs.map(p => `<tr class="click" data-a="edit" data-id="${p.id}"><td class="small" style="white-space:nowrap;font-family:var(--mono)">${fmtD(p.mobilizationDate)}</td><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.scope || p.location || "")}</div></td></tr>`).join("")}</tbody></table>` : `<div class="empty">No upcoming mobilization dates.</div>`}
      <h2 style="margin-top:6px">Next 4 quarters</h2>
      <div class="qgrid">${[0, 1, 2, 3].map(k => qCard(q0 + k, false)).join("")}</div>
    </div>
  </div>`;
}


function progressPanel() {
  const order = { Ongoing: 0, Onboarded: 1, "On Hold": 2 };
  const list = S.projects.filter(p => p.status in order).sort((a, b) => order[a.status] - order[b.status] || (a.mobilizationDate || a.startDate || "9").localeCompare(b.mobilizationDate || b.startDate || "9"));
  if (!list.length) return `<div class="empty">No active projects yet.</div>`;
  return list.map(p => {
    const d = derive(p), f = fin(p), mob = p.mobilizationDate && parseD(p.mobilizationDate) >= today();
    return `<div class="prog">
      <div class="pn"><b data-a="edit" data-id="${p.id}">${esc(p.name)}</b><span class="small muted">${esc(p.scope || p.client || "")}</span>
        <div class="row" style="gap:6px;margin-top:6px">${chip(p.status)}<span class="small">Now in <b>${esc(phaseName(p, d.phase) || "not set")}</b></span></div>
        ${(() => { const cs = currentStage(p); return `<div class="ovr"><b>${cs.pct}%</b><span class="small muted">${esc(cs.name || "Current stage")} progress</span></div><div class="bar" style="height:8px"><i style="width:${cs.pct}%"></i></div>`; })()}
        ${ROLE !== "owner" ? "" : `<dl class="money"><dt>Design contract</dt><dd>${f.designC ? peso(f.designC) : "–"}</dd><dt>Design direct cost</dt><dd>${f.designActual ? peso(f.designActual) : "–"}</dd><dt>Design profit</dt><dd class="${f.designC ? (f.designProfit < 0 ? "neg" : "pos") : ""}">${f.designC ? peso(f.designProfit) : "–"}</dd><dt>Construction contract</dt><dd>${f.constrC ? peso(f.constrC) : "–"}</dd><dt>Construction direct cost</dt><dd>${f.actual ? peso(f.actual) : "–"}</dd><dt>Construction profit</dt><dd class="${f.constrC || f.costPlus ? (f.constrProfit < 0 ? "neg" : "pos") : ""}">${f.constrC || f.costPlus ? peso(f.constrProfit) : "–"}</dd><dt><b>Total contract</b></dt><dd><b>${f.contract ? peso(f.contract) : "–"}</b></dd><dt><b>${p.status === "Completed" ? "Final profit" : "Profit to date"}</b></dt><dd class="${f.ok ? (f.profit < 0 ? "neg" : "pos") : ""}"><b>${f.ok ? peso(f.profit) : "–"}</b></dd><dt>Budget left</dt><dd class="${f.running < 0 ? "neg" : ""}">${f.est ? peso(f.running) : "–"}</dd><dt>Profit from collections</dt><dd class="${f.cash.t < 0 ? "neg" : ""}">${f.collected || f.actual || f.designActual ? peso(f.cash.t) : "–"}${f.costPlus && f.cash.funds ? `<div class="small muted">PM fee only · client funds ${peso(f.cash.funds)} not counted</div>` : ""}</dd></dl>`}
        <div class="meta">${mob ? `<span><b style="color:var(--ink)">Mobilizes</b> ${fmtD(p.mobilizationDate)}</span>` : p.startDate ? `<span>Started ${fmtD(p.startDate)}</span>` : ""}<span class="${isLate(p) ? "neg" : ""}">Target ${p.endDate ? fmtD(p.endDate) : "not set"}</span></div>
      </div>
      <div class="phstages">${journeyTracker(p)}${journey(p).map(s => `<div class="phgrp"><div class="phg"><b>${esc(s.name)}</b><span>${s.pct}%</span></div><div class="phs">${s.ph.map((ph, k) => { const v = phaseVal(p, ph); const key = p.id + "|" + ph; const idk = "ph-" + p.id + "-" + s.name.length + "-" + k; const its = itemsOf(p, ph), nm = phaseName(p, ph);
        if (its.length) { const open = (S.openPh || {})[key] ?? (ph === d.phase);
          return `<div class="phr phi ${v >= 100 ? "done" : ph === d.phase ? "cur" : ""}"><button type="button" class="phfold" data-a="ph-open" data-k="${esc(key)}" aria-expanded="${open}">${open ? "▾" : "▸"} ${esc(nm)}</button><div class="bar" style="height:8px"><i style="width:${v}%"></i></div><b>${v}%</b></div>
          ${open ? `<div class="itl">${its.map((it, j) => { const iv = itemPct(p, ph, it), ik = key + "|" + it.id, iid = idk + "-i" + j;
            return `<div class="itr ${iv >= 100 ? "done" : ""}"><input type="checkbox" ${iv >= 100 ? "checked" : ""} data-ipc="${esc(ik)}" aria-label="${esc(it.name)} done"><label for="${iid}">${esc(it.name)}</label><input type="range" min="0" max="100" step="5" value="${iv}" id="${iid}" data-ipp="${esc(ik)}" style="--v:${iv}%" aria-label="${esc(it.name)} progress"><b>${iv}%</b></div>`; }).join("")}</div>` : ""}`; }
        return `<label class="phr ${v >= 100 ? "done" : ph === d.phase ? "cur" : ""}" for="${idk}"><span>${esc(nm)}</span><input type="range" min="0" max="100" step="5" value="${v}" id="${idk}" data-php="${esc(key)}" style="--v:${v}%" aria-label="${esc(nm)} progress for ${esc(p.name)}"><b id="${idk}-v">${v}%</b></label>`; }).join("")}</div></div>`).join("")}</div>
    </div>`;
  }).join("");
}
function summaryTable() {
  const list = mapProjects();
  if (!list.length) return `<div class="empty">No active projects yet.</div>`;
  return `<table><thead><tr><th>Project</th><th>Status</th><th>Stage</th><th style="min-width:160px">Progress</th><th>Next date</th><th class="num">Contract</th></tr></thead><tbody>
  ${list.map(p => { const d = derive(p), f = fin(p), mob = p.mobilizationDate && parseD(p.mobilizationDate) >= today();
    return `<tr class="click" data-a="edit" data-id="${p.id}"><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.scope || p.location || "")}</div></td><td>${chip(p.status)}</td><td>${esc(currentStage(p).name || "—")}<div class="small muted">${esc(phaseName(p, d.phase) || "")}</div></td>
    <td><div class="pctrow"><div class="bar"><i style="width:${d.progress}%"></i></div><span class="small" style="font-family:var(--mono);min-width:36px;text-align:right">${d.progress}%</span></div></td>
    <td class="small">${mob ? `Mobilization<br><b>${fmtD(p.mobilizationDate)}</b>` : `Target<br><b class="${isLate(p) ? "neg" : ""}">${p.endDate ? fmtD(p.endDate) : "not set"}</b>`}</td>
    <td class="num">${f.contract ? peso(f.contract) : "–"}</td></tr>`; }).join("")}
  </tbody></table>`;
}

function vProgress() {
  const list = mapProjects();
  const avg = list.length ? Math.round(list.reduce((a, p) => a + derive(p).progress, 0) / list.length) : 0;
  return `
  <div class="head"><div><h1>Project progress</h1><p class="sub">${list.length} active project${list.length === 1 ? "" : "s"} · ${avg}% average progress. Drag any phase bar to update it. Overall % is the average of the phases that apply.</p></div>
  ${ROLE === "owner" ? `<button class="btn primary" data-a="new-project">Add client / project</button>` : ""}</div>
  <div class="card">${progressPanel()}</div>`;
}

/* ---------- map ---------- */
const OFFICE = { name: "LDM office", lat: 14.5845, lng: 121.0395 };
const MK = Math.cos(14.5 * Math.PI / 180);
const SC = 1000, proj = (lng, lat) => [lng * MK * SC, -lat * SC];
let MAPGEO = null;
function mapGeo() {
  if (MAPGEO || !window.PH_MAP) return MAPGEO;
  MAPGEO = { p: PH_MAP.p.map(f => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const d = f.r.map(r => { let out = ""; for (let i = 0; i < r.length; i += 2) { const [x, y] = proj(r[i], r[i + 1]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); out += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); } return out + "Z"; }).join("");
    const c = proj(f.c[0], f.c[1]); return { n: f.n, d, b: [x0, y0, x1, y1], c, a: f.a }; }),
    l: PH_MAP.l.map(r => { let out = ""; for (let i = 0; i < r.length; i += 2) { const [x, y] = proj(r[i], r[i + 1]); out += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); } return out + "Z"; }).join("") };
  return MAPGEO;
}
function mapProjects() {
  const order = { Ongoing: 0, Onboarded: 1, "On Hold": 2 };
  return S.projects.filter(p => p.status in order).sort((a, b) => order[a.status] - order[b.status] || (a.mobilizationDate || a.startDate || "9").localeCompare(b.mobilizationDate || b.startDate || "9"));
}
function fitView() {
  const pts = mapProjects().filter(p => isFinite(+p.lat) && isFinite(+p.lng) && p.lat !== "" && p.lat != null).map(p => proj(+p.lng, +p.lat)).concat([proj(OFFICE.lng, OFFICE.lat)]);
  let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(0.3 * SC, (x1 - x0) * 1.6, (y1 - y0) * 1.9 * 1.6);
  return { cx, cy, w };
}
function mapSvg() {
  const g = mapGeo(); const v = S.mapView || fitView();
  const W = v.w, H = v.w / 1.6, x0 = v.cx - W / 2, y0 = v.cy - H / 2, k = W / 640;
  if (!g) return `<text x="${v.cx}" y="${v.cy}">Map data didn't load.</text>`;
  const vis = g.p.filter(f => f.b[2] > x0 && f.b[0] < x0 + W && f.b[3] > y0 && f.b[1] < y0 + H);
  const labels = vis.filter(f => f.a > W * H * 0.03 && f.c[0] > x0 && f.c[0] < x0 + W && f.c[1] > y0 && f.c[1] < y0 + H);
  const list = mapProjects();
  const pins = list.map((p, i) => ({ p, i })).filter(({ p }) => p.lat !== "" && p.lat != null && isFinite(+p.lat) && isFinite(+p.lng));
  const [ox, oy] = proj(OFFICE.lng, OFFICE.lat);
  return `<svg id="pmap" viewBox="${x0} ${y0} ${W} ${H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Map of project locations">
    <rect x="${x0 - W}" y="${y0 - H}" width="${W * 3}" height="${H * 3}" fill="var(--water)"/>
    ${vis.map(f => `<path class="land" d="${f.d}" vector-effect="non-scaling-stroke" stroke-width="1"><title>${esc(f.n)}</title></path>`).join("")}
    <path class="lake" d="${g.l}"/>
    ${labels.map(f => `<text class="plabel" x="${f.c[0]}" y="${f.c[1]}" font-size="${10.5 * k}">${esc(f.n)}</text>`).join("")}
    <g><rect x="${ox - 6 * k}" y="${oy - 6 * k}" width="${12 * k}" height="${12 * k}" fill="var(--ink)" stroke="var(--land)" stroke-width="${2 * k}"/><text class="pinlabel" x="${ox - 10 * k}" y="${oy + 4 * k}" font-size="${11 * k}" stroke-width="${3 * k}" text-anchor="end">LDM office</text></g>
    ${pins.map(({ p, i }) => { const [x, y] = proj(+p.lng, +p.lat); const on = p.status === "Ongoing";
      return `<g class="pin" data-a="edit" data-id="${p.id}"><title>${esc(p.name)} · ${esc(p.location || "")}</title>
        <path d="M${x} ${y} l${-9 * k} ${-14 * k} a${11 * k} ${11 * k} 0 1 1 ${18 * k} 0 z" fill="${on ? "var(--brand)" : "var(--ink)"}" stroke="var(--land)" stroke-width="${2 * k}"/>
        <text x="${x}" y="${y - 17 * k}" font-size="${11 * k}" text-anchor="middle" font-weight="700" fill="${on ? "#000" : "#fff"}" font-family="var(--display)">${i + 1}</text>
        <text class="pinlabel" x="${x + 14 * k}" y="${y - 14 * k}" font-size="${12 * k}" stroke-width="${3 * k}">${esc(p.name)}</text></g>`; }).join("")}
  </svg>`;
}
function mapPanel() {
  const list = mapProjects();
  if (!list.length) return "";
  const placing = S.pinFor && S.projects.find(p => p.id === S.pinFor);
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2>Where projects are</h2>
    <div class="row" ${ROLE === "owner" ? "" : "hidden"}><label class="small muted" for="pinfor">Place or move a pin</label><select id="pinfor" data-local="pinFor"><option value="">Choose a project…</option>${list.map(p => `<option value="${p.id}" ${p.id === S.pinFor ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div></div>
    <div class="mapwrap"><div class="mapbox ${placing ? "placing" : ""}" id="mapbox">${mapSvg()}
      <div class="zoom"><button class="btn" data-a="map-zin" aria-label="Zoom in">+</button><button class="btn" data-a="map-zout" aria-label="Zoom out">−</button><button class="btn" data-a="map-fit" aria-label="Fit all projects" title="Fit all projects">⤢</button></div>
      <div class="hint">${placing ? `Click the map to set the pin for <b>${esc(placing.name)}</b>. <a href="#" data-a="pin-cancel">Cancel</a>` : `Drag to pan. Click a pin to open the project.`}</div></div>
    <ol class="maplist">${list.map((p, i) => { const has = p.lat !== "" && p.lat != null && isFinite(+p.lat);
      return `<li><span class="num ${has ? esc(p.status) : "none"}">${i + 1}</span><div><b class="click" data-a="edit" data-id="${p.id}" style="cursor:pointer">${esc(p.name)}</b><div class="small muted">${esc(p.location || "No location")}</div>
        <div class="small">${chip(p.status)} ${has ? "" : `<a href="#" data-a="pin-set" data-id="${p.id}">Place pin</a>`}</div></div></li>`; }).join("")}
      <li><span class="num" style="border-radius:3px">■</span><div><b>LDM office</b><div class="small muted">Shaw Blvd, Mandaluyong</div></div></li></ol></div>
    <div class="legend"><span style="--c:var(--brand)">Ongoing</span><span style="--c:var(--ink)">Onboarded / on hold</span></div></div>`;
}
let drag = null, lastDrag = 0;
document.addEventListener("pointerdown", e => { const svg = e.target.closest && e.target.closest("#pmap"); if (!svg) return; drag = { x: e.clientX, y: e.clientY, v: { ...(S.mapView || fitView()) }, moved: false, svg }; });
document.addEventListener("pointermove", e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true; if (!drag.moved) return;
  const r = drag.svg.getBoundingClientRect(), s2 = Math.max(drag.v.w / r.width, (drag.v.w / 1.6) / r.height);
  S.mapView = { ...drag.v, cx: drag.v.cx - dx * s2, cy: drag.v.cy - dy * s2 }; const W = S.mapView.w, H = W / 1.6; drag.svg.setAttribute("viewBox", `${S.mapView.cx - W / 2} ${S.mapView.cy - H / 2} ${W} ${H}`); });
document.addEventListener("pointerup", async e => { if (!drag) return; const d = drag; drag = null;
  if (d.moved) { lastDrag = Date.now(); render(); return; }
  if (S.pinFor) { const pt = d.svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const m = d.svg.getScreenCTM(); if (!m) return; const q = pt.matrixTransform(m.inverse());
    const lng = +(q.x / MK / SC).toFixed(5), lat = +(-q.y / SC).toFixed(5); const p = S.projects.find(x => x.id === S.pinFor); if (!p) return;
    const body = { ...p, lat, lng, updatedAt: new Date().toISOString() }; delete body.id; S.pinFor = "";
    if (await write("projects/" + p.id, body)) toast("Pin set for " + p.name); render(); } });

function vClients() {
  const groups = {};
  for (const p of S.projects) { const k = (p.client || "(no client name)").trim(); (groups[k] = groups[k] || []).push(p); }
  const rows = Object.entries(groups).map(([c, ps]) => {
    const onb = ps.map(p => p.onboardDate).filter(Boolean).sort()[0];
    return { c, ps, onb, val: ps.reduce((a, p) => a + (+p.contract || 0), 0), contact: ps.map(p => p.contact).find(Boolean) || "" };
  }).sort((a, b) => (b.onb || "").localeCompare(a.onb || ""));
  return `
  <div class="head"><div><h1>Onboarded clients</h1><p class="sub">${rows.length} clients across ${S.projects.length} projects. Click a project to edit it.</p></div>
  <button class="btn primary" data-a="new-project">Add client / project</button></div>
  <div class="card scroll">${rows.length ? `<table><thead><tr><th>Client</th><th>Projects</th><th>Location</th><th>Onboarded</th><th>Contact</th><th class="num">Contract value</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td><b>${esc(r.c)}</b></td><td>${r.ps.map(p => `<div class="row" style="gap:6px;margin-bottom:4px"><a href="#" data-a="edit" data-id="${p.id}">${esc(p.name)}</a>${chip(p.status)}</div>`).join("")}</td>
  <td class="small">${r.ps.map(p => esc(p.location || "—")).join("<br>")}</td><td class="small">${fmtD(r.onb)}</td><td class="small">${esc(r.contact) || "—"}</td><td class="num">${r.val ? peso(r.val) : "—"}</td></tr>`).join("")}
  </tbody></table>` : `<div class="empty">No clients yet. Add your first client and project.</div>`}</div>`;
}

function vPhases() {
  const live = S.projects.filter(p => ["Onboarded", "Ongoing", "On Hold", "Unconfirmed"].includes(p.status));
  const props = S.projects.filter(p => p.status === "Proposal");
  const done = S.projects.filter(p => p.status === "Completed" || p.status === "Terminated");
  const card = p => { const sp = span(p); return `<button class="pc ${isLate(p) ? "late" : ""} ${esc(p.status)}" data-a="edit" data-id="${p.id}"><b>${esc(p.name)}</b><span class="small muted">${esc(p.client || "")}</span>
    <div class="row" style="justify-content:space-between">${chip(p.status)}<span class="small" style="font-family:var(--mono)">${+p.progress || 0}%</span></div><div class="bar"><i style="width:${Math.min(100, +p.progress || 0)}%"></i></div>
    ${p.mobilizationDate && parseD(p.mobilizationDate) >= today() ? `<span class="small"><b>Mobilizes ${fmtD(p.mobilizationDate)}</b></span>` : ""}<span class="small ${isLate(p) ? "neg" : "muted"}">Target ${p.endDate ? fmtD(p.endDate) : "not set"}</span></button>`; };
  const cols = PHASES.map(ph => ({ ph, items: live.filter(p => p.phase === ph) }));
  const noPh = live.filter(p => !p.phase || !PHASES.includes(p.phase));
  return `
  <div class="head"><div><h1>Projects &amp; phases</h1><p class="sub">Where every live project stands, left to right from design to turnover.</p></div>
  <button class="btn primary" data-a="new-project">Add client / project</button></div>
  ${noPh.length ? `<div class="card"><h2>Phase not set (${noPh.length})</h2><div class="board" style="grid-auto-columns:minmax(200px,240px)">${noPh.map(card).join("")}</div></div>` : ""}
  <div class="board">${cols.map(c => `<div class="col"><h3>${esc(c.ph)} <span class="n">${c.items.length}</span></h3>${c.items.map(card).join("")}</div>`).join("")}</div>
  <div class="two">
    <div class="card"><h2>Proposals in the pipeline (${props.length})</h2>${props.length ? `<table><tbody>${props.map(p => `<tr class="click" data-a="edit" data-id="${p.id}"><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.client || "")} · ${esc(p.location || "")}</div></td><td class="num">${p.contract ? peso(p.contract) : "—"}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No open proposals.</div>`}</div>
    <div class="card"><h2>Completed and terminated (${done.length})</h2>${done.length ? `<table><tbody>${done.map(p => `<tr class="click" data-a="edit" data-id="${p.id}"><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.client || "")}</div></td><td class="small muted">${p.status === "Terminated" ? chip("Terminated") : fmtD(p.endDate)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">Nothing completed yet.</div>`}</div>
  </div>`;
}

function qCard(q, detail) {
  const cap = +S.settings.capacity || 1, occ = occupancy(q), tent = tentative(q);
  const free = cap - occ.length;
  const cells = Array.from({ length: Math.max(cap, occ.length) }, (_, i) => `<i class="${i < occ.length ? (i >= cap ? "over" : "f") : ""}"></i>`).join("");
  return `<div class="q ${free > 0 ? "open" : "full"}"><div class="ql">${qLabel(q)} <span class="small">${free > 0 ? free + " open" : "Full"}</span></div><div class="slots">${cells}</div>
  ${detail ? `<ul>${occ.map(p => `<li>${esc(p.name)}${span(p).assumed ? " *" : ""}</li>`).join("")}${tent.map(p => `<li><i>${esc(p.name)} (proposal)</i></li>`).join("")}</ul>` : ""}</div>`;
}

/* ---------- month-level capacity ---------- */
function mOf(d) { return d.getFullYear() * 12 + d.getMonth(); }
function mLabel(m, long) { return (long ? new Date(Math.floor(m / 12), m % 12, 1).toLocaleDateString("en-PH", { month: "long" }) : MONTHS[m % 12]) + " " + Math.floor(m / 12); }
function holdsMonth(p, m) { const { s, release } = span(p); return release >= s && mOf(s) <= m && m <= mOf(release); }
function monthUse(m) { return S.projects.filter(p => ACTIVE.has(p.status) && holdsMonth(p, m)); }
function earliestMonth(months) {
  const cap = +S.settings.capacity || 1, m0 = mOf(today()), need = Math.max(1, +months || 1);
  for (let m = m0; m < m0 + 72; m++) { let ok = true; for (let k = 0; k < need; k++) if (monthUse(m + k).length >= cap) { ok = false; m += k; break; } if (ok) return m; }
  return null;
}
function monthTimeline() {
  const cap = +S.settings.capacity || 1, m0 = mOf(today());
  const rows = S.projects.filter(p => ACTIVE.has(p.status) || p.status === "Proposal" || p.status === "On Hold")
    .sort((a, b) => (p => p.status === "Proposal" ? 2 : p.status === "On Hold" ? 1 : 0)(a) - (p => p.status === "Proposal" ? 2 : p.status === "On Hold" ? 1 : 0)(b) || span(a).s - span(b).s);
  const lastEnd = Math.max(m0 + 11, ...rows.map(p => mOf(span(p).e) + 2));
  const n = Math.min(36, Math.max(12, lastEnd - m0 + 1));
  const ms = Array.from({ length: n }, (_, k) => m0 + k);
  const first = earliestMonth(S.dur);
  const cell = (p, m) => { const sp = span(p), sm = mOf(sp.s), em = mOf(sp.e);
    if (m < sm || m > em) return `<td class="mt-c"></td>`;
    const kind = p.status === "Proposal" ? "tent" : p.status === "On Hold" ? "hold" : holdsMonth(p, m) ? "run" : "rel";
    const tag = m === sm ? (p.mobilizationDate && mOf(parseD(p.mobilizationDate)) === m ? "Mob" : "Start") : m === em ? "End" : "";
    const tip = `${p.name} · ${mLabel(m)} · ${kind === "run" ? "holds a slot" : kind === "rel" ? "still running, slot already open" : kind === "hold" ? "on hold, no slot" : "proposal, no slot yet"}`;
    return `<td class="mt-c"><i class="mt-${kind}" title="${esc(tip)}">${tag}</i></td>`; };
  return `<div class="card scroll"><div><h2>Month by month</h2><p class="small muted" style="margin:4px 0 0">Every month each project is running. Dark months hold one of the ${cap} slots; light months are the last stretch (Finishing or the final ${S.settings.releaseMonths} months) when the slot is already open. The bottom row shows how many slots are free each month.</p></div>
  <div class="legend"><span style="--c:var(--ink)">Holds a slot</span><span style="--c:var(--line)">Running, slot open</span><span style="--c:var(--warn)">On hold</span><span style="--c:var(--accent-soft)">Proposal</span><span style="--c:var(--good)">Free slot</span></div>
  ${rows.length ? `<table class="mtl"><thead><tr><th>Project</th>${ms.map(m => `<th class="${m % 12 === 0 ? "yr" : ""} ${m === first ? "first" : ""}">${MONTHS[m % 12]}${m % 12 === 0 || m === m0 ? `<small>${Math.floor(m / 12)}</small>` : ""}</th>`).join("")}</tr></thead><tbody>
  ${rows.map(p => { const sp = span(p); return `<tr><td class="mt-n"><b class="click" data-a="edit" data-id="${p.id}" style="cursor:pointer">${esc(p.name)}</b><span class="small muted">${mLabel(mOf(sp.s))} to ${mLabel(mOf(sp.e))}${sp.assumed ? " *" : ""}${p.status !== "Ongoing" && p.status !== "Onboarded" ? " · " + esc(p.status) : ""}</span></td>${ms.map(m => cell(p, m)).join("")}</tr>`; }).join("")}
  </tbody><tfoot><tr><td class="mt-n"><b>Free slots</b><span class="small muted">of ${cap}</span></td>${ms.map(m => { const free = cap - monthUse(m).length; return `<td class="mt-f ${free > 0 ? "ok" : free < 0 ? "over" : "full"} ${m === first ? "first" : ""}" title="${mLabel(m)}: ${monthUse(m).length} booked, ${free} free">${free}</td>`; }).join("")}</tr></tfoot></table>
  ${first !== null && first < m0 + n ? `<p class="small">The <b>outlined</b> month is the earliest start for a ${S.dur} month project.</p>` : ""}` : `<div class="empty">No booked projects yet.</div>`}</div>`;
}

function vCapacity() {
  const q0 = qOf(today()), slot = earliestSlot(S.dur);
  const anyAssumed = S.projects.some(p => ACTIVE.has(p.status) && span(p).assumed);
  return `
  <div class="head"><div><h1>When can I take a new project?</h1><p class="sub">LDM takes ${S.settings.capacity} clients per cycle. A project frees its slot once it reaches Finishing, or ${S.settings.releaseMonths} months before its target closeout, whichever comes first.</p></div></div>
  <div class="card">
    <div class="fg">
      <label class="f" for="cap">Clients per cycle<input id="cap" type="number" min="1" max="30" value="${S.settings.capacity}" data-set="capacity"></label>
      <label class="f" for="rel">Open a slot this many months before closeout<input id="rel" type="number" min="0" max="12" value="${S.settings.releaseMonths}" data-set="releaseMonths"></label>
      <label class="f" for="dur">New project duration (months)<input id="dur" type="number" min="1" max="36" value="${S.dur}" data-local="dur"></label>
      <label class="f" for="asm">Assumed duration when no target date (months)<input id="asm" type="number" min="1" max="36" value="${S.settings.assumedMonths}" data-set="assumedMonths"></label>
    </div>
    <div class="answer">${(() => { const fm = earliestMonth(S.dur); return fm === null ? `<b>No opening</b> in the next six years at this capacity.` : `Earliest start for a ${S.dur} month project: <b>${mLabel(fm, true)}</b> <span class="muted">(${qLabel(Math.floor(fm / 12) * 4 + Math.floor((fm % 12) / 3))}, a slot stays free for all ${S.dur} months)</span>`; })()}</div>
  </div>
  ${monthTimeline()}
  <div class="card"><h2>Next 8 quarters</h2>
    <div class="legend"><span style="--c:var(--ink)">Booked</span><span style="--c:var(--good-soft)">Open slot</span><span style="--c:var(--bad)">Over capacity</span></div>
    <div class="qgrid">${Array.from({ length: 8 }, (_, k) => qCard(q0 + k, true)).join("")}</div>
    <p class="small muted">${anyAssumed ? `* No target completion date, so closeout is assumed at ${S.settings.assumedMonths} months from start. ` : ""}Proposals are listed in italics but don't take a slot. Projects already in Finishing, Punchlist or Turnover don't take a slot.</p>
  </div>`;
}

function vCosts() {
  const y = S.costYear;
  const yc = S.costs.filter(c => (c.date || "").startsWith(y + "-") && (!S.costProject || c.projectId === S.costProject));
  const grid = MONTHS.map((m, i) => { const key = y + "-" + String(i + 1).padStart(2, "0"); const row = {}; let t = 0, tc = 0, td = 0; for (const c of yc.filter(c => c.date.startsWith(key))) { const v = +c.amount || 0; if (stageOf(c) === "Design") td += v; else { row[c.category] = (row[c.category] || 0) + v; tc += v; } t += v; } return { m, key, row, t, tc, td }; });
  const yt = grid.reduce((a, r) => a + r.t, 0);
  const max = Math.max(1, ...grid.map(r => r.t));
  const W = 720, H = 200, pl = 56, pb = 24, bw = (W - pl - 10) / 12;
  const ticks = [0, .25, .5, .75, 1].map(f => f * max);
  const chart = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Monthly cost totals for ${y}">
    ${ticks.map(t => { const yy = H - pb - (t / max) * (H - pb - 14); return `<line x1="${pl}" x2="${W - 6}" y1="${yy}" y2="${yy}" stroke="var(--line)"/><text x="${pl - 6}" y="${yy + 4}" text-anchor="end">${pesoS(t)}</text>`; }).join("")}
    ${grid.map((r, i) => { const k = (H - pb - 14) / max, hc = r.tc * k, hd = r.td * k, x = pl + 6 + i * bw; return `<rect x="${x}" y="${H - pb - hc}" width="${bw - 10}" height="${Math.max(hc, 0)}" fill="var(--muted)"><title>${r.m} ${y} construction: ${peso(r.tc)}</title></rect><rect x="${x}" y="${H - pb - hc - hd}" width="${bw - 10}" height="${Math.max(hd, 0)}" fill="var(--brand)"><title>${r.m} ${y} design: ${peso(r.td)}</title></rect><text x="${x + (bw - 10) / 2}" y="${H - 6}" text-anchor="middle">${r.m}</text>`; }).join("")}
  </svg>`;
  const base = S.projects.filter(p => p.status !== "Proposal" && (!S.costProject || p.id === S.costProject));
  const direct = base.reduce((a, p) => a + (+p.estCost || 0), 0);
  const pctOf = v => direct ? (v / direct * 100) : null;
  const fmtPct = v => v === null ? "–" : (v < 10 ? v.toFixed(2) : v.toFixed(1)) + "%";
  const priorSpend = S.costs.filter(c => stageOf(c) === "Construction" && (c.date || "") < y + "-01" && (!S.costProject || c.projectId === S.costProject)).reduce((a, c) => a + (+c.amount || 0), 0);
  let run = priorSpend;
  const cum = grid.map(r => (run += r.tc));
  const ytc = grid.reduce((a, r) => a + r.tc, 0), ytd = grid.reduce((a, r) => a + r.td, 0);
  const projRows = base.map(p => { const all = S.costs.filter(c => c.projectId === p.id); const pc = all.filter(c => stageOf(c) === "Construction"); const dc = +p.estCost || 0;
    const design = all.filter(c => stageOf(c) === "Design" && (c.date || "").startsWith(y + "-")).reduce((a, c) => a + (+c.amount || 0), 0);
    const months = MONTHS.map((m, i) => { const key = y + "-" + String(i + 1).padStart(2, "0"); return pc.filter(c => (c.date || "").startsWith(key)).reduce((a, c) => a + (+c.amount || 0), 0); });
    const toDate = pc.filter(c => (c.date || "") < (y + 1) + "-01").reduce((a, c) => a + (+c.amount || 0), 0);
    return { p, dc, months, toDate, design }; });
  const monthList = S.costs.filter(c => (c.date || "").startsWith(S.costMonth) && (!S.costProject || c.projectId === S.costProject)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const years = [...new Set([new Date().getFullYear(), ...S.costs.map(c => +(c.date || "").slice(0, 4)).filter(Boolean)])].sort();
  const html = `
  <div class="head"><div><h1>Costs</h1><p class="sub">${peso(yt)} spent in ${y} (design ${peso(ytd)}, construction ${peso(ytc)})${S.costProject ? " on " + esc(projName(S.costProject)) : " across all projects"}.</p></div>
  <div class="row">
    ${typeof acctPeriod === "function" ? acctPeriod() : `<select id="cy" data-local="costYear" aria-label="Year">${years.map(v => `<option ${v === y ? "selected" : ""}>${v}</option>`).join("")}</select>`}
    <select id="cp" data-local="costProject" aria-label="Project"><option value="">All projects</option>${S.projects.map(p => `<option value="${p.id}" ${p.id === S.costProject ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
    <button class="btn primary" data-a="new-cost">Log a cost</button></div></div>
<!--tab:Summary-->
  <div class="card">${yt ? `<div class="legend"><span style="--c:var(--brand)">Design stage</span><span style="--c:var(--muted)">Construction stage</span></div>` + chart : `<div class="empty">No costs logged for ${y} yet. Log materials, labor and other expenses per project to build this summary.</div>`}</div>
<!--tab:By project-->
  ${(() => { // peso cost per project per month, all stages; click a project to filter the page to it
    const list = S.projects.filter(p => p.status !== "Proposal" || S.costs.some(c => c.projectId === p.id));
    const stg = S.cbpStage || "", inStg = c => !stg || stageOf(c) === stg;
    const rows = list.map(p => { const all = S.costs.filter(c => c.projectId === p.id && inStg(c)), yr = all.filter(c => (c.date || "").startsWith(y + "-"));
      const months = MONTHS.map((m, i) => { const key = y + "-" + String(i + 1).padStart(2, "0"); return yr.filter(c => (c.date || "").startsWith(key)).reduce((a, c) => a + (+c.amount || 0), 0); });
      return { p, months, year: months.reduce((a, v) => a + v, 0), toDate: all.filter(c => (c.date || "") < (y + 1) + "-01").reduce((a, c) => a + (+c.amount || 0), 0), dc: stg === "Design" ? +p.designCost || 0 : stg === "Construction" ? +p.estCost || 0 : (+p.estCost || 0) + (+p.designCost || 0) }; })
      .filter(r => r.toDate || ["Ongoing", "Onboarded"].includes(r.p.status)).sort((a, b) => b.year - a.year || b.toDate - a.toDate);
    if (!rows.length) return "";
    const col = i => rows.reduce((a, r) => a + r.months[i], 0);
    return `<div class="card scroll"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div><h2>Monthly cost by project, ${y}</h2><p class="small muted" style="margin:4px 0 0">Everything logged per project each month${stg ? `, ${stg.toLowerCase()} stage only` : ", design and construction stage together"}. Click a project to see only its costs on this page.</p></div>
      <select id="cbp-stage" data-local="cbpStage" aria-label="Stage"><option value="">Design and construction</option><option value="Design" ${stg === "Design" ? "selected" : ""}>Design stage</option><option value="Construction" ${stg === "Construction" ? "selected" : ""}>Construction stage</option></select></div>
    <table class="cbp"><thead><tr><th>Project</th>${MONTHS.map(m => `<th class="num">${m}</th>`).join("")}<th class="num">${y}</th><th class="num">Direct cost to date</th><th class="num">Budget</th><th class="num">Of budget</th></tr></thead><tbody>
    ${rows.map(r => { const u = r.dc ? r.toDate / r.dc * 100 : null; return `<tr class="click ${S.costProject === r.p.id ? "sel" : ""}" data-a="cost-proj" data-id="${r.p.id}"><td><b>${esc(r.p.name)}</b><div class="small muted">${esc(r.p.status)}</div></td>
      ${r.months.map((v, i) => `<td class="num ${v ? "" : "muted"}">${v ? peso(v) : "–"}</td>`).join("")}<td class="num"><b>${peso(r.year)}</b></td><td class="num">${peso(r.toDate)}</td><td class="num">${r.dc ? peso(r.dc) : `<span class="muted">not set</span>`}</td>
      <td class="num ${u > 100 ? "neg" : ""}">${u === null ? "–" : Math.round(u) + "%"}</td></tr>`; }).join("")}
    </tbody><tfoot><tr><td>All projects</td>${MONTHS.map((m, i) => `<td class="num">${col(i) ? peso(col(i)) : "–"}</td>`).join("")}<td class="num">${peso(rows.reduce((a, r) => a + r.year, 0))}</td><td class="num">${peso(rows.reduce((a, r) => a + r.toDate, 0))}</td><td class="num">${peso(rows.reduce((a, r) => a + r.dc, 0))}</td><td></td></tr></tfoot></table>
    ${S.costProject ? `<p class="small" style="margin:8px 0 0">Showing only <b>${esc(projName(S.costProject))}</b> below. <a href="#" data-a="cost-proj" data-id="">Show all projects</a></p>` : ""}</div>`; })()}
<!--tab:Construction-->
  <div class="card scroll"><div><h2>Construction stage by month and category</h2><p class="small muted" style="margin:4px 0 0">% accomplishment = month construction cost ÷ construction budget × 100. Design stage costs are in their own table below. Budget base: ${direct ? peso(direct) : "not set yet (add it in each project)"}${S.costProject ? "" : " for all booked projects"}.</p></div>
  <table><thead><tr><th>Month</th>${CATS.map(c => `<th class="num">${esc(c)}</th>`).join("")}<th class="num">Construction total</th><th class="num">% Accomp.</th><th class="num">Cumulative %</th></tr></thead><tbody>
  ${grid.map((r, i) => `<tr class="click" data-a="pick-month" data-m="${r.key}"><td><b>${r.m}</b></td>${CATS.map(c => `<td class="num ${r.row[c] ? "" : "muted"}">${r.row[c] ? peso(r.row[c]) : "–"}</td>`).join("")}<td class="num"><b>${r.tc ? peso(r.tc) : "–"}</b></td><td class="num"><b>${r.tc ? fmtPct(pctOf(r.tc)) : "–"}</b></td><td class="num muted">${r.tc || cum[i] ? fmtPct(pctOf(cum[i])) : "–"}</td></tr>`).join("")}
  </tbody><tfoot><tr><td>${y}</td>${CATS.map(c => `<td class="num">${peso(grid.reduce((a, r) => a + (r.row[c] || 0), 0))}</td>`).join("")}<td class="num">${peso(ytc)}</td><td class="num">${fmtPct(pctOf(ytc))}</td><td class="num">${fmtPct(pctOf(run))}</td></tr></tfoot></table></div>
<!--tab:Design-->
  ${(() => { // design stage, by its own categories
    const dc = yc.filter(c => stageOf(c) === "Design"), cats = [...DESIGN_CATS, ...[...new Set(dc.map(c => c.category))].filter(c => !DESIGN_CATS.includes(c))];
    const g = MONTHS.map((m, i) => { const key = y + "-" + String(i + 1).padStart(2, "0"), row = {}; let t = 0; dc.filter(c => (c.date || "").startsWith(key)).forEach(c => { row[c.category] = (row[c.category] || 0) + (+c.amount || 0); t += +c.amount || 0; }); return { m, key, row, t }; });
    return `<div class="card scroll"><div><h2>Design stage by month and category</h2><p class="small muted" style="margin:4px 0 0">Design stage costs for ${y}${S.costProject ? " on " + esc(projName(S.costProject)) : ""}. They don't count toward construction % accomplishment.</p></div>
    ${dc.length ? `<table><thead><tr><th>Month</th>${cats.map(c => `<th class="num">${esc(c)}</th>`).join("")}<th class="num">Design total</th></tr></thead><tbody>
    ${g.map(r => `<tr class="click" data-a="pick-month" data-m="${r.key}"><td><b>${r.m}</b></td>${cats.map(c => `<td class="num ${r.row[c] ? "" : "muted"}">${r.row[c] ? peso(r.row[c]) : "–"}</td>`).join("")}<td class="num"><b>${r.t ? peso(r.t) : "–"}</b></td></tr>`).join("")}
    </tbody><tfoot><tr><td>${y}</td>${cats.map(c => `<td class="num">${peso(g.reduce((a, r) => a + (r.row[c] || 0), 0))}</td>`).join("")}<td class="num">${peso(ytd)}</td></tr></tfoot></table>` : `<div class="empty">No design stage costs logged for ${y}.</div>`}</div>`; })()}
<!--tab:Summary-->
  <div class="card scroll"><div><h2>Monthly % accomplishment by project</h2><p class="small muted" style="margin:4px 0 0">Each cell is that month's construction cost ÷ the project's construction budget × 100. Hover a cell to see the peso amount.</p></div>
  ${projRows.length ? `<table><thead><tr><th>Project</th><th class="num">Design cost ${y}</th><th class="num">Direct cost</th>${MONTHS.map(m => `<th class="num">${m}</th>`).join("")}<th class="num">${y}</th><th class="num">To date</th></tr></thead><tbody>
  ${projRows.map(r => `<tr><td><b class="click" data-a="edit" data-id="${r.p.id}" style="cursor:pointer">${esc(r.p.name)}</b></td><td class="num ${r.design ? "" : "muted"}">${r.design ? peso(r.design) : "–"}</td><td class="num">${r.dc ? peso(r.dc) : `<span class="muted">add</span>`}</td>
    ${r.months.map(v => { const pc = r.dc && v ? v / r.dc * 100 : null; return `<td class="pctcell ${pc ? "heat" : "muted"}" style="--h:${pc ? Math.min(60, 8 + pc * 2) : 0}%" title="${peso(v)}">${v ? (r.dc ? fmtPct(pc) : pesoS(v)) : "–"}</td>`; }).join("")}
    <td class="pctcell"><b>${r.dc ? fmtPct(r.months.reduce((a, v) => a + v, 0) / r.dc * 100) : "–"}</b></td><td class="pctcell"><b>${r.dc ? fmtPct(r.toDate / r.dc * 100) : "–"}</b><small>${peso(r.toDate)}</small></td></tr>`).join("")}
  </tbody></table>` : `<div class="empty">No booked projects yet.</div>`}</div>
<!--tab:Receipts-->
  ${(() => { // totals of costs with and without a sales invoice, by month, for the selected year and project
    const vm = MONTHS.map((m, i) => { const key = y + "-" + String(i + 1).padStart(2, "0"), rows = yc.filter(c => c.date.startsWith(key));
      const si = rows.filter(c => c.salesInvoice);
      return { m, n: si.length, siAmt: si.reduce((a, c) => a + (+c.amount || 0), 0), noSi: rows.filter(c => !c.salesInvoice).reduce((a, c) => a + (+c.amount || 0), 0), noRcpt: rows.filter(c => !c.receiptNo).length }; });
    const T = vm.reduce((a, r) => ({ n: a.n + r.n, siAmt: a.siAmt + r.siAmt, noSi: a.noSi + r.noSi, noRcpt: a.noRcpt + r.noRcpt }), { n: 0, siAmt: 0, noSi: 0, noRcpt: 0 });
    return `<div class="card scroll"><h2>Sales invoices · ${y}</h2>
      <div class="grid-tiles" style="margin:12px 0"><div class="tile hi"><span class="k">Total with sales invoice</span><span class="v">${peso(T.siAmt)}</span><span class="h">${T.n} sales invoice${T.n === 1 ? "" : "s"}</span></div>
        <div class="tile"><span class="k">Total without sales invoice</span><span class="v">${peso(T.noSi)}</span><span class="h">receipts or no document</span></div>
        <div class="tile"><span class="k">Entries without receipt no.</span><span class="v">${T.noRcpt}</span><span class="h">${T.noRcpt ? "add the receipt number" : "all recorded"}</span></div></div>
      <table><thead><tr><th>Month</th><th class="num">Sales invoices</th><th class="num">Total with sales invoice</th><th class="num">Total without</th></tr></thead><tbody>
      ${vm.map(r => `<tr><td><b>${r.m}</b></td><td class="num ${r.n ? "" : "muted"}">${r.n || "–"}</td><td class="num ${r.siAmt ? "" : "muted"}">${r.siAmt ? `<b>${peso(r.siAmt)}</b>` : "–"}</td><td class="num ${r.noSi ? "" : "muted"}">${r.noSi ? peso(r.noSi) : "–"}</td></tr>`).join("")}
      </tbody><tfoot><tr><td>${y}</td><td class="num">${T.n}</td><td class="num">${peso(T.siAmt)}</td><td class="num">${peso(T.noSi)}</td></tr></tfoot></table></div>`; })()}
<!--tab:All entries-->
  <div class="card scroll"><div class="row" style="justify-content:space-between"><h2>Entries for ${MONTHS[+S.costMonth.slice(5) - 1]} ${S.costMonth.slice(0, 4)}</h2><input type="month" id="cm" value="${S.costMonth}" data-local="costMonth" aria-label="Month"></div>
  ${monthList.length ? `<table><thead><tr><th>Date</th><th>Project</th><th>Stage</th><th>Category</th><th>Description</th><th>Receipt</th><th>Logged by</th><th class="num">Amount</th></tr></thead><tbody>${monthList.map(c => `<tr class="click" data-a="edit-cost" data-id="${c.id}"><td class="small">${fmtD(c.date)}</td><td>${esc(projName(c.projectId))}</td><td>${stageOf(c) === "Design" ? `<span class="chip">Design</span>` : `<span class="small muted">Construction</span>`}</td><td class="small">${esc(c.category)}</td><td class="small">${esc(c.description || "")}</td><td class="small">${esc(c.receiptNo || "–")}${c.salesInvoice ? ` <span class="chip Ongoing">SI</span>` : ""}</td><td class="small">${esc(nameOf(c.createdBy))}${c.paidFrom && c.paidFrom !== "company" ? `<div class="muted">${PAID[c.paidFrom]}</div>` : ""}</td><td class="num">${peso(c.amount)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No entries this month. Click a month above or log a cost.</div>`}</div>`;
  // one tab at a time instead of one long page
  const TABS = ["Summary", "By project", "Construction", "Design", "All entries", "Receipts"], tab = TABS.includes(S.costTab) ? S.costTab : "Summary";
  const parts = html.split(/<!--tab:([A-Za-z ]+)-->/); let out = parts[0];
  out += `<div class="tabs" role="tablist">${TABS.map(t => `<a href="#" role="tab" aria-selected="${t === tab}" class="${t === tab ? "on" : ""}" data-a="cost-tab" data-t="${t}">${t}</a>`).join("")}</div>`;
  for (let n = 1; n < parts.length; n += 2) if (parts[n] === tab) out += parts[n + 1];
  return out;
}

function vCollections() {
  const y = S.colYear;
  const book = S.projects.filter(p => p.status !== "Proposal");
  const rows = book.map(p => ({ p, f: fin(p) }));
  const T = rows.reduce((t, { f }) => { t.c += f.contract; t.k += f.collected; t.dc += f.designC; t.kd += f.collectedD; t.cc += f.constrC; t.kc += f.collectedC; return t; }, { c: 0, k: 0, dc: 0, kd: 0, cc: 0, kc: 0 });
  const mNow = ym(new Date());
  const thisMonth = S.collections.filter(c => (c.date || "").startsWith(mNow)).reduce((a, c) => a + (+c.amount || 0), 0);
  const months = MONTHS.map((m, i) => { const key = y + "-" + String(i + 1).padStart(2, "0");
    const inn = S.collections.filter(c => (c.date || "").startsWith(key)).reduce((a, c) => a + colCash(c), 0);
    const out = S.costs.filter(c => (c.date || "").startsWith(key)).reduce((a, c) => a + (+c.amount || 0), 0);
    return { m, key, inn, out, net: inn - out }; });
  const yi = months.reduce((a, r) => a + r.inn, 0), yo = months.reduce((a, r) => a + r.out, 0);
  const list = S.collections.filter(c => (c.date || "").startsWith(y + "-")).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const years = [...new Set([new Date().getFullYear(), ...S.collections.map(c => +(c.date || "").slice(0, 4)).filter(Boolean)])].sort();
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const pbar = (a, b) => b ? `<div class="pctrow" style="min-width:120px"><div class="bar"><i style="width:${Math.min(100, pct(a, b))}%"></i></div><span class="small" style="font-family:var(--mono)">${pct(a, b)}%</span></div>` : `<span class="muted small">no contract</span>`;
  return `
  <div class="head"><div><h1>Collections</h1><p class="sub">Every payment received from clients, and what is still to be collected.</p></div>
  <div class="row">${typeof acctPeriod === "function" ? acctPeriod() : `<select id="ky" data-local="colYear" aria-label="Year">${years.map(v => `<option ${v === y ? "selected" : ""}>${v}</option>`).join("")}</select>`}<button class="btn primary" data-a="new-col">Record a collection</button></div></div>
  <div class="grid-tiles">
    <div class="tile"><span class="k">Total contract (booked)</span><span class="v">${pesoS(T.c)}</span><span class="h">${book.length} projects</span></div>
    <div class="tile hi"><span class="k">Collected to date</span><span class="v">${pesoS(T.k)}</span><span class="h">${pct(T.k, T.c)}% of contract</span></div>
    <div class="tile"><span class="k">Balance to collect</span><span class="v">${pesoS(T.c - T.k)}</span><span class="h">Design ${pesoS(T.dc - T.kd)} · Construction ${pesoS(T.cc - T.kc)}</span></div>
    <div class="tile"><span class="k">Collected in ${MONTHS[new Date().getMonth()]}</span><span class="v">${pesoS(thisMonth)}</span><span class="h">${S.collections.filter(c => (c.date || "").startsWith(mNow)).length} payments</span></div>
  </div>
  <div class="card scroll"><h2>By project</h2>${rows.length ? `<table><thead><tr><th>Project</th><th class="num">Design contract</th><th class="num">Design collected</th><th class="num">Construction contract</th><th class="num">Construction collected</th><th class="num">Total collected</th><th class="num">Balance</th><th>Collected</th><th></th></tr></thead><tbody>
  ${rows.map(({ p, f }) => `<tr><td><b class="click" data-a="edit" data-id="${p.id}" style="cursor:pointer">${esc(p.name)}</b><div class="small muted">${esc(p.client || "")}</div></td>
    <td class="num">${f.designC ? peso(f.designC) : "–"}</td><td class="num">${f.collectedD ? peso(f.collectedD) : "–"}</td><td class="num">${f.constrC ? peso(f.constrC) : "–"}</td><td class="num">${f.collectedC ? peso(f.collectedC) : "–"}</td>
    <td class="num"><b>${f.collected ? peso(f.collected) : "–"}</b></td><td class="num ${f.receivable < 0 ? "neg" : ""}">${f.contract ? peso(f.receivable) : "–"}</td><td>${pbar(f.collected, f.contract)}</td><td><button class="btn sm" data-a="col-for" data-id="${p.id}">Add</button></td></tr>`).join("")}
  </tbody><tfoot><tr><td>Total</td><td class="num">${peso(T.dc)}</td><td class="num">${peso(T.kd)}</td><td class="num">${peso(T.cc)}</td><td class="num">${peso(T.kc)}</td><td class="num">${peso(T.k)}</td><td class="num">${peso(T.c - T.k)}</td><td>${pbar(T.k, T.c)}</td><td></td></tr></tfoot></table>` : `<div class="empty">No booked projects yet.</div>`}</div>
  <div class="two">
    <div class="card scroll"><h2>Payments received in ${y}</h2>${list.length ? `<table><thead><tr><th>Date</th><th>Project</th><th>For</th><th>Type</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody>
    ${list.map(c => `<tr class="click" data-a="edit-col" data-id="${c.id}"><td class="small">${fmtD(c.date)}</td><td>${esc(projName(c.projectId))}</td><td>${c.stage === "Design" ? `<span class="chip">Design</span>` : `<span class="small muted">Construction</span>`}</td><td class="small">${esc(c.type || "")}</td><td class="small">${esc(c.reference || "")}</td><td class="num">${peso(c.amount)}${taxNote(c)}</td></tr>`).join("")}
    </tbody></table>${(() => { const tv = list.reduce((a, c) => a + (+c.vat || 0), 0), tw = list.reduce((a, c) => a + (+c.wht || 0), 0);
      return tv || tw ? `<p class="small" style="margin:10px 0 0">${y}: VAT collected <b>${peso(tv)}</b> · 2% withheld by clients <b>${peso(tw)}</b> <span class="muted">(collect BIR Form 2307 for each)</span></p>` : ""; })()}` : `<div class="empty">No payments recorded for ${y}. Click Record a collection when a client pays.</div>`}</div>
    ${clientOwedCard()}
  </div>`;
}

/* ---------- 12% VAT and 2% withholding tax ---------- */
const VAT_RATE = 0.12, WHT_RATE = 0.02;
function taxOf(base, vat, wht) { const v = vat ? r2(base * VAT_RATE) : 0, w = wht ? r2(base * WHT_RATE) : 0; return { base: +base || 0, vat: v, wht: w, net: r2((+base || 0) + v - w) }; }
const reqDue = m => taxOf(+m.amount, m.vat, m.wht).net;          // what the client pays on a payment request
const colCash = c => r2((+c.amount || 0) + (+c.vat || 0) - (+c.wht || 0)); // cash actually received
const taxNote = c => (+c.vat || +c.wht) ? `<div class="small muted">${+c.vat ? `+ VAT ${peso(c.vat)}` : ""}${+c.vat && +c.wht ? " · " : ""}${+c.wht ? `less WTH ${peso(c.wht)}` : ""} · received ${peso(colCash(c))}</div>` : "";
/* the VAT / WTH boxes and live breakdown used on the request and collection forms */
function taxFields(pre, vat, wht, cashEditable) {
  return `<div class="f wide taxbox" data-tax="${pre}"><span class="muted" style="font-weight:600">Taxes</span>
    <div class="row" style="gap:18px;flex-wrap:wrap"><label class="small"><input type="checkbox" id="${pre}-vat" ${vat ? "checked" : ""}> Add 12% VAT</label><label class="small"><input type="checkbox" id="${pre}-wht" ${wht ? "checked" : ""}> Less 2% WTH</label>
    ${cashEditable ? `<label class="small" for="${pre}-cash" style="display:flex;align-items:center;gap:6px">Cash received (₱)<input id="${pre}-cash" type="number" min="0" step="0.01" style="width:150px"></label>` : ""}</div>
    <div class="small" id="${pre}-tx"></div></div>`;
}
function taxRefresh(pre, amtId) {
  const a = document.getElementById(amtId); if (!a) return;
  const gross = +a.value || 0, dsc = discOf(gross, discRead(pre)), vat = document.getElementById(pre + "-vat").checked, wht = document.getElementById(pre + "-wht").checked, t = taxOf(gross - dsc, vat, wht);
  const dn = document.getElementById(pre + "-dnote"); if (dn) dn.textContent = dsc ? `${peso(gross)} less ${peso(dsc)} = ${peso(gross - dsc)} before taxes` : "";
  const out = document.getElementById(pre + "-tx"), cash = document.getElementById(pre + "-cash");
  if (cash && document.activeElement !== cash) cash.value = t.base ? t.net.toFixed(2) : "";
  if (out) out.innerHTML = dsc && !vat && !wht ? `Amount due from the client: <b>${peso(t.net)}</b>` : vat || wht ? `${peso(t.base)}${vat ? ` + VAT ${peso(t.vat)}` : ""}${wht ? ` − WTH ${peso(t.wht)}` : ""} = <b>${peso(t.net)}</b> ${pre === "mr" ? "due from the client" : "received"}${wht ? `<br><span class="muted">The client withholds ${peso(t.wht)} and should give you BIR Form 2307 for it.</span>` : ""}` : `<span class="muted">No VAT or WTH. ${pre === "mr" ? "The client pays" : "Cash received"} ${peso(t.base)}.</span>`;
}
document.addEventListener("input", e => { const t = e.target, box = t.closest && t.closest("#modal") && document.querySelector("#modal [data-tax]"); if (!box) return;
  const pre = box.dataset.tax, amtId = pre === "mr" ? "mr-amt-base" : "k-amt";
  if (t.id === pre + "-cash") { // typed the cash received: work back to the amount applied to the contract
    const vat = document.getElementById(pre + "-vat").checked, wht = document.getElementById(pre + "-wht").checked;
    document.getElementById(amtId).value = r2((+t.value || 0) / (1 + (vat ? VAT_RATE : 0) - (wht ? WHT_RATE : 0))).toFixed(2); }
  taxRefresh(pre, amtId); });
document.addEventListener("change", e => { const t = e.target; if (t.id && /^(mr|k)-(vat|wht|dmode)$/.test(t.id)) { const pre = t.id.split("-")[0]; taxRefresh(pre, pre === "mr" ? "mr-amt-base" : "k-amt"); } });

function collectionForm(c) {
  c = c || { date: ymd(new Date()), type: "Downpayment", stage: "Construction", projectId: (S.projects.find(p => p.status !== "Proposal") || {}).id || "" };
  const p = S.projects.find(x => x.id === c.projectId), f = p ? fin(p) : null;
  openModal(`<h2>${c.id ? "Edit collection" : "Record a collection"}</h2>
  <form id="kf" class="fg">
    <label class="f wide" for="k-proj">Project<select id="k-proj" name="projectId" required>${S.projects.filter(x => x.status !== "Proposal").map(x => `<option value="${x.id}" ${x.id === c.projectId ? "selected" : ""}>${esc(x.name)}${x.client ? " · " + esc(x.client) : ""}</option>`).join("")}</select></label>
    <label class="f" for="k-date">Date received<input id="k-date" name="date" type="date" required value="${esc(c.date)}"></label>
    <label class="f" for="k-amt">Amount applied to contract (₱)<input id="k-amt" name="amount" type="number" min="0" step="0.01" required value="${c.amount || ""}"></label>
    <label class="f" for="k-stage">Payment for<select id="k-stage" name="stage">${["Design", "Construction"].map(x => `<option ${x === (c.stage === "Design" ? "Design" : "Construction") ? "selected" : ""}>${x}</option>`).join("")}</select></label>
    <label class="f" for="k-type">Type<select id="k-type" name="type">${PAY_TYPES.map(x => `<option ${x === c.type ? "selected" : ""}>${x}</option>`).join("")}</select></label>
    <label class="f" for="k-ref">Reference (OR, check or transfer no.)<input id="k-ref" name="reference" value="${esc(c.reference)}"></label>
    <label class="f" for="k-mode">Paid via<select id="k-mode" name="mode">${["Bank transfer", "Check", "Cash", "GCash", "Other"].map(x => `<option ${x === c.mode ? "selected" : ""}>${x}</option>`).join("")}</select></label>
    <label class="f wide" for="k-notes">Notes<input id="k-notes" name="notes" placeholder="e.g. 2nd progress billing, 40% accomplishment" value="${esc(c.notes)}"></label>
    ${taxFields("k", c.vatOn != null ? c.vatOn : +c.vat > 0, c.whtOn != null ? c.whtOn : +c.wht > 0, true)}
    ${c.milestoneId ? `<input type="hidden" name="milestoneId" value="${esc(c.milestoneId)}">` : ""}
    ${c.payingFor ? (() => { const m = c.payingFor, paid = reqPaidBase(m); return `<p class="small wide" style="margin:0">Payment for <b>${esc(m.label)}</b>: ${peso(m.amount)} before VAT${paid ? `, ${peso(paid)} already paid` : ""}. Enter what the client actually sent; if it's less, the rest stays requested as a balance.</p>`; })() : ""}
  </form>
  ${f && f.contract ? `<p class="small muted">${esc(p.name)}: collected ${peso(f.collected)} of ${peso(f.contract)}. Balance ${peso(f.receivable)}.</p>` : ""}
  <div class="row end"><div>${c.id ? `<button class="btn danger" data-a="del-col" data-id="${c.id}">Delete entry</button>` : ""}</div>
  <div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="save-col" data-id="${c.id || ""}">Save</button></div></div>`);
  taxRefresh("k", "k-amt");
}

function vProfit() {
  const list = S.projects.filter(p => ["Onboarded", "Ongoing", "On Hold", "Completed", "Terminated", "Proposal"].includes(p.status));
  const order = { Ongoing: 0, Onboarded: 1, "On Hold": 2, Proposal: 3, Completed: 4, Terminated: 5 };
  list.sort((a, b) => order[a.status] - order[b.status]);
  const book = list.filter(p => p.status !== "Proposal");
  const z = { dc: 0, cc: 0, db: 0, dp: 0, cp: 0, c: 0, e: 0, a: 0, da: 0, col: 0, p: 0, r: 0, ap: 0 };
  const T = book.reduce((t, p) => { const f = fin(p); t.dc += f.designC; t.cc += f.constrC; t.db += f.designBasis; t.dp += f.designProfit; t.cp += f.constrProfit; t.c += f.contract; t.e += f.est; t.a += f.actual; t.da += f.designActual; t.col += f.collected; if (f.ok) { t.p += f.profit; t.pc += f.contract; t.pn++; } if (f.est > 0) t.r += f.running; if (p.status === "Completed" || p.status === "Terminated") { t.ap += f.actualProfit; t.apc += f.contract; t.app += f.profit; t.n++; } return t; }, { ...z, apc: 0, app: 0, n: 0, pc: 0, pn: 0 });
  const pipe = list.filter(p => p.status === "Proposal" && fin(p).projOk).reduce((a, p) => a + fin(p).projected, 0);
  const pm = (a, b) => b ? Math.round(a / b * 100) + "%" : "–";
  const sign = v => v < 0 ? "neg" : "pos";
  const used = (p, f) => { if (!f.est) return `<span class="muted small">no budget set</span>`; const u = f.spent / f.est * 100, pr = derive(p).progress;
    return `<div class="ubar" title="Logged ${Math.round(u)}% of the budget at ${pr}% progress"><div class="bar"><i style="width:${Math.min(100, u)}%;background:${u > 100 ? "var(--bad)" : u > pr + 10 ? "var(--warn)" : "var(--brand)"}"></i></div><s style="left:${Math.min(100, pr)}%"></s></div><span class="small muted">${Math.round(u)}% of budget · ${pr}% done</span>`; };
  const bk = book.filter(p => fin(p).ok), done = bk.filter(p => p.status === "Completed" || p.status === "Terminated");
  const sum = (arr, k) => arr.reduce((a, p) => a + (fin(p)[k] || 0), 0);
  const D = { c: sum(bk, "designC"), cost: sum(bk, "designActual"), p: sum(bk, "designProfit") }, C = { c: sum(bk, "constrC"), cost: sum(bk, "actual"), p: sum(bk, "constrProfit") };
  const P = sum(bk, "profit"), PC = sum(bk, "contract"), DP = sum(done, "profit"), DC = sum(done, "contract");
  const cs = k => book.reduce((a, p) => a + fin(p).cash[k], 0), CASH = { d: cs("d"), c: cs("c"), t: cs("t") };
  const COL = { d: sum(book, "collectedD"), c: sum(book, "collectedC") };
  const cpFunds = book.filter(p => fin(p).costPlus), FUNDS = cpFunds.reduce((a, p) => a + fin(p).cash.funds, 0);
  return `
  <div class="head"><div><h1>Profit</h1><p class="sub">Direct cost is everything logged on a project. Profit = contract less logged direct cost, shown for the design stage and the construction stage separately. For projects still running it is profit to date, and it goes down as more costs are logged; it is final once the project is completed. Budgets are optional and only used to watch spending.</p></div></div>
  <div class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2>Profit from collections</h2><span class="small muted">what was collected less what was logged as direct cost${cpFunds.length ? ". Cost plus projects: only the PM fee counts; the client's funds for the work don't" : ""}</span></div>
    <div class="grid-tiles" style="margin:10px 0 0">
      <div class="tile hi"><span class="k">Total</span><span class="v ${CASH.t < 0 ? "neg" : ""}">${pesoS(CASH.t)}</span><span class="h">${cpFunds.length ? "cost plus client funds excluded" : `${pesoS(COL.d + COL.c)} collected less ${pesoS(T.a + T.da)} logged`}</span></div>
      <div class="tile"><span class="k">Design stage</span><span class="v ${CASH.d < 0 ? "neg" : ""}">${pesoS(CASH.d)}</span><span class="h">${pesoS(COL.d)} collected less ${pesoS(T.da)} logged</span></div>
      <div class="tile"><span class="k">Construction stage</span><span class="v ${CASH.c < 0 ? "neg" : ""}">${pesoS(CASH.c)}</span><span class="h">${cpFunds.length ? `lump sum collections less costs, plus PM fees collected${FUNDS > 0 ? ` · ${pesoS(FUNDS)} cost plus client funds not counted` : ""}` : `${pesoS(COL.c)} collected less ${pesoS(T.a)} logged`}</span></div>
    </div></div>
  <h3 class="sec">Profit on contract</h3>
  <div class="grid-tiles">
    <div class="tile"><span class="k">Total contract (booked)</span><span class="v">${pesoS(T.c)}</span><span class="h">Design ${pesoS(T.dc)} · Construction ${pesoS(T.cc)}</span></div>
    <div class="tile hi"><span class="k">Profit to date</span><span class="v ${P < 0 ? "neg" : ""}">${bk.length ? pesoS(P) : "–"}</span><span class="h">${bk.length ? pm(P, PC) + " margin · " + pesoS(T.a + T.da) + " logged direct cost" : "add contract amounts to compute"}</span></div>
    <div class="tile"><span class="k">Design stage profit</span><span class="v ${D.p < 0 ? "neg" : ""}">${D.c || D.cost ? pesoS(D.p) : "–"}</span><span class="h">${pesoS(D.c)} contracts less ${pesoS(D.cost)} logged · ${pm(D.p, D.c)}</span></div>
    <div class="tile"><span class="k">Construction stage profit</span><span class="v ${C.p < 0 ? "neg" : ""}">${C.c || C.cost ? pesoS(C.p) : "–"}</span><span class="h">${pesoS(C.c)} contracts less ${pesoS(C.cost)} logged · ${pm(C.p, C.c)}</span></div>
    <div class="tile"><span class="k">Completed projects</span><span class="v ${DP < 0 ? "neg" : ""}">${done.length ? pesoS(DP) : "–"}</span><span class="h">${done.length ? `final profit on ${done.length} project${done.length > 1 ? "s" : ""} · ${pm(DP, DC)} margin` : "shows once a project is completed"}</span></div>
    <div class="tile"><span class="k">Pipeline profit</span><span class="v">${pipe ? pesoS(pipe) : "–"}</span><span class="h">if proposals sign and stay on budget</span></div>
  </div>
  ${(() => { // one table per stage, then the project totals
    const fin_ = p => p.status === "Completed" || p.status === "Terminated";
    const tag = p => `<b>${esc(p.name)}</b><div class="row" style="gap:6px;margin-top:3px">${chip(p.status)}${p.status === "Proposal" ? "" : `<span class="small muted">${fin_(p) ? "final" : "to date"}</span>`}</div>`;
    const money = (v, show = true) => show ? peso(v) : "–";
    const cls = (v, show = true) => show ? sign(v) : "";
    const foot = (label, cells) => `<tfoot><tr><td>${label}</td>${cells.map(c => `<td class="num">${c}</td>`).join("")}</tr></tfoot>`;
    // design stage
    const dRows = list.filter(p => { const f = fin(p); return f.designC || f.designActual || f.collectedD; });
    const dT = dRows.filter(p => p.status !== "Proposal").reduce((t, p) => { const f = fin(p); t.c += f.designC; t.col += f.collectedD; t.cost += f.designActual; t.p += f.designProfit; t.cash += f.cash.d; return t; }, { c: 0, col: 0, cost: 0, p: 0, cash: 0 });
    const design = `<div class="card scroll"><h2>Design stage</h2>${dRows.length ? `<table><thead><tr><th>Project</th><th class="num">Design contract</th><th class="num">Collected</th><th class="num">Direct cost</th><th class="num">Profit on contract</th><th class="num">Profit from collections</th><th class="num">Margin</th></tr></thead><tbody>
      ${dRows.map(p => { const f = fin(p), prop = p.status === "Proposal", cpInc = f.costPlus && !f.designC;
        return `<tr class="click" data-a="edit" data-id="${p.id}"><td>${tag(p)}</td><td class="num">${f.designC ? peso(f.designC) : cpInc ? `<span class="small muted">in cost plus</span>` : "–"}</td><td class="num">${f.collectedD ? peso(f.collectedD) : "–"}</td><td class="num">${f.designActual ? peso(f.designActual) : "–"}</td>
        <td class="num ${cls(f.designProfit, !prop && !cpInc)}">${prop ? (f.designC ? `<span class="muted">${peso(f.designC - f.designBudget)}</span><div class="small muted">if on budget</div>` : "–") : cpInc ? `<span class="small muted">billed as a direct cost</span>` : peso(f.designProfit)}</td>
        <td class="num ${cls(f.cash.d, !prop && !cpInc)}"><b>${prop || cpInc ? "–" : peso(f.cash.d)}</b></td><td class="num small">${prop || cpInc || !f.designC ? "–" : pm(f.designProfit, f.designC)}</td></tr>`; }).join("")}</tbody>
      ${foot("Design total", [peso(dT.c), peso(dT.col), peso(dT.cost), peso(dT.p), peso(dT.cash), pm(dT.p, dT.c)])}</table>` : `<div class="empty">No design contracts or design costs yet.</div>`}</div>`;
    // construction stage
    const cRows = list.filter(p => { const f = fin(p); return f.constrC || f.actual || f.collectedC || f.costPlus; });
    const cT = cRows.filter(p => p.status !== "Proposal").reduce((t, p) => { const f = fin(p); t.c += f.costPlus ? 0 : f.constrC; t.col += f.collectedC; t.cost += f.actual; t.p += f.constrProfit; t.cash += f.cash.c; t.funds += f.costPlus ? f.cash.funds : 0; return t; }, { c: 0, col: 0, cost: 0, p: 0, cash: 0, funds: 0 });
    const constr = `<div class="card scroll"><h2>Construction stage</h2>${cRows.length ? `<table><thead><tr><th>Project</th><th class="num">Construction contract</th><th class="num">Collected</th><th class="num">Direct cost</th><th class="num">Profit on contract</th><th class="num">Profit from collections</th><th class="num">Margin</th><th>Budget used vs progress</th></tr></thead><tbody>
      ${cRows.map(p => { const f = fin(p), prop = p.status === "Proposal";
        return `<tr class="click" data-a="edit" data-id="${p.id}"><td>${tag(p)}</td><td class="num">${f.costPlus ? `<span class="small muted">cost plus · PM fee ${f.feePct}%</span>` : f.constrC ? peso(f.constrC) : "–"}</td><td class="num">${f.collectedC ? peso(f.collectedC) : "–"}</td><td class="num">${f.actual ? peso(f.actual) : "–"}</td>
        <td class="num ${cls(f.constrProfit, !prop)}">${prop ? (f.projOk ? `<span class="muted">${peso(f.est ? (f.costPlus ? f.est * f.feePct / 100 : f.constrC - f.est) : 0)}</span><div class="small muted">if on budget</div>` : "–") : peso(f.constrProfit)}${f.costPlus && !prop ? `<div class="small muted">PM fee earned</div>` : ""}</td>
        <td class="num ${cls(f.cash.c, !prop)}"><b>${prop ? "–" : peso(f.cash.c)}</b>${f.costPlus && !prop && f.cash.funds ? `<div class="small muted">client funds ${f.cash.funds < 0 ? "short" : "on hand"} ${pesoS(Math.abs(f.cash.funds))}, not profit</div>` : ""}</td>
        <td class="num small">${prop ? "–" : f.costPlus ? (f.actual ? pm(f.constrProfit, f.actual + f.constrProfit) : "–") : f.constrC ? pm(f.constrProfit, f.constrC) : "–"}</td><td style="min-width:170px">${prop ? "" : used(p, f)}</td></tr>`; }).join("")}</tbody>
      ${foot("Construction total", [peso(cT.c), peso(cT.col), peso(cT.cost), peso(cT.p), peso(cT.cash), pm(cT.p, cT.c), ""])}</table>
      ${cT.funds ? `<p class="small muted" style="margin:8px 0 0">Cost plus client funds ${cT.funds < 0 ? "short" : "on hand"}: ${peso(Math.abs(cT.funds))}. Not counted as profit.</p>` : ""}` : `<div class="empty">No construction contracts or costs yet.</div>`}
      <p class="small muted">The budget bar compares logged cost with the project's budget: the dark tick marks % progress, the bar turns amber when spending runs more than 10 points ahead of progress, and red when it goes over the budget. Cost plus projects: profit on contract is the PM fee earned on the costs logged so far.</p></div>`;
    // totals per project
    const tRows = list.filter(p => p.status !== "Proposal");
    const total = `<div class="card scroll"><h2>Total by project</h2>${tRows.length ? `<table><thead><tr><th>Project</th><th class="num">Total contract</th><th class="num">Collected</th><th class="num">Direct cost</th><th class="num">Profit on contract</th><th class="num">Profit from collections</th><th class="num">Margin</th></tr></thead><tbody>
      ${tRows.map(p => { const f = fin(p); return `<tr class="click" data-a="edit" data-id="${p.id}"><td>${tag(p)}</td><td class="num">${f.contract ? peso(f.contract) : "–"}${f.designC && f.constrC ? `<div class="small muted">D ${pesoS(f.designC)} · C ${pesoS(f.constrC)}</div>` : ""}</td><td class="num">${f.collected ? peso(f.collected) : "–"}</td><td class="num">${f.spent ? peso(f.spent) : "–"}</td>
        <td class="num ${cls(f.profit, f.ok)}"><b>${f.ok ? peso(f.profit) : "–"}</b></td><td class="num ${cls(f.cash.t, !!(f.collected || f.spent))}"><b>${f.collected || f.spent ? peso(f.cash.t) : "–"}</b></td><td class="num small">${f.margin == null ? "–" : Math.round(f.margin * 100) + "%"}</td></tr>`; }).join("")}</tbody>
      ${foot("Booked total", [peso(T.c), peso(COL.d + COL.c), peso(T.a + T.da), peso(P), peso(CASH.t), pm(P, PC)])}</table>` : `<div class="empty">No booked projects yet.</div>`}</div>`;
    return design + constr + total; })()}`;
}

/* ---------- discounts (update-024): an amount or a percentage, shown to the client only when given ---------- */
function discOf(gross, d) { if (!d || !(+d.value > 0)) return 0; const v = +d.value; return Math.round(Math.min(+gross || 0, d.mode === "pct" ? (+gross || 0) * v / 100 : v) * 100) / 100; }
function discLabel(d) { return d && d.mode === "pct" ? `Less: Discount (${+d.value}%)` : "Less: Discount"; }
function discFields(pre, d, label) { return `<label class="f" for="${pre}-disc">${label || "Discount, optional"}<span class="row" style="gap:6px;flex-wrap:nowrap"><input id="${pre}-disc" type="number" min="0" step="0.01" value="${d && +d.value > 0 ? +d.value : ""}" placeholder="0" style="flex:1;min-width:0"><select id="${pre}-dmode" aria-label="Discount in pesos or percent" style="width:auto"><option value="amt" ${!d || d.mode !== "pct" ? "selected" : ""}>₱</option><option value="pct" ${d && d.mode === "pct" ? "selected" : ""}>%</option></select></span><span class="small muted" id="${pre}-dnote"></span></label>`; }
function discRead(pre) { const e = document.getElementById(pre + "-disc"); if (!e) return undefined; const v = +e.value || 0; return v > 0 ? { mode: (document.getElementById(pre + "-dmode") || {}).value === "pct" ? "pct" : "amt", value: v } : null; }
// Discounts given on payment requests and progress billings come off that contract's balance.
function billDisc(pid, stage) {
  const ms = (S.milestones || []).filter(m => m.project_id === pid && m.status !== "scheduled" && (m.stage === "Design") === (stage === "Design")).reduce((a, m) => a + (+m.discount || 0), 0);
  const bs = (S.billings || []).filter(b => b.project_id === pid && b.status !== "draft" && (b.basis === "Design") === (stage === "Design")).reduce((a, b) => a + (+b.discount || 0), 0);
  return Math.round((ms + bs) * 100) / 100;
}

/* ---------- e-signature helpers (see esign.js) ---------- */
var BILL_PAD = null, PUB_PAD = null;
function safeSig(u) { return typeof u === "string" && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(u) ? u : ""; }
function sigImg(u, cls) { const s = safeSig(u); return s ? `<img class="esig ${cls || ""}" src="${s}" alt="Signature">` : ""; }
function ownerSigImg() { return sigImg(S.ownerSig); }
function fmtDT(iso) { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); }

/* ---------- modals ---------- */
function openModal(html) { document.getElementById("modal").innerHTML = html; document.getElementById("overlay").classList.add("on"); const f = document.querySelector("#modal input, #modal select"); if (f) f.focus(); }
function closeModal() { document.getElementById("overlay").classList.remove("on"); }

function projectForm(p) {
  p = p || { status: "Onboarded", onboardDate: ymd(new Date()), progress: 0 };
  const opt = (arr, v) => arr.map(x => `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("");
  openModal(`<h2>${p.id ? "Edit project" : "Add client / project"}</h2>
  <form id="pf" class="fg">
    <label class="f wide" for="f-name">Project name<input id="f-name" name="name" required value="${esc(p.name)}"></label>
    <label class="f" for="f-client">Client<input id="f-client" name="client" value="${esc(p.client)}"></label>
    <label class="f" for="f-contact">Contact (phone or email)<input id="f-contact" name="contact" value="${esc(p.contact)}"></label>
    <label class="f wide" for="f-scope">Scope<input id="f-scope" name="scope" placeholder="e.g. 145 sqm two storey residential" value="${esc(p.scope)}"></label>
    <label class="f wide" for="f-loc">Location<input id="f-loc" name="location" value="${esc(p.location)}"></label>
    <label class="f" for="f-status">Status<select id="f-status" name="status">${opt(STATUSES, p.status)}</select></label>
    <label class="f" for="f-onb">Onboarded<input id="f-onb" name="onboardDate" type="date" value="${esc(p.onboardDate)}"></label>
    <label class="f" for="f-start">Start date (design or works)<input id="f-start" name="startDate" type="date" value="${esc(p.startDate)}"></label>
    <label class="f" for="f-mob">Site mobilization<input id="f-mob" name="mobilizationDate" type="date" value="${esc(p.mobilizationDate)}"></label>
    <label class="f" for="f-end">Target completion<input id="f-end" name="endDate" type="date" value="${esc(p.endDate)}"></label>
    <div class="sec">Project cost</div>
    ${(() => { const f0 = fin(p), cp = p.contractType === "cost_plus"; return `<label class="f" for="f-ctype">Construction contract type<select id="f-ctype" name="contractType"><option value="lump_sum" ${cp ? "" : "selected"}>Lump sum (fixed contract price)</option><option value="cost_plus" ${cp ? "selected" : ""}>Cost plus (direct cost + PM fee)</option></select></label>
    <label class="f cp-only" for="f-fee" ${cp ? "" : "hidden"}>Project management fee (% of direct cost)<input id="f-fee" name="feePct" type="number" min="0" max="100" step="0.01" value="${p.feePct || ""}" placeholder="e.g. 10"></label>
    <label class="f cp-only" for="f-feebill" ${cp ? "" : "hidden"}>PM fee billing<select id="f-feebill" name="feeBilling"><option value="closeout" ${p.feeBilling === "monthly" ? "" : "selected"}>At project close out</option><option value="monthly" ${p.feeBilling === "monthly" ? "selected" : ""}>Monthly, with the month's costs</option></select></label>
    <label class="f" for="f-dcon">Design contract cost (₱)<input id="f-dcon" name="designContract" type="number" min="0" step="0.01" value="${(+p.designContract || 0) + (+p.designDiscount || 0) || ""}"></label>
    <label class="f" for="f-ddisc">Design discount, optional (₱)<input id="f-ddisc" name="designDiscount" type="number" min="0" step="0.01" value="${+p.designDiscount || ""}" placeholder="0"></label>
    <label class="f ls-only" for="f-ccon" ${cp ? "hidden" : ""}>Construction contract cost (₱)<input id="f-ccon" name="constructionContract" type="number" min="0" step="0.01" value="${cp ? "" : (+p.constructionContract || 0) + (+p.constructionDiscount || 0) || ""}"></label>
    <label class="f ls-only" for="f-cdisc" ${cp ? "hidden" : ""}>Construction discount, optional (₱)<input id="f-cdisc" name="constructionDiscount" type="number" min="0" step="0.01" value="${cp ? "" : +p.constructionDiscount || ""}" placeholder="0"></label>
    <p class="small muted cp-only wide" ${cp ? "" : "hidden"} style="margin:0">Cost plus: the client pays every construction cost you log, plus the PM fee. Enter the estimated direct cost below as the client's budget; the construction contract is computed as budget + fee. Clients see every construction cost under <b>Project Costs</b>.</p>`; })()}
    <label class="f" for="f-dcost">Design budget, optional (₱)<input id="f-dcost" name="designCost" type="number" min="0" step="0.01" value="${p.designCost || ""}" placeholder="${p.id && stageCost(p.id, "Design") ? "Actual so far " + peso(stageCost(p.id, "Design")) : ""}"></label>
    <label class="f" for="f-est">Construction budget, estimated direct cost (₱)<input id="f-est" name="estCost" type="number" min="0" step="0.01" value="${p.estCost || ""}"></label>
    ${p.id ? `<div class="f" style="font-size:13px"><span class="muted" style="font-weight:600">Collected so far</span><b style="font:700 18px var(--display)">${peso(fin(p).collected)}</b><button type="button" class="btn sm" data-a="col-for" data-id="${p.id}">Record a collection</button></div>` : ""}
    <div class="calc" id="f-calc"></div>
    <div class="sec">Phases and items <span class="small muted" style="font-weight:400;text-transform:none;letter-spacing:0">rename, add or reorder phases; click ▸ to open a phase's checklist items. The small boxes are weights.</span> <button type="button" class="btn sm" data-a="w-reset" style="float:right">Default weights</button></div>
    <div class="phform" id="phform">${(PFD = pfDraft(p), "")}</div>
    <label class="f wide" for="f-notes">Notes<textarea id="f-notes" name="notes" rows="3">${esc(p.notes)}</textarea></label>
  </form>
  ${p.id ? `<p class="small muted">Actual cost logged: design ${peso(stageCost(p.id, "Design"))}, construction ${peso(stageCost(p.id, "Construction"))}, across ${S.costs.filter(c => c.projectId === p.id).length} entries.</p>` : ""}
  <div class="row end"><div class="row">${p.id ? `<button class="btn danger" data-a="del-project" data-id="${p.id}">Delete project</button><button class="btn" data-a="cost-for" data-id="${p.id}">Log a cost for this project</button>` : ""}</div>
  <div class="row">${p.id && typeof pvEnter === "function" ? `<button class="btn" data-a="pv-enter" data-id="${p.id}" style="margin-right:auto">View as client</button>` : ""}<button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="save-project" data-id="${p.id || ""}">Save</button></div></div>`);
  updateCalc(); renderPhForm();
}
function updateCalc() {
  const box = document.getElementById("f-calc"); if (!box) return;
  const dd = +(document.getElementById("f-ddisc") || {}).value || 0, cdd = +(document.getElementById("f-cdisc") || {}).value || 0;
  const dc = Math.max(0, (+document.getElementById("f-dcon").value || 0) - dd), cc = Math.max(0, (+document.getElementById("f-ccon").value || 0) - (document.getElementById("f-cdisc") && !document.getElementById("f-cdisc").closest("[hidden]") ? cdd : 0)), c = dc + cc, e = +document.getElementById("f-est").value || 0, db = +document.getElementById("f-dcost").value || 0, pr = c - e - db;
  box.innerHTML = `<div><span>Total contract cost${dd || cdd ? ", after discount" : ""}</span><b>${peso(c)}</b><span>Design ${pesoS(dc)} · Construction ${pesoS(cc)}</span></div><div><span>Budget</span><b>${peso(e + db)}</b><span>direct cost = whatever you log</span></div><div><span>Profit if on budget</span>${c && e ? `<b class="${pr < 0 ? "neg" : "pos"}">${peso(pr)}</b><span>${Math.round(pr / c * 100)}% of contract</span>` : `<b class="muted">–</b><span>shows once contract and budget are entered</span>`}</div>`;
}

function receiptFields(c, pre) {
  return `<label class="f" for="${pre}-rno">Receipt / invoice no.<input id="${pre}-rno" name="receiptNo" placeholder="e.g. SI 004512 or OR 1123" value="${esc(c.receiptNo || "")}"></label>
    <label class="checkrow f" for="${pre}-si" style="align-self:end"><input type="checkbox" id="${pre}-si" name="salesInvoice" ${c.salesInvoice ? "checked" : ""}> Sales invoice issued</label>`;
}
function costForm(c) {
  if (!c) { const pid = S.costProject || (S.projects.find(p => p.status === "Ongoing") || S.projects.find(p => p.status !== "Proposal") || {}).id || ""; const pp = S.projects.find(p => p.id === pid) || {};
    const st = ["Design", "Permitting"].includes(derive(pp).phase) ? "Design" : "Construction"; c = { date: ymd(new Date()), stage: st, category: st === "Design" ? DESIGN_CATS[0] : CATS[0], projectId: pid }; }
  const st0 = stageOf(c), cats0 = st0 === "Design" ? DESIGN_CATS : CATS;
  openModal(`<h2>${c.id ? "Edit cost entry" : "Log a cost"}</h2>
  <form id="cf" class="fg">
    <label class="f wide" for="c-proj">Project<select id="c-proj" name="projectId" required>${S.projects.filter(p => p.status !== "Proposal").map(p => `<option value="${p.id}" ${p.id === c.projectId ? "selected" : ""}>${esc(p.name)}${p.client ? " · " + esc(p.client) : ""}</option>`).join("")}</select></label>
    <label class="f" for="c-date">Date<input id="c-date" name="date" type="date" required value="${esc(c.date)}"></label>
    <label class="f" for="c-paid">Paid from<select id="c-paid" name="paidFrom">${[["company", "Company"], ["petty_cash", "Petty cash"], ["out_of_pocket", "Out of pocket"], ["client", "Paid by client (LDM reimburses)"]].map(([v, t]) => `<option value="${v}" ${v === (c.paidFrom || "company") ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <label class="f" for="c-stage">Stage<select id="c-stage" name="stage">${STAGES.map(x => `<option ${x === st0 ? "selected" : ""}>${x}</option>`).join("")}</select></label>
    <label class="f" for="c-cat">Category<select id="c-cat" name="category">${(cats0.includes(c.category) ? cats0 : [c.category, ...cats0]).map(x => `<option ${x === c.category ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
    <label class="f" for="c-amt">Amount (₱)<input id="c-amt" name="amount" type="number" min="0" step="0.01" required value="${c.amount || ""}"></label>
    ${receiptFields(c, "c")}
    <label class="f wide" for="c-desc">Description<input id="c-desc" name="description" placeholder="${st0 === "Design" ? "e.g. architect fee, soil test, blueprint printing" : "e.g. 200 bags cement, week 3 payroll"}" value="${esc(c.description)}"></label>
  </form>
  <div class="row end"><div>${c.id ? `<button class="btn danger" data-a="del-cost" data-id="${c.id}">Delete entry</button>` : ""}</div>
  <div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="save-cost" data-id="${c.id || ""}">Save</button></div></div>`);
}

/* ---------- data ---------- */
function toast(m) { const t = document.getElementById("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), 2600); }

/* ---------- events ---------- */
document.addEventListener("click", async ev => {
  if (Date.now() - lastDrag < 300) return;
  const el = ev.target.closest("[data-a]"); if (!el) { if (ev.target.id === "overlay") closeModal(); return; }
  const a = el.dataset.a, id = el.dataset.id;
  if (el.tagName === "A") ev.preventDefault();
  if (a === "new-project") projectForm();
  else if (a === "edit") { if (ROLE !== "owner") return; projectForm(S.projects.find(p => p.id === id)); }
  else if (a === "new-cost") { if (!S.projects.some(p => p.status !== "Proposal")) { toast("Add a project first."); return; } costForm(); }
  else if (a === "edit-cost") costForm(S.costs.find(c => c.id === id));
  else if (a === "cost-for") { const pp = S.projects.find(p => p.id === id) || {}; const st = ["Design", "Permitting"].includes(derive(pp).phase) ? "Design" : "Construction"; costForm({ date: ymd(new Date()), stage: st, category: st === "Design" ? DESIGN_CATS[0] : CATS[0], projectId: id }); }
  else if (a === "close") closeModal();
  else if (a === "map-zin" || a === "map-zout") { const v = S.mapView || fitView(); S.mapView = { ...v, w: Math.max(0.02 * SC, Math.min(8 * SC, v.w * (a === "map-zin" ? 0.6 : 1.6))) }; render(); }
  else if (a === "map-fit") { S.mapView = null; render(); }
  else if (a === "pin-set") { S.pinFor = id; render(); }
  else if (a === "pin-cancel") { S.pinFor = ""; render(); }
  else if (a === "pick-month") { S.costMonth = el.dataset.m; S.costTab = "All entries"; render(); }
  else if (a === "cost-tab") { S.costTab = el.dataset.t; render(); }
  else if (a === "save-project") {
    const f = document.getElementById("pf"); if (!f.reportValidity()) return;
    const d = formData("pf"); ["designContract", "constructionContract", "designCost", "estCost", "feePct", "designDiscount", "constructionDiscount"].forEach(k => d[k] = d[k] === "" || d[k] === undefined ? 0 : +d[k]);
    { const prev0 = S.projects.find(p => p.id === id) || {}; d.hadDiscount = !!(+prev0.designDiscount || +prev0.constructionDiscount); }
    // the typed contract is before discount; what is stored (and billed, collected and counted as profit) is after discount
    d.designDiscount = Math.min(Math.max(0, d.designDiscount), d.designContract); d.designContract = Math.round((d.designContract - d.designDiscount) * 100) / 100;
    if (d.contractType === "cost_plus") { d.constructionContract = Math.round(d.estCost * (1 + d.feePct / 100) * 100) / 100; d.constructionDiscount = 0; }
    else { d.feePct = 0; d.constructionDiscount = Math.min(Math.max(0, d.constructionDiscount), d.constructionContract); d.constructionContract = Math.round((d.constructionContract - d.constructionDiscount) * 100) / 100; }
    d.contract = d.designContract + d.constructionContract;
    readPhForm(); const out = pfOut();
    const pp = out.pp, na = out.na;
    d.phasePlan = out.plan; d.phaseWeights = out.weights;
    if (d.status === "Completed") applicable({ phasesNA: na, phasePlan: out.plan }).forEach(ph => { pp[ph] = 100; itemsOf({ phasePlan: out.plan }, ph).forEach(it => pp[ph + "/" + it.id] = 100); });
    d.phaseProgress = pp; d.phasesNA = na; Object.assign(d, derive(d));
    const prev = S.projects.find(p => p.id === id) || {}; Object.keys(prev).forEach(k => { if (!(k in d) && k !== "id") d[k] = prev[k]; });
    const pid = id || newId("p"); d.updatedAt = new Date().toISOString();
    el.disabled = true; if (await write("projects/" + pid, d)) { closeModal(); toast("Project saved"); } el.disabled = false;
  }
  else if (a === "save-cost") {
    const f = document.getElementById("cf"); if (!f.reportValidity()) return;
    const d = formData("cf"); d.amount = +d.amount || 0;
    el.disabled = true; if (await write("costs/" + (id || newId("c")), d)) { closeModal(); toast("Cost saved"); if (d.date) { S.costMonth = d.date.slice(0, 7); S.costYear = +d.date.slice(0, 4); } } el.disabled = false;
  }
  else if (a === "new-col") { if (!S.projects.some(p => p.status !== "Proposal")) { toast("Add a project first."); return; } collectionForm(); }
  else if (a === "edit-col") collectionForm(S.collections.find(c => c.id === id));
  else if (a === "col-for") collectionForm({ projectId: id, date: ymd(new Date()), type: "Downpayment", stage: "Construction" });
  else if (a === "save-col") {
    const f = document.getElementById("kf"); if (!f.reportValidity()) return;
    const d = formData("kf"); d.amount = +d.amount || 0;
    const tx = taxOf(d.amount, document.getElementById("k-vat").checked, document.getElementById("k-wht").checked); d.vat = tx.vat; d.wht = tx.wht;
    el.disabled = true; if (await write("collections/" + (id || newId("k")), d)) { closeModal(); toast("Collection recorded"); if (d.date) S.colYear = +d.date.slice(0, 4); if (typeof markPayingPaid === "function") await markPayingPaid(S.lastColLinked); } el.disabled = false;
  }
  else if (a === "del-project" || a === "del-cost" || a === "del-col") {
    if (!el.dataset.armed) { el.dataset.armed = "1"; el.textContent = "Click again to delete"; setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.textContent = a === "del-project" ? "Delete project" : "Delete entry"; } }, 4000); return; }
    if (await write(({ "del-project": "projects/", "del-cost": "costs/", "del-col": "collections/" })[a] + id, null, true)) { closeModal(); toast("Deleted"); }
  }
});
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("dcard")) { e.preventDefault(); e.target.click(); } });
document.addEventListener("input", e => { const t = e.target;
  if (t.dataset.php) { t.style.setProperty("--v", t.value + "%"); const v = document.getElementById(t.id + "-v"); if (v) v.textContent = t.value + "%"; }
  if (t.dataset.fp) document.getElementById("fn-" + t.dataset.fp).value = t.value;
  if (t.dataset.fn) document.getElementById("fp-" + t.dataset.fn).value = t.value;
  if (t.dataset.fa) t.closest(".r").classList.toggle("na", !t.checked);
  if (t.id === "c-stage") { const cats = t.value === "Design" ? DESIGN_CATS : CATS; document.getElementById("c-cat").innerHTML = cats.map(x => `<option>${esc(x)}</option>`).join(""); document.getElementById("c-desc").placeholder = t.value === "Design" ? "e.g. architect fee, soil test, blueprint printing" : "e.g. 200 bags cement, week 3 payroll"; }
  if (t.id === "f-dcost" || t.id === "f-dcon" || t.id === "f-ccon" || t.id === "f-est" || t.id === "f-ddisc" || t.id === "f-cdisc") updateCalc();
});
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.dataset.local) { const k = t.dataset.local; S[k] = (k === "costYear" || k === "colYear" || k === "dur") ? (+t.value || S[k]) : t.value; render(); }
  if (t.dataset.php || t.dataset.ipp || t.dataset.ipc) {
    const [pid, ph, item] = (t.dataset.php || t.dataset.ipp || t.dataset.ipc).split("|"); const p = S.projects.find(x => x.id === pid); if (!p) return;
    const d0 = derive(p), ids = allPhaseIds(p); const pp = p.phaseProgress ? { ...p.phaseProgress } : Object.fromEntries(ids.map((x, i) => [x, i < ids.indexOf(d0.phase) ? 100 : 0]));
    const val = t.dataset.ipc ? (t.checked ? 100 : 0) : +t.value;
    if (item) pp[ph + "/" + item] = val; else pp[ph] = val;
    if (item) pp[ph] = phasePct({ ...p, phaseProgress: pp }, ph); // keep the phase figure in step with its items
    const d = { ...p, phaseProgress: pp, updatedAt: new Date().toISOString() }; delete d.id; Object.assign(d, derive(d));
    const what = item ? ((itemsOf(p, ph).find(x => x.id === item) || {}).name || "Item") : phaseName(p, ph);
    if (await write("projects/" + pid, d)) { toast((() => { const q2 = S.projects.find(x => x.id === pid) || p, cs = currentStage(q2); return `${what} set to ${val}%. ${cs.name} is ${cs.pct}% done.`; })()); if (typeof schOnProgress === "function") schOnProgress(pid, ph, item, val); } return; }
  if (t.dataset.set) { const v = Math.max(t.dataset.set === "releaseMonths" ? 0 : 1, +t.value || 0); if (v !== +S.settings[t.dataset.set]) { S.settings = { ...S.settings, [t.dataset.set]: v }; render(); await write("settings/main", S.settings); } }
});


document.addEventListener("change", e => { if (e.target.id === "f-ctype") { const cp = e.target.value === "cost_plus"; document.querySelectorAll("#pf .cp-only").forEach(x => x.hidden = !cp); document.querySelectorAll("#pf .ls-only").forEach(x => x.hidden = cp); } });

/* project form: weights */
function readWeights() {
  const phases = {}, stages = {}; let custom = false;
  document.querySelectorAll("#pf [data-pw]").forEach(e => { const v = Math.max(0, +e.value || 0); phases[e.dataset.pw] = v; if (v !== PHASE_W[e.dataset.pw]) custom = true; });
  document.querySelectorAll("#pf [data-sw]").forEach(e => { const v = Math.max(0, +e.value || 0); stages[e.dataset.sw] = v; if (v !== STAGE_W[e.dataset.sw]) custom = true; });
  return custom ? { phases, stages } : null;
}
function weightTotals() {
  const form = document.getElementById("pf"); if (!form) return;
  JOURNEY.forEach(s => {
    const ids = PFD ? (PFD.order[s.name] || []).filter(id => !PFD.na.has(id)) : s.phases;
    const out = form.querySelector(`[data-swt="${CSS.escape(s.name)}"]`); if (!out || ids.length < 2) { if (out) out.textContent = ""; return; }
    const t = ids.reduce((a, ph) => { const e = form.querySelector(`[data-pw="${CSS.escape(ph)}"]`); return a + (e ? +e.value || 0 : 0); }, 0);
    out.textContent = `phase weights total ${t}${t === 100 ? "" : " (scaled to 100)"}`;
  });
  const st = [...form.querySelectorAll("[data-sw]")].reduce((a, e) => a + (+e.value || 0), 0), sec = form.querySelector('[data-a="w-reset"]');
  if (sec) sec.title = `Stage weights total ${st}`;
}
document.addEventListener("input", e => { if (e.target.closest && e.target.closest("#pf [data-pw], #pf [data-sw]")) { weightTotals(); if (typeof updateCalc === "function") updateCalc(); } });
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest('[data-a="w-reset"]'); if (!b) return; e.preventDefault();
  document.querySelectorAll("#pf [data-pw]").forEach(x => x.value = PHASE_W[x.dataset.pw] ?? 5); document.querySelectorAll("#pf [data-sw]").forEach(x => x.value = STAGE_W[x.dataset.sw]); weightTotals(); if (typeof updateCalc === "function") updateCalc(); });

document.addEventListener("click", e => { const b = e.target.closest && e.target.closest('[data-a="ph-open"]'); if (!b) return; e.preventDefault(); S.openPh = S.openPh || {}; S.openPh[b.dataset.k] = b.getAttribute("aria-expanded") !== "true"; render(); });

/* ---------- project form: phases and checklist items editor ---------- */
let PFD = null;
function pfDraft(p) {
  const isNew = !p.id, plan = p.phasePlan || (isNew ? defaultPlan() : {});
  const order = {}; planOf({ phasePlan: plan }).forEach(s => order[s.name] = s.ids.slice());
  const d0 = derive(p), ids = Object.values(order).flat();
  const pp = p.phaseProgress ? { ...p.phaseProgress } : Object.fromEntries(ids.map((x, i) => [x, i < ids.indexOf(d0.phase) ? 100 : 0]));
  const pw = {}, sw = {};
  ids.forEach(id => pw[id] = wPhase(p, id)); JOURNEY.forEach(s => sw[s.name] = wStage(p, s.name));
  return { order, names: { ...(plan.names || {}) }, items: JSON.parse(JSON.stringify(plan.items || {})), pp, na: new Set(p.phasesNA || []), pw, sw, open: new Set(), seq: Date.now() % 100000, costWeights: !!plan.costWeights };
}
function renderPhForm() {
  const box = document.getElementById("phform"); if (!box || !PFD) return;
  const F = PFD, num = (attr, key, val, label, extra = "") => `<input type="number" min="0" max="100" step="1" ${attr}="${esc(key)}" value="${val}" aria-label="${esc(label)}" ${extra}>`;
  box.innerHTML = (F.costWeights ? `<p class="small" style="margin:0 0 8px;color:var(--accent)">Construction weights come from the costs you entered in the construction schedule. Change a cost there and the weights update.</p>` : "") + JOURNEY.map(st => { const ids = F.order[st.name] || [];
    return `<div class="pfs"><div class="phfh"><span>${esc(st.name)}</span><label class="small fwl">Stage weight ${num("data-sw", st.name, F.sw[st.name], st.name + " weight in overall progress")}</label><span class="small muted fwt" data-swt="${esc(st.name)}"></span></div>
    ${ids.map((id, k) => { const its = F.items[id] || [], na = F.na.has(id), open = F.open.has(id), nm = F.names[id] || id, v = its.length ? Math.round(wAvg(its.map(it => ({ w: +it.w || 0, v: +F.pp[id + "/" + it.id] || 0 })))) : (+F.pp[id] || 0);
      return `<div class="pfr ${na ? "na" : ""}">
        <button type="button" class="phfold" data-a="pf-open" data-ph="${esc(id)}" aria-expanded="${open}" aria-label="Show checklist items for ${esc(nm)}">${open ? "▾" : "▸"}</button>
        <input class="pfname" data-pn="${esc(id)}" value="${esc(nm)}" aria-label="Phase name">
        ${ids.length > 1 ? `<label class="fwbox">wt ${num("data-pw", id, F.pw[id] ?? 5, nm + " weight", 'class="fw"')}</label>` : `<span></span>`}
        ${its.length ? `<div class="bar" style="height:8px"><i style="width:${v}%"></i></div><span class="pfv">${v}%<small>from items</small></span>`
          : `<input type="range" min="0" max="100" step="5" value="${v}" data-pfr="${esc(id)}" aria-label="${esc(nm)} progress"><input type="number" min="0" max="100" value="${v}" data-pfn="${esc(id)}" aria-label="${esc(nm)} percent">`}
        <label class="small"><input type="checkbox" data-pfa="${esc(id)}" ${na ? "" : "checked"}> Applies</label>
        <span class="pfctl"><button type="button" class="btn sm" data-a="pf-mv" data-ph="${esc(id)}" data-d="-1" ${k === 0 ? "disabled" : ""} aria-label="Move ${esc(nm)} up">↑</button><button type="button" class="btn sm" data-a="pf-mv" data-ph="${esc(id)}" data-d="1" ${k === ids.length - 1 ? "disabled" : ""} aria-label="Move ${esc(nm)} down">↓</button><button type="button" class="btn sm" data-a="pf-rm" data-ph="${esc(id)}" aria-label="Remove ${esc(nm)}">✕</button></span>
      </div>
      ${open ? `<div class="pfitems">${its.map(it => { const iv = +F.pp[id + "/" + it.id] || 0;
        return `<div class="pfit"><input type="checkbox" data-pic="${esc(id + "/" + it.id)}" ${iv >= 100 ? "checked" : ""} aria-label="${esc(it.name)} done"><input class="pfname" data-pin="${esc(id + "/" + it.id)}" value="${esc(it.name)}" aria-label="Item name"><label class="fwbox">wt ${num("data-piw", id + "/" + it.id, +it.w || 0, it.name + " weight", 'class="fw"')}</label>
          <input type="range" min="0" max="100" step="5" value="${iv}" data-pir="${esc(id + "/" + it.id)}" aria-label="${esc(it.name)} progress"><b>${iv}%</b><button type="button" class="btn sm" data-a="pf-irm" data-ph="${esc(id)}" data-it="${esc(it.id)}" aria-label="Remove ${esc(it.name)}">✕</button></div>`; }).join("")}
        <div class="row" style="gap:8px;padding:4px 0"><button type="button" class="btn sm" data-a="pf-iadd" data-ph="${esc(id)}">+ Add item</button>${!its.length && DEFAULT_ITEMS[id] ? `<button type="button" class="btn sm" data-a="pf-istd" data-ph="${esc(id)}">Add standard items</button>` : ""}
          <span class="small muted">${its.length ? `Items total ${its.reduce((a, x) => a + (+x.w || 0), 0)}${its.reduce((a, x) => a + (+x.w || 0), 0) === 100 ? "" : " (scaled to 100)"} · the phase % is worked out from its items` : "No items: this phase uses its own slider."}</span></div></div>` : ""}`; }).join("")}
    <div style="padding:4px 0 10px"><button type="button" class="btn sm" data-a="pf-add" data-st="${esc(st.name)}">+ Add phase to ${esc(st.name)}</button></div></div>`; }).join("");
  weightTotals();
}
function readPhForm() {
  const F = PFD, f = document.getElementById("phform"); if (!F || !f) return;
  f.querySelectorAll("[data-pn]").forEach(e => { const id = e.dataset.pn, v = e.value.trim(); if (v && v !== id) F.names[id] = v; else delete F.names[id]; });
  f.querySelectorAll("[data-pw]").forEach(e => F.pw[e.dataset.pw] = Math.max(0, +e.value || 0));
  f.querySelectorAll("[data-sw]").forEach(e => F.sw[e.dataset.sw] = Math.max(0, +e.value || 0));
  f.querySelectorAll("[data-pfn]").forEach(e => F.pp[e.dataset.pfn] = Math.max(0, Math.min(100, +e.value || 0)));
  f.querySelectorAll("[data-pfa]").forEach(e => { if (e.checked) F.na.delete(e.dataset.pfa); else F.na.add(e.dataset.pfa); });
  f.querySelectorAll("[data-pin]").forEach(e => { const [ph, iid] = e.dataset.pin.split("/"); const it = (F.items[ph] || []).find(x => x.id === iid); if (it) it.name = e.value.trim() || it.name; });
  f.querySelectorAll("[data-piw]").forEach(e => { const [ph, iid] = e.dataset.piw.split("/"); const it = (F.items[ph] || []).find(x => x.id === iid); if (it) it.w = Math.max(0, +e.value || 0); });
  f.querySelectorAll("[data-pir]").forEach(e => F.pp[e.dataset.pir] = Math.max(0, Math.min(100, +e.value || 0)));
}
function pfOut() {
  const F = PFD, ids = Object.values(F.order).flat();
  const stdOrder = JOURNEY.every(s => JSON.stringify(F.order[s.name]) === JSON.stringify(s.phases));
  const items = {}; ids.forEach(id => { if ((F.items[id] || []).length) items[id] = F.items[id]; });
  const names = {}; ids.forEach(id => { if (F.names[id]) names[id] = F.names[id]; });
  const plan = (!stdOrder || Object.keys(items).length || Object.keys(names).length) ? { ...(stdOrder ? {} : { order: F.order }), ...(Object.keys(names).length ? { names } : {}), ...(Object.keys(items).length ? { items } : {}), ...(F.costWeights ? { costWeights: true } : {}) } : null;
  const pp = {}; ids.forEach(id => { (F.items[id] || []).forEach(it => pp[id + "/" + it.id] = +F.pp[id + "/" + it.id] || 0); pp[id] = (F.items[id] || []).length ? Math.round(wAvg(F.items[id].map(it => ({ w: +it.w || 0, v: +F.pp[id + "/" + it.id] || 0 })))) : (+F.pp[id] || 0); });
  const custom = ids.some(id => F.pw[id] !== PHASE_W[id]) || JOURNEY.some(s => F.sw[s.name] !== STAGE_W[s.name]);
  const weights = custom ? { phases: Object.fromEntries(ids.map(id => [id, F.pw[id] ?? 5])), stages: { ...F.sw } } : null;
  return { plan, pp, na: ids.filter(id => F.na.has(id)), weights };
}
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("#phform [data-a]"); if (!b || !PFD) return;
  const a = b.dataset.a, F = PFD, ph = b.dataset.ph; if (!/^pf-/.test(a)) return;
  e.preventDefault(); e.stopPropagation(); readPhForm();
  const stOf = id => Object.keys(F.order).find(k => F.order[k].includes(id));
  if (a === "pf-open") { F.open.has(ph) ? F.open.delete(ph) : F.open.add(ph); }
  else if (a === "pf-mv") { const l = F.order[stOf(ph)], i = l.indexOf(ph), j = i + +b.dataset.d; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; }
  else if (a === "pf-rm") { const nm = F.names[ph] || ph; if (!confirm(`Remove the phase "${nm}" from this project? Its progress and items are removed too. Untick "Applies" instead if you only want to leave it out for now.`)) return;
    const l = F.order[stOf(ph)]; l.splice(l.indexOf(ph), 1); delete F.items[ph]; delete F.names[ph]; F.na.delete(ph); }
  else if (a === "pf-add") { const id = "x" + (F.seq++).toString(36) + Math.random().toString(36).slice(2, 5); F.order[b.dataset.st].push(id); F.names[id] = "New phase"; F.pw[id] = 5; F.pp[id] = 0; F.open.add(id);
    setTimeout(() => { const inp = document.querySelector(`#phform [data-pn="${id}"]`); if (inp) { inp.focus(); inp.select(); } }, 0); }
  else if (a === "pf-iadd" || a === "pf-istd") { const l = F.items[ph] = F.items[ph] || [], start = +F.pp[ph] || 0;
    const add = a === "pf-istd" ? standardItems(ph).map(x => ({ ...x, id: "i" + (F.seq++).toString(36) })) : [{ id: "i" + (F.seq++).toString(36), name: "New item", w: l.length ? Math.round(l.reduce((s, x) => s + (+x.w || 0), 0) / l.length) : 100 }];
    if (!l.length) add.forEach(x => F.pp[ph + "/" + x.id] = start); // first items start at the phase's current %, so progress doesn't jump
    l.push(...add); F.open.add(ph);
    if (a === "pf-iadd") setTimeout(() => { const all = document.querySelectorAll(`#phform [data-pin^="${ph}/"]`); const inp = all[all.length - 1]; if (inp) { inp.focus(); inp.select(); } }, 0); }
  else if (a === "pf-irm") { const l = F.items[ph] || [], k = l.findIndex(x => x.id === b.dataset.it); if (k >= 0) { delete F.pp[ph + "/" + l[k].id]; l.splice(k, 1); } if (!l.length) delete F.items[ph]; }
  renderPhForm();
}, true);
document.addEventListener("input", e => {
  const t = e.target; if (!t.closest || !t.closest("#phform") || !PFD) return;
  if (t.dataset.pfr != null) { const n = document.querySelector(`#phform [data-pfn="${CSS.escape(t.dataset.pfr)}"]`); if (n) n.value = t.value; }
  if (t.dataset.pfn != null) { const r = document.querySelector(`#phform [data-pfr="${CSS.escape(t.dataset.pfn)}"]`); if (r) r.value = t.value; }
  if (t.dataset.pir != null) { const b = t.nextElementSibling; if (b) b.textContent = t.value + "%"; const c = t.parentElement.querySelector("[data-pic]"); if (c) c.checked = +t.value >= 100; }
  if (t.dataset.pir != null || t.dataset.piw != null) { readPhForm(); const ph = (t.dataset.pir || t.dataset.piw).split("/")[0], l = PFD.items[ph] || [];
    const v = Math.round(wAvg(l.map(it => ({ w: +it.w || 0, v: +PFD.pp[ph + "/" + it.id] || 0 })))), row = [...document.querySelectorAll("#phform [data-pn]")].find(x => x.dataset.pn === ph);
    if (row) { const r = row.closest(".pfr"); const bar = r.querySelector(".bar i"), pv = r.querySelector(".pfv"); if (bar) bar.style.width = v + "%"; if (pv) pv.firstChild.textContent = v + "%"; } }
});
document.addEventListener("change", e => { const t = e.target; if (!t.closest || !t.closest("#phform") || !PFD) return;
  if (t.dataset.pic != null) { const r = t.parentElement.querySelector("[data-pir]"); if (r) { r.value = t.checked ? 100 : 0; r.dispatchEvent(new Event("input", { bubbles: true })); } }
  if (t.dataset.pfa != null) { readPhForm(); t.closest(".pfr").classList.toggle("na", !t.checked); } });

document.addEventListener("click", e => { const el = e.target.closest && e.target.closest("[data-a=cost-proj]"); if (!el) return; e.preventDefault();
  S.costProject = S.costProject === el.dataset.id ? "" : el.dataset.id; render(); });

/* LDM Portal: cost plus ledger.
   For cost plus projects the client pays every construction cost plus a project management fee.
   Clients see every construction cost here (read only, from cost_plus_ledger()); the owner sees the same statement. */

function ledgerFor(pid) {
  const L = (S.ledger || []).find(x => x.project_id === pid); if (!L) return null;
  const p = S.projects.find(x => x.id === pid) || { id: pid, name: projName(pid) };
  const costs = (L.costs || []).map(c => ({ ...c, category: catName(c.category), amount: +c.amount || 0 }));
  const k = (+L.fee_pct || 0) / 100, total = costs.reduce((a, c) => a + c.amount, 0);
  const byClient = costs.filter(c => c.by_client).reduce((a, c) => a + c.amount, 0), ldm = total - byClient;
  const pays = S.collections.filter(c => c.projectId === pid && c.stage !== "Design"), paid = pays.reduce((a, c) => a + c.amount, 0);
  const noFee = costs.filter(c => NO_FEE_CATS.includes(c.category)).reduce((a, c) => a + c.amount, 0), base = total - noFee;
  return { p, costs, k, monthly: L.fee_billing === "monthly", feePct: +L.fee_pct || 0, budget: +L.budget || 0, total, noFee, base, byClient, ldm, fee: Math.round(base * k * 100) / 100, pays, paid, bal: ldm - paid };
}

function vLedger() {
  const list = S.ledger || [];
  if (S.ledgerErr && IS("owner")) return `<div class="head"><h1>Cost plus ledger</h1></div><div class="card"><p style="margin-top:0"><b>The cost list couldn't be loaded from the database.</b></p><p class="small">Supabase says: <code>${esc(S.ledgerErr)}</code></p><p class="small">This usually means <b>update-009.sql</b> and <b>update-010.sql</b> haven't been run yet in the Supabase SQL Editor. Run both (009 first), then reload this page. Clients can't see Project Costs until this works.</p></div>`;
  if (!list.length) return `<div class="head"><h1>${IS("owner") ? "Cost plus ledger" : "Project costs"}</h1></div><div class="empty">No cost plus projects yet.${IS("owner") ? " Set a project's construction contract type to Cost plus in Projects & Phases." : ""}</div>`;
  if (!list.some(x => x.project_id === S.ledgerPid)) S.ledgerPid = list[0].project_id;
  const L = ledgerFor(S.ledgerPid), owner = IS("owner");
  const cats = [...new Set(L.costs.map(c => c.category))].sort(), cat = cats.includes(S.ledgerCat) ? S.ledgerCat : "";
  const shown = L.costs.filter(c => !cat || c.category === cat);
  const byCat = cats.map(c => { const r = L.costs.filter(x => x.category === c); return { c, n: r.length, amt: r.reduce((a, x) => a + x.amount, 0) }; }).sort((a, b) => b.amt - a.amt);
  const months = [...new Set(shown.map(c => c.date.slice(0, 7)))].sort().reverse();
  const mName = m => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1).toLocaleDateString("en-PH", { month: "long", year: "numeric" });
  const tile = (label, v, sub, cls) => `<div class="tile ${cls || ""}"><span class="k">${label}</span><span class="v">${peso(v)}</span>${sub ? `<span class="h">${sub}</span>` : ""}</div>`;
  const you = owner ? "Client" : "You";
  return `
  <div class="head no-print"><div><h1>${owner ? "Cost plus ledger" : "Project costs"}</h1><p class="small muted" style="margin:4px 0 0">Every construction cost on this project, plus the ${L.feePct}% project management fee. Permit fees are passed through at cost, with no PM fee.</p></div>
    <div class="row">${list.length > 1 ? `<select id="lg-pid" aria-label="Project">${list.map(x => `<option value="${x.project_id}" ${x.project_id === S.ledgerPid ? "selected" : ""}>${esc(projName(x.project_id))}</option>`).join("")}</select>` : ""}
    <button class="btn primary" data-a="print">Download statement</button></div></div>
  ${owner ? (() => { const warn = [];
      if (!L.feePct) warn.push(`This project's PM fee is <b>0%</b>, so no fee is computed. Set the fee % when you edit the project in <a href="#phases">Projects &amp; Phases</a>.`);
      else if (L.total && !L.base) warn.push(`Every cost logged so far is a permit fee, which carries no PM fee.`);
      const f = typeof fin === "function" && L.p.id ? fin(L.p) : null, hidden = f && f.designC ? S.costs.filter(c => c.projectId === L.p.id && c.stage === "Design") : [];
      if (hidden.length) warn.push(`${hidden.length} Design stage cost${hidden.length === 1 ? "" : "s"} (${peso(hidden.reduce((a, c) => a + c.amount, 0))}) ${hidden.length === 1 ? "isn't" : "aren't"} included here because this project has a separate design contract. If ${hidden.length === 1 ? "it is a construction cost, edit it" : "they are construction costs, edit them"} in Monthly Costs and set the stage to Construction.`);
      return warn.length ? `<div class="card no-print lg-warn">${warn.map(w => `<p>${w}</p>`).join("")}</div>` : ""; })() : ""}
  <div class="lg-print"><img src="logo.png" alt="LDM Construction"><div><b>STATEMENT OF PROJECT COSTS</b><span>${esc(L.p.name)}${L.p.client ? " · " + esc(L.p.client) : ""}</span><span>As of ${fmtD(ymd(new Date()))}</span></div></div>
  <div class="grid-tiles lg-tiles">
    ${tile("Direct cost to date", L.total, `${L.costs.length} item${L.costs.length === 1 ? "" : "s"}`)}
    ${tile(`PM fee (${L.feePct}%)`, L.fee, `${L.noFee ? "Excludes permit fees · " : ""}${L.monthly ? "Billed monthly" : "Billed at close out"}`)}
    ${tile("Total project cost to date", L.total + L.fee, "Direct cost + PM fee", "hi")}
    ${tile(`Paid directly by ${you.toLowerCase()}`, L.byClient, "Costs settled with suppliers")}
    ${tile("Payments to LDM", L.paid, `${L.pays.length} payment${L.pays.length === 1 ? "" : "s"}`)}
  </div>
  <div class="two lg-grid">
    <div class="card"><h2>Statement</h2><table class="bsum lg-sum"><tbody>
      <tr><td>Direct costs paid by LDM</td><td class="num">${peso(L.ldm)}</td></tr>
      <tr><td>Less payments received</td><td class="num">(${peso(L.paid)})</td></tr>
      <tr class="due"><td>${L.bal >= 0 ? "Direct cost balance due" : "Advance on hand (unused funds)"}</td><td class="num">${peso(Math.abs(L.bal))}</td></tr>
      <tr><td>PM fee to date (${L.feePct}% of ${peso(L.base)}${L.noFee ? `; permit fees of ${peso(L.noFee)} excluded` : ""})${L.monthly ? ", billed monthly" : ", due at close out"}</td><td class="num">${peso(L.fee)}</td></tr>
      <tr class="due"><td>${L.bal + L.fee >= 0 ? "Total if settled today" : "Advance remaining after the PM fee"}</td><td class="num">${peso(Math.abs(L.bal + L.fee))}</td></tr></tbody></table>
      ${L.budget ? (() => { const pct = Math.round(L.total / L.budget * 100); return `<div class="lg-budget"><div class="row" style="justify-content:space-between"><span class="small"><b>Estimated budget</b> ${peso(L.budget)}</span><span class="small ${pct > 100 ? "neg" : "muted"}">${pct}% used · ${L.total > L.budget ? peso(L.total - L.budget) + " over" : peso(L.budget - L.total) + " left"}</span></div><div class="dbar"><i style="width:${Math.min(100, pct)}%;${pct > 100 ? "background:var(--bad)" : ""}"></i></div></div>`; })() : ""}
    </div>
    <div class="card"><h2>By category</h2>${byCat.length ? `<table><tbody>${byCat.map(r => `<tr><td><a href="#" data-a="lg-cat" data-c="${esc(r.c)}">${esc(r.c)}</a> <span class="small muted">${r.n}${NO_FEE_CATS.includes(r.c) ? " · no PM fee" : ""}</span></td><td style="width:40%"><div class="dbar" style="margin:0"><i style="width:${L.total ? r.amt / L.total * 100 : 0}%"></i></div></td><td class="num">${peso(r.amt)}</td><td class="num small muted">${L.total ? Math.round(r.amt / L.total * 100) : 0}%</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No costs logged yet.</div>`}</div>
  </div>
  <div class="card"><div class="row" style="justify-content:space-between"><h2>All costs${cat ? ` · ${esc(cat)}` : ""}</h2><div class="row no-print">${cat ? `<button class="btn sm" data-a="lg-cat" data-c="">Show all categories</button>` : ""}</div></div>
    ${months.length ? months.map(m => { const rows = shown.filter(c => c.date.slice(0, 7) === m), sub = rows.reduce((a, c) => a + c.amount, 0);
      const feeSub = rows.filter(c => !NO_FEE_CATS.includes(c.category)).reduce((a, c) => a + c.amount, 0), mFee = Math.round(feeSub * L.k * 100) / 100;
      return `<div class="lg-month"><div class="lg-mh"><b>${mName(m)}</b><span>${rows.length} item${rows.length === 1 ? "" : "s"} · <b>${peso(sub)}</b>${L.monthly && !cat ? ` · PM fee ${L.feePct}% <b>${peso(mFee)}</b> · month total <b>${peso(Math.round((sub + mFee) * 100) / 100)}</b>` : ""}</span></div>
      <table class="lg-t"><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Paid by</th><th class="num">Amount</th></tr></thead><tbody>
      ${rows.map(c => `<tr><td class="small">${fmtD(c.date)}</td><td class="small">${esc(c.category)}${NO_FEE_CATS.includes(c.category) ? ` <span class="small muted">· no PM fee</span>` : ""}</td><td>${esc(c.description || "—")}</td><td class="small">${c.by_client ? `<span class="chip Proposal">${you}</span>` : "LDM"}</td><td class="num">${peso(c.amount)}</td></tr>`).join("")}</tbody></table></div>`; }).join("")
    : `<div class="empty">No costs ${cat ? "in this category" : "logged yet"}.</div>`}
    ${shown.length ? `<p class="small" style="text-align:right;margin:10px 0 0">${cat ? esc(cat) + " total" : "Total direct cost"} <b>${peso(shown.reduce((a, c) => a + c.amount, 0))}</b></p>` : ""}
  </div>
  ${owner ? `<p class="small muted no-print">The client sees this same page under Project Costs. Log costs in Monthly Costs as usual (stage Construction); costs the client paid directly use "Paid from: client". ${L.monthly ? "This project bills the PM fee monthly: each month shows its fee and month total; send them as one off payment requests in Billing & Payments." : "Bill the PM fee at close out with a one off payment request in Billing & Payments."} Change this in the project's PM fee billing setting.</p>` : ""}`;
}

document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("[data-a=lg-cat]"); if (!el) return;
  e.preventDefault(); S.ledgerCat = el.dataset.c; render();
});
document.addEventListener("change", e => { if (e.target.id === "lg-pid") { S.ledgerPid = e.target.value; S.ledgerCat = ""; render(); } });

/* ================================================================
   Accounting: one menu group, one period picker shared by every accounting page,
   the Accounting Overview and the Taxes page (BIR Form 2307 tracking, update-022).
   ================================================================ */
S.acctMonth = S.acctMonth || ym(new Date());

/* ---------- menu: one Accounting group, in the order money moves ---------- */
{
  const keep = NAV.owner.filter(e => !["costs", "petty", "ledger", "billing", "collections", "profit"].includes(e[0]) && !(e[0] === "#" && ["Costs", "Billing & Finance"].includes(e[1])));
  const acct = [["#", "Accounting"], ["acct", "Accounting Overview"], ["billing", "Billing & Payments"], ["collections", "Collections"], ["costs", "Costs"], ["petty", "Petty Cash"],
    ["payroll", "Payroll"], ["profit", "Profit"], ["ledger", "Cost Plus Ledger"], ["taxes", "Taxes"]];
  const at = keep.findIndex(e => e[0] === "#" && e[1] === "Settings");
  NAV.owner = [...keep.slice(0, at), ...acct, ...keep.slice(at)];
}

/* ---------- shared period ---------- */
function acctPeriod() {
  const [y, m] = S.acctMonth.split("-").map(Number), now = new Date().getFullYear();
  const years = [...new Set([now - 2, now - 1, now, y, ...S.costs.map(c => +(c.date || "").slice(0, 4)).filter(Boolean), ...S.collections.map(c => +(c.date || "").slice(0, 4)).filter(Boolean)])].sort();
  return `<span class="row pp" style="gap:6px"><select id="ap-m" aria-label="Month">${MONTHS.map((n, i) => `<option value="${i + 1}" ${i + 1 === m ? "selected" : ""}>${n}</option>`).join("")}</select><select id="ap-y" aria-label="Year">${years.map(v => `<option ${v === y ? "selected" : ""}>${v}</option>`).join("")}</select></span>`;
}
document.addEventListener("change", e => {
  if (e.target.id !== "ap-m" && e.target.id !== "ap-y") return;
  const m = +document.getElementById("ap-m").value, y = +document.getElementById("ap-y").value;
  S.acctMonth = `${y}-${String(m).padStart(2, "0")}`; render();
});
// keep the older per page controls (costs year, entries month, collections year) in step with the shared period
let ACCT_SEEN = { costMonth: S.costMonth, costYear: S.costYear, colYear: S.colYear, acct: S.acctMonth };
function acctSync() {
  if (S.acctMonth !== ACCT_SEEN.acct) { /* picker moved */ }
  else if (S.costMonth !== ACCT_SEEN.costMonth) S.acctMonth = S.costMonth;
  else if (S.costYear !== ACCT_SEEN.costYear) S.acctMonth = S.costYear + S.acctMonth.slice(4);
  else if (S.colYear !== ACCT_SEEN.colYear) S.acctMonth = S.colYear + S.acctMonth.slice(4);
  S.costMonth = S.acctMonth; S.costYear = +S.acctMonth.slice(0, 4); S.colYear = +S.acctMonth.slice(0, 4);
  ACCT_SEEN = { costMonth: S.costMonth, costYear: S.costYear, colYear: S.colYear, acct: S.acctMonth };
}

/* ---------- money helpers ---------- */
const inMonth = (d, m) => (d || "").startsWith(m);
const cashOutCosts = c => c.paidFrom !== "client";   // costs the client paid directly never left LDM's account
// Cost plus: what the client sends for the works (and what is spent from it) is the client's fund, kept apart from LDM's own money.
// Same rule as the project figures: construction stage money, or all of it when the project has no design contract.
function cpFundProject(id) { const p = S.projects.find(x => x.id === id); return p && p.contractType === "cost_plus" ? p : null; }
function isFundCol(c) { const p = cpFundProject(c.projectId); return !!p && (!(+p.designContract) || c.stage !== "Design"); }
function isFundCost(c) { const p = cpFundProject(c.projectId); return !!p && (!(+p.designContract) || stageOf(c) !== "Design"); }
function acctMonthFigures(m) {
  const mc = S.collections.filter(c => inMonth(c.date, m)), mk = S.costs.filter(c => inMonth(c.date, m) && cashOutCosts(c));
  const cin = mc.filter(c => !isFundCol(c)).reduce((a, c) => a + colCash(c), 0), cpIn = mc.filter(isFundCol).reduce((a, c) => a + colCash(c), 0);
  const costs = mk.filter(c => !isFundCost(c)).reduce((a, c) => a + (+c.amount || 0), 0), cpOut = mk.filter(isFundCost).reduce((a, c) => a + (+c.amount || 0), 0);
  const fee = S.costs.filter(c => inMonth(c.date, m) && isFundCost(c) && !NO_FEE_CATS.includes(c.category)).reduce((a, c) => a + (+c.amount || 0) * (+cpFundProject(c.projectId).feePct || 0) / 100, 0);
  const pay = typeof payMonthTotals === "function" ? payMonthTotals(m) : null;
  return { cin, cpIn, costs, cpOut, fee, payroll: pay ? pay.cost : 0, out: costs + (pay ? pay.cost : 0), pay };
}

/* ---------- Accounting Overview ---------- */
function vAcct() {
  const m = S.acctMonth, y = m.slice(0, 4), mName = MONTHS[+m.slice(5) - 1], f = acctMonthFigures(m);
  const yearMonths = MONTHS.map((n, i) => { const k = `${y}-${String(i + 1).padStart(2, "0")}`, x = acctMonthFigures(k); return { n, k, cin: x.cin, out: x.out, cpIn: x.cpIn, cpOut: x.cpOut, fee: x.fee }; });
  const yin = yearMonths.reduce((a, r) => a + r.cin, 0), yout = yearMonths.reduce((a, r) => a + r.out, 0);
  const book = S.projects.filter(p => p.status !== "Proposal"), F = book.map(p => fin(p));
  const cashProfit = F.reduce((a, x) => a + (x.cash ? x.cash.t : 0), 0), payAll = typeof payCostSince === "function" ? payCostSince("") : 0;
  // to collect
  const req = S.milestones.filter(x => x.status === "requested"), reqAmt = req.reduce((a, x) => a + reqBal(x), 0);
  const over = req.filter(x => x.due_date && parseD(x.due_date) < today()).reduce((a, x) => a + reqBal(x), 0);
  const bills = S.billings.filter(b => b.status === "sent"), billAmt = bills.reduce((a, b) => a + (+b.amount_due || 0), 0);
  const balance = F.reduce((a, x) => a + Math.max(0, x.costPlus ? 0 : x.receivable), 0);
  // we owe
  const payUn = typeof payUnpaid === "function" ? payUnpaid() : 0, oop = pettyTotals().oop, funds = F.reduce((a, x) => a + (x.costPlus && x.cash ? Math.max(0, x.cash.funds) : 0), 0);
  // taxes
  const mc = S.collections.filter(c => inMonth(c.date, m)), vat = mc.reduce((a, c) => a + (+c.vat || 0), 0), wht = mc.reduce((a, c) => a + (+c.wht || 0), 0);
  const pend = S.collections.filter(c => +c.wht > 0 && !c.f2307At), pendAmt = pend.reduce((a, c) => a + (+c.wht || 0), 0);
  const mcost = S.costs.filter(c => inMonth(c.date, m)), si = mcost.filter(c => c.salesInvoice).reduce((a, c) => a + (+c.amount || 0), 0), mAll = mcost.reduce((a, c) => a + (+c.amount || 0), 0);
  const link = (h, t) => `<p class="small" style="margin:10px 0 0"><a href="#${h}">${t} →</a></p>`;
  const row = (l, v, cls) => `<tr><td class="${cls || ""}">${l}</td><td class="num ${cls || ""}">${v}</td></tr>`;
  const max = Math.max(1, ...yearMonths.map(r => Math.max(r.cin, r.out)));
  const chart = `<div class="bars" role="img" aria-label="LDM cash in and cash out by month, ${y}">${yearMonths.map(r => `<div title="${r.n}: in ${peso(r.cin)}, out ${peso(r.out)}" class="${r.k === m ? "cur" : ""}"><i style="height:${r.cin / max * 100}%"></i><s style="height:${r.out / max * 100}%"></s><span>${r.n.slice(0, 1)}</span></div>`).join("")}</div>
    <p class="small muted" style="margin:24px 0 0"><span class="lg in"></span>LDM cash in ${peso(yin)} <span class="lg out"></span>LDM cash out ${peso(yout)} · net ${peso(yin - yout)} in ${y}${(() => { const a = yearMonths.reduce((t, r) => t + r.cpIn, 0), b = yearMonths.reduce((t, r) => t + r.cpOut, 0), fe = yearMonths.reduce((t, r) => t + r.fee, 0); return a || b ? `<br>Cost plus client funds, not in the chart: received ${peso(a)}, spent ${peso(b)}, PM fee earned ${peso(fe)}` : ""; })()}</p>`;
  return `<div class="head"><div><h1>Accounting Overview</h1><p class="sub">${mName} ${y} at a glance. Each box links to its page.</p></div>${acctPeriod()}</div>
  <div class="grid-tiles">
    <div class="tile hi"><span class="k">LDM cash in, ${mName}</span><span class="v">${peso(f.cin)}</span><span class="h">design and construction collections, VAT included, less WTH · cost plus funds not included · ${pesoS(yin)} in ${y}</span></div>
    <div class="tile"><span class="k">LDM cash out, ${mName}</span><span class="v">${peso(f.out)}</span><span class="h">costs ${pesoS(f.costs)} · payroll ${pesoS(f.payroll)} · cost plus spending not included</span></div>
    <div class="tile"><span class="k">LDM net cash, ${mName}</span><span class="v ${f.cin - f.out < 0 ? "neg" : "pos"}">${peso(f.cin - f.out)}</span><span class="h">cash in less cash out${f.fee ? ` · plus PM fee earned ${pesoS(f.fee)}, still in the cost plus funds until you take it` : ""}</span></div>
    ${f.cpIn || f.cpOut || funds ? `<div class="tile"><span class="k">Cost plus client funds, ${mName}</span><span class="v">${peso(f.cpIn - f.cpOut)}</span><span class="h">received ${pesoS(f.cpIn)} · spent on the works ${pesoS(f.cpOut)} · the client's money, not LDM's · on hand now ${pesoS(funds)}</span></div>` : ""}
    <div class="tile"><span class="k">Profit from collections</span><span class="v ${cashProfit < 0 ? "neg" : ""}">${peso(cashProfit)}</span><span class="h">to date, all projects${payAll ? ` · less payroll ${pesoS(payAll)} = <b>${pesoS(cashProfit - payAll)}</b>` : ""}</span></div>
  </div>
  <div class="two" style="margin-top:16px">
    <div class="card"><h2>To collect</h2><table><tbody>
      ${row(`Payment requests, unpaid (${req.length})`, `<b>${peso(reqAmt)}</b>`)}${over ? row("of which overdue", `<b>${peso(over)}</b>`, "neg") : ""}
      ${row(`Progress billings awaiting the client (${bills.length})`, peso(billAmt))}${row("Contract balance still to collect", peso(balance))}</tbody></table>${link("billing", "Billing & Payments")}</div>
    <div class="card"><h2>We owe</h2><table><tbody>
      ${row("Payroll approved, not yet paid", `<b>${peso(payUn)}</b>`, payUn ? "neg" : "")}${row("Out of pocket owed to employees", peso(oop))}
      ${row("Cost plus client funds on hand", peso(funds))}${row(`SSS, PhilHealth, Pag-IBIG to remit for ${mName}`, peso(f.pay ? f.pay.remit : 0))}${row(`Withholding tax on salaries for ${mName}`, peso(f.pay ? f.pay.wht : 0))}</tbody></table>
      <p class="small" style="margin:10px 0 0"><a href="#payroll">Payroll →</a> · <a href="#petty">Petty Cash →</a></p></div>
  </div>
  <div class="two" style="margin-top:16px">
    <div class="card"><h2>Taxes, ${mName}</h2><table><tbody>${row("12% VAT collected", peso(vat))}${row("2% withheld by clients", peso(wht))}
      ${row("BIR Form 2307 still to receive", pend.length ? `<b>${pend.length} form${pend.length > 1 ? "s" : ""} · ${peso(pendAmt)}</b>` : "none", pend.length ? "neg" : "")}${row("Costs with sales invoice", `${peso(si)} of ${peso(mAll)}`)}</tbody></table>${link("taxes", "Taxes")}</div>
    <div class="card"><h2>LDM cash in vs cash out, ${y}</h2>${chart}</div>
  </div>`;
}

/* ---------- Taxes ---------- */
function vTaxes() {
  const m = S.acctMonth, y = m.slice(0, 4), mName = MONTHS[+m.slice(5) - 1];
  const wcol = S.collections.filter(c => +c.wht > 0 || +c.vat > 0).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const mc = S.collections.filter(c => inMonth(c.date, m)), yc = S.collections.filter(c => inMonth(c.date, y + "-"));
  const sum = (l, k) => l.reduce((a, c) => a + (+c[k] || 0), 0);
  const pend = S.collections.filter(c => +c.wht > 0 && !c.f2307At);
  const mcost = S.costs.filter(c => inMonth(c.date, m)), si = mcost.filter(c => c.salesInvoice);
  const show = S.taxShow || "pending", list = show === "pending" ? wcol.filter(c => +c.wht > 0 && !c.f2307At) : show === "month" ? wcol.filter(c => inMonth(c.date, m)) : wcol;
  const projClient = pid => { const p = S.projects.find(x => x.id === pid) || {}; return p.client || ""; };
  const pay = typeof payMonthTotals === "function" ? payMonthTotals(m) : null;
  return `<div class="head"><div><h1>Taxes</h1><p class="sub">VAT you collected, the 2% your clients withheld, and the BIR Form 2307s you're still waiting for.</p></div>${acctPeriod()}</div>
  <div class="grid-tiles">
    <div class="tile hi"><span class="k">12% VAT collected, ${mName}</span><span class="v">${peso(sum(mc, "vat"))}</span><span class="h">${peso(sum(yc, "vat"))} in ${y}</span></div>
    <div class="tile"><span class="k">2% withheld by clients, ${mName}</span><span class="v">${peso(sum(mc, "wht"))}</span><span class="h">${peso(sum(yc, "wht"))} in ${y}</span></div>
    <div class="tile"><span class="k">BIR Form 2307 to receive</span><span class="v ${pend.length ? "neg" : ""}">${pend.length}</span><span class="h">${pend.length ? peso(sum(pend, "wht")) + " withheld without a form yet" : "all received"}</span></div>
    <div class="tile"><span class="k">Costs with sales invoice, ${mName}</span><span class="v">${peso(sum(si, "amount"))}</span><span class="h">of ${peso(sum(mcost, "amount"))} logged · ${si.length} invoice${si.length === 1 ? "" : "s"}</span></div>
    ${pay && pay.runs ? `<div class="tile"><span class="k">Withholding tax on salaries, ${mName}</span><span class="v">${peso(pay.wht)}</span><span class="h">file with BIR Form 1601-C</span></div>` : ""}
  </div>
  <div class="card scroll" style="margin-top:16px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2>Payments with VAT or 2% withheld</h2>
    <select id="tax-show" aria-label="Show"><option value="pending" ${show === "pending" ? "selected" : ""}>2307 not yet received</option><option value="month" ${show === "month" ? "selected" : ""}>${mName} ${y}</option><option value="all" ${show === "all" ? "selected" : ""}>All</option></select></div>
  ${list.length ? `<table><thead><tr><th>Date</th><th>Client · project</th><th>Reference</th><th class="num">Amount</th><th class="num">VAT</th><th class="num">2% withheld</th><th>BIR Form 2307</th></tr></thead><tbody>
    ${list.map(c => `<tr><td>${fmtD(c.date)}</td><td><b>${esc(projClient(c.projectId) || "—")}</b><div class="small muted">${esc(projName(c.projectId))}${c.notes ? " · " + esc(c.notes) : ""}</div></td><td class="small">${esc(c.reference || "")}</td>
      <td class="num">${peso(c.amount)}</td><td class="num">${+c.vat ? peso(c.vat) : "–"}</td><td class="num">${+c.wht ? peso(c.wht) : "–"}</td>
      <td>${+c.wht ? `<label class="small f2307"><input type="checkbox" data-a2307="${c.id}" ${c.f2307At ? "checked" : ""}> ${c.f2307At ? "Received " + fmtD(c.f2307At) : "Not received"}</label>` : `<span class="small muted">none withheld</span>`}</td></tr>`).join("")}
  </tbody><tfoot><tr><td colspan="3">${list.length} payment${list.length === 1 ? "" : "s"}</td><td class="num">${peso(sum(list, "amount"))}</td><td class="num">${peso(sum(list, "vat"))}</td><td class="num">${peso(sum(list, "wht"))}</td><td></td></tr></tfoot></table>`
    : `<div class="empty">${show === "pending" ? "No forms waiting: every 2307 is in." : "No payments with VAT or 2% withheld."}</div>`}
  <p class="small muted" style="margin:8px 0 0">Tick the box when the client hands over the BIR Form 2307 for that payment. VAT and 2% are set when you record a collection.</p></div>`;
}
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.id === "tax-show") { S.taxShow = t.value; render(); return; }
  if (t.dataset && t.dataset.a2307) {
    if (typeof PV !== "undefined" && PV) { t.checked = !t.checked; toast("This view is read only."); return; }
    const c = S.collections.find(x => x.id === t.dataset.a2307); if (!c) return;
    const val = t.checked ? ymd(new Date()) : null;
    const r = await sb.from("collections").update({ f2307_at: val }).eq("id", c.id);
    if (r.error) { t.checked = !t.checked; toast(/f2307/.test(r.error.message || "") ? "Run update-022.sql in Supabase to track 2307 forms." : friendly(r.error)); return; }
    c.f2307At = val; toast(val ? "Marked received" : "Marked not received"); render();
  }
});

/* ---------- wiring ---------- */
VIEWS.acct = vAcct; VIEWS.taxes = vTaxes;
{ const r0 = render; render = function () { try { acctSync(); } catch (_) {} r0.apply(this, arguments); }; }
if (ROLE && S.loaded) { buildNav(); render(); }

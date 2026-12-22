/* ================================================================
   Payroll (update-022): pay setup per person, automatic draft payslips at each cutoff,
   owner approval, employee Accept or Question, mark as paid. Salaries are company overhead.
   2026 rates: SSS 15% of the monthly salary credit (employee 5%, employer 10% plus EC),
   PhilHealth 5% of basic (2.5% each), Pag-IBIG 2% each up to ₱10,000, withholding tax from the
   BIR revised table effective January 1, 2023 (TRAIN law). Have the accountant confirm before the first run.
   ================================================================ */
Object.assign(S, { pay: null, payErr: "", payLoading: false, payView: "", payRun: "", paySlip: "" });
const PAY_DEMIN = { rice: 2500, laundry: 400, medical: 2000 / 6 };          // tax free allowance ceilings per month (RR 29-2025)
const PAY_DEMIN_MO = PAY_DEMIN.rice + PAY_DEMIN.laundry + PAY_DEMIN.medical; // about ₱3,233.33
const DAYS_PER_YEAR = 313;                                                    // Monday to Saturday work week, for the daily rate
const pr2 = x => Math.round((+x || 0) * 100) / 100;

/* ---------- contributions, per month ---------- */
function payContrib(basic) {
  const b = +basic || 0;
  const msc = Math.min(35000, Math.max(5000, Math.floor((b + 250) / 500) * 500));
  const sss = { ee: pr2(msc * 0.05), er: pr2(msc * 0.10 + (msc < 15000 ? 10 : 30)) };
  const phBase = Math.min(100000, Math.max(10000, b)), ph = pr2(phBase * 0.05 / 2);
  const piBase = Math.min(10000, b), pi = { ee: pr2(piBase * (b <= 1500 ? 0.01 : 0.02)), er: pr2(piBase * 0.02) };
  return { msc, sss, ph: { ee: ph, er: ph }, pi };
}
/* ---------- withholding tax per period (BIR table effective 2023 onwards) ---------- */
const WHT_TABLES = {
  semi: [[10417, 0, 0], [16667, 0, 0.15], [33333, 937.5, 0.20], [83333, 4270.70, 0.25], [333333, 16770.70, 0.30], [Infinity, 91770.70, 0.35]],
  monthly: [[20833, 0, 0], [33333, 0, 0.15], [66667, 1875, 0.20], [166667, 8541.80, 0.25], [666667, 33541.80, 0.30], [Infinity, 183541.80, 0.35]]
};
function payWht(taxable, sched) {
  const t = WHT_TABLES[sched === "monthly" ? "monthly" : "semi"], x = +taxable || 0;
  let lo = 0; for (const [hi, base, rate] of t) { if (x <= hi || hi === Infinity) return rate ? pr2(base + (x - lo) * rate) : 0; lo = hi; }
  return 0;
}
/* ---------- one payslip ---------- */
// setup: a pay_setup row; part: "first" (1 to 15), "second" (16 to end, semi), "month" (30th only); adj: this period's changes
function payCompute(setup, part, adj) {
  adj = adj || {}; const sched = setup.schedule === "monthly" ? "monthly" : "semi", k = sched === "semi" ? 0.5 : 1;
  const monthly = +setup.monthly_basic || 0, daily = pr2(monthly * 12 / DAYS_PER_YEAR);
  const basic = pr2(monthly * k), absent = pr2((+adj.absent_days || 0) * daily);
  const ot = pr2(adj.ot), bonus = pr2(adj.bonus), otherDed = pr2(adj.other_ded);
  const allowMo = +setup.allowance || 0, allow = pr2(allowMo * k), allowFree = pr2(Math.min(allowMo, PAY_DEMIN_MO) * k), allowTax = pr2(allow - allowFree);
  const c = payContrib(monthly), eeFull = pr2((c.sss.ee + c.ph.ee + c.pi.ee) * k), er = pr2((c.sss.er + c.ph.er + c.pi.er) * k);
  const mode = setup.contrib_mode || "standard";
  const eePct = mode === "company" ? 0 : mode === "custom" ? Math.max(0, Math.min(100, +setup.contrib_ee_pct || 0)) : mode === "none" ? 0 : 100;
  const eeDed = mode === "none" ? 0 : pr2(eeFull * eePct / 100), eeByCompany = mode === "none" ? 0 : pr2(eeFull - eeDed);
  const taxable = pr2(Math.max(0, basic - absent + ot + bonus + allowTax - (mode === "none" ? 0 : eeFull)));
  const whtAuto = payWht(taxable, sched);
  const wht = adj.wht_override !== undefined && adj.wht_override !== "" && adj.wht_override !== null ? pr2(adj.wht_override) : setup.wht_mode === "fixed" ? pr2(setup.wht_fixed) : whtAuto;
  const gross = pr2(basic - absent + ot + bonus + allow);
  const net = pr2(gross - eeDed - wht - otherDed);
  const erCost = pr2(gross + er + (mode === "none" ? 0 : eeByCompany) + (mode === "none" ? 0 : 0));
  return { part, sched, monthly, daily, basic, absent_days: +adj.absent_days || 0, absent, ot, bonus, allow, allowFree, allowTax,
    sss: { ee: pr2(c.sss.ee * k), er: pr2(c.sss.er * k) }, ph: { ee: pr2(c.ph.ee * k), er: pr2(c.ph.er * k) }, pi: { ee: pr2(c.pi.ee * k), er: pr2(c.pi.er * k) },
    eeFull, eeDed, eeByCompany, er, mode, eePct, taxable, whtAuto, wht, whtManual: wht !== whtAuto, otherDed, other_note: adj.other_note || "", gross, net,
    cost: pr2(gross + er + eeByCompany), remit: pr2((mode === "none" ? 0 : eeFull) + er) };
}

/* ---------- periods ---------- */
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
function payCutoffs(fromYm, toYm) { // every cutoff between two months: first half (pay 15th), second half (pay last day)
  const out = []; let [y, m] = fromYm.split("-").map(Number); const [ty, tm] = toYm.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) { const L = lastDay(y, m);
    out.push({ start: iso(y, m, 1), end: iso(y, m, 15), pay: iso(y, m, 15), half: 1 });
    out.push({ start: iso(y, m, 16), end: iso(y, m, L), pay: iso(y, m, L), half: 2 });
    m++; if (m > 12) { m = 1; y++; } }
  return out;
}
const payLabel = r => { const a = new Date(r.period_start + "T00:00:00"), b = new Date(r.period_end + "T00:00:00");
  return `${a.toLocaleDateString("en-US", { month: "short", day: "numeric" })} to ${b.getDate()}, ${b.getFullYear()}`; };
const payName = uid => { const u = (S.profiles || []).find(x => x.id === uid); return u ? (u.full_name || (u.email || "").split("@")[0]) : uid === ME.id ? (ME.full_name || "Me") : "Employee"; };

/* ---------- data ---------- */
async function payLoad() {
  if (S.payLoading || !sb) return; S.payLoading = true;
  try {
    const own = IS("owner");
    const [st, runs, slips] = await Promise.all([own ? sb.from("pay_setup").select("*") : Promise.resolve({ data: [] }),
      sb.from("payroll_runs").select("*").order("period_start", { ascending: false }), sb.from("payslips").select("*")]);
    const err = st.error || runs.error || slips.error;
    if (err) { S.payErr = /pay_setup|payroll_runs|payslips|relation|does not exist|schema cache/i.test(err.message || "") ? "missing" : friendly(err); S.pay = { setup: [], runs: [], slips: [] }; }
    else { S.payErr = ""; S.pay = { setup: st.data || [], runs: runs.data || [], slips: slips.data || [] };
      if (own) try { await payAutoDrafts(S.payForceNext); } catch (e) { toast("Couldn't prepare the draft payroll: " + friendly(e)); } finally { S.payForceNext = false; } }
  } catch (e) { S.payErr = friendly(e); if (!S.pay) S.pay = { setup: [], runs: [], slips: [] }; }
  finally { S.payLoading = false; }
  render();
}
/* Draft payslips are prepared 3 days before each pay date (or right away with "Prepare it now").
   Every time payroll loads, draft runs are brought in line with the current pay setup: people who are
   no longer due are removed, people newly due are added, and amounts always follow the setup until approved. */
const payDue = c => S.pay.setup.filter(x => x.active && +x.monthly_basic > 0 && (x.start_date || "") <= c.end && (x.schedule !== "monthly" || c.half === 2));
const cutOf = r => ({ start: r.period_start, end: r.period_end, pay: r.pay_date, half: r.period_start.slice(8) === "01" ? 1 : 2 });
function payNextCutoff() { // the first cutoff that has no run yet and has someone due
  const act = S.pay.setup.filter(x => x.active && +x.monthly_basic > 0); if (!act.length) return null;
  const first = act.reduce((a, x) => (x.start_date || "9999") < a ? x.start_date : a, "9999-12-31"), now = ym(new Date());
  const fromYm = first.slice(0, 7) > now ? first.slice(0, 7) : now;
  const [y, m] = fromYm.split("-").map(Number), to = ym(new Date(y, m + 1, 1));
  return payCutoffs(fromYm, to).find(c => c.end >= first && c.end >= ymd(new Date(Date.now() - 16 * 864e5)) && payDue(c).length && !S.pay.runs.find(r => r.period_start === c.start && r.period_end === c.end)) || null;
}
async function payEnsureRun(c) {
  let run = S.pay.runs.find(r => r.period_start === c.start && r.period_end === c.end);
  if (!run) { const r = await sb.from("payroll_runs").insert({ period_start: c.start, period_end: c.end, pay_date: c.pay, status: "draft" }).select().single();
    if (r.error) throw r.error; run = r.data; S.pay.runs.unshift(run); }
  return run;
}
async function paySyncRun(run) {
  if (run.status !== "draft") return 0;
  const c = cutOf(run), due = payDue(c), dueIds = new Set(due.map(x => x.user_id)); let changed = 0;
  for (const sl of runSlips(run.id).filter(x => !dueIds.has(x.user_id))) { // not on payroll, not due on this cutoff, or not started yet
    const r = await sb.from("payslips").delete().eq("id", sl.id); if (r.error) throw r.error;
    S.pay.slips = S.pay.slips.filter(x => x.id !== sl.id); changed++; }
  for (const x of due) if (!S.pay.slips.find(sl => sl.run_id === run.id && sl.user_id === x.user_id)) {
    const calc = payCompute(x, x.schedule === "monthly" ? "month" : c.half === 1 ? "first" : "second", {});
    const r = await sb.from("payslips").insert({ run_id: run.id, user_id: x.user_id, data: { adj: {}, calc }, net: calc.net, status: "draft" }).select().single();
    if (r.error) throw r.error; S.pay.slips.push(r.data); changed++; }
  if (!runSlips(run.id).length) { const r = await sb.from("payroll_runs").delete().eq("id", run.id); if (!r.error) S.pay.runs = S.pay.runs.filter(x => x.id !== run.id); }
  return changed;
}
async function payAutoDrafts(forceNext) {
  const act = S.pay.setup.filter(x => x.active && +x.monthly_basic > 0);
  let made = 0;
  if (act.length) {
    const first = act.reduce((a, x) => (x.start_date || "9999") < a ? x.start_date : a, "9999-12-31");
    const soon = new Date(); soon.setDate(soon.getDate() + 3); const soonIso = ymd(soon);
    const from = ym(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)); // at most last month: no long backfill
    for (const c of payCutoffs(from > first.slice(0, 7) ? from : first.slice(0, 7), ym(soon))) {
      if (c.pay > soonIso || c.end < first || !payDue(c).length) continue;
      if (!S.pay.runs.find(r => r.period_start === c.start && r.period_end === c.end)) { await payEnsureRun(c); made++; }
    }
    if (forceNext) { const c = payNextCutoff(); if (c) { await payEnsureRun(c); made++; } }
  }
  for (const run of S.pay.runs.filter(r => r.status === "draft")) await paySyncRun(run);
  if (made) toast(`${made} draft payroll${made > 1 ? "s" : ""} ready for your approval`);
}
const paySetupOf = uid => (S.pay && S.pay.setup.find(x => x.user_id === uid)) || null;
const runSlips = id => (S.pay ? S.pay.slips.filter(s => s.run_id === id) : []);
function slipCalc(s) { // drafts always follow the current pay setup; approved payslips keep what was approved
  if (s.status !== "draft" || !IS("owner")) return (s.data && s.data.calc) || {};
  const st = paySetupOf(s.user_id), run = S.pay.runs.find(r => r.id === s.run_id);
  if (!st || !run) return (s.data && s.data.calc) || {};
  return payCompute(st, st.schedule === "monthly" ? "month" : run.period_start.slice(8) === "01" ? "first" : "second", (s.data || {}).adj);
}
const runTotals = id => runSlips(id).reduce((t, s) => { const c = slipCalc(s); ["gross", "net", "eeDed", "er", "wht", "cost", "remit", "eeByCompany"].forEach(k => t[k] = pr2((t[k] || 0) + (+c[k] || 0))); t.n++; return t; }, { n: 0 });
/* Totals for the Accounting Overview: payroll counted on its pay date, approved or paid runs only. */
function payMonthTotals(ymStr) {
  if (!S.pay) return null;
  const runs = S.pay.runs.filter(r => r.status !== "draft" && (r.pay_date || "").startsWith(ymStr));
  return runs.reduce((t, r) => { const x = runTotals(r.id); t.net += x.net || 0; t.cost += x.cost || 0; t.remit += x.remit || 0; t.wht += x.wht || 0; return t; }, { net: 0, cost: 0, remit: 0, wht: 0, runs: runs.length });
}
const payUnpaid = () => S.pay ? S.pay.runs.filter(r => r.status === "approved").reduce((a, r) => a + (runTotals(r.id).net || 0), 0) : 0;
const payCostSince = isoFrom => S.pay ? S.pay.runs.filter(r => r.status !== "draft" && (!isoFrom || r.pay_date >= isoFrom)).reduce((a, r) => a + (runTotals(r.id).cost || 0), 0) : 0;
const payDrafts = () => S.pay ? S.pay.runs.filter(r => r.status === "draft" && runSlips(r.id).length) : [];

/* ---------- owner: Payroll page ---------- */
function vPayroll() {
  if (S.pay === null) { payLoad(); return `<div class="empty">Loading payroll…</div>`; }
  const head = (sub, right) => `<div class="head"><div><h1>Payroll</h1><p class="sub">${sub}</p></div><div class="row">${right || ""}</div></div>`;
  if (S.payErr === "missing") return head("Salaries for portal employees and you.") + `<div class="card"><p style="margin:0">Run <b>update-022.sql</b> in Supabase (SQL Editor) to switch on payroll.</p></div>`;
  if (S.payErr) return head("") + `<div class="card"><p class="neg" style="margin:0">${esc(S.payErr)}</p></div>`;
  if (S.payView === "setup") return vPaySetup();
  if (S.payRun) return vPayRun();
  const mt = payMonthTotals(S.acctMonth || ym(new Date())) || {}, unpaid = payUnpaid(), drafts = payDrafts(), people = S.pay.setup.filter(x => x.active);
  const mName = MONTHS[+((S.acctMonth || ym(new Date())).slice(5)) - 1];
  return head(`Salaries for portal employees and you. Salaries count as company overhead. Only you see this page.`,
    `${typeof acctPeriod === "function" ? acctPeriod() : ""}<button class="btn" data-a="pay-setup">Employees & pay</button>`) + `
  ${drafts.length ? drafts.map(r => { const t = runTotals(r.id); return `<div class="card dlremind"><div><b>${payLabel(r)} payroll is ready for your approval</b><span class="small muted">${t.n} payslip${t.n > 1 ? "s" : ""} · net pay ${peso(t.net)} · pay date ${fmtD(r.pay_date)}</span></div><a href="#" class="btn primary sm" data-a="pay-run" data-id="${r.id}">Review and approve</a></div>`; }).join("") : ""}
  ${(() => { const c = people.length ? payNextCutoff() : null; if (!c) return "";
    const ready = new Date(c.pay + "T00:00:00"); ready.setDate(ready.getDate() - 3);
    return `<div class="card dlremind" style="border-left-color:var(--brand)"><div><b>Next payroll: ${payLabel({ period_start: c.start, period_end: c.end })}</b><span class="small muted">Pay date ${fmtD(c.pay)} · ${payDue(c).length} ${payDue(c).length === 1 ? "person" : "people"} · the draft appears on its own on ${fmtD(ymd(ready))}</span></div><a href="#" class="btn sm" data-a="pay-prepare">Prepare it now</a></div>`; })()}
  ${!people.length ? `<div class="card"><p style="margin:0">Start by setting each person's pay in <a href="#" data-a="pay-setup"><b>Employees & pay</b></a>, you included. Draft payslips are then prepared automatically before every pay date.</p></div>` : ""}
  <div class="grid-tiles">
    <div class="tile hi"><span class="k">Payroll, ${mName}</span><span class="v">${peso(mt.net || 0)}</span><span class="h">net pay · ${mt.runs || 0} approved run${mt.runs === 1 ? "" : "s"}</span></div>
    <div class="tile"><span class="k">Approved, not yet paid</span><span class="v ${unpaid ? "neg" : ""}">${peso(unpaid)}</span><span class="h">mark each run paid once sent</span></div>
    <div class="tile"><span class="k">To remit, ${mName}</span><span class="v">${peso(mt.remit || 0)}</span><span class="h">SSS, PhilHealth, Pag-IBIG, both shares</span></div>
    <div class="tile"><span class="k">Withholding tax, ${mName}</span><span class="v">${peso(mt.wht || 0)}</span><span class="h">file with BIR Form 1601-C</span></div>
    <div class="tile"><span class="k">Overhead cost, ${mName}</span><span class="v">${peso(mt.cost || 0)}</span><span class="h">gross pay plus employer shares</span></div>
  </div>
  <div class="card scroll" style="margin-top:16px"><h2>Payroll runs</h2>${S.pay.runs.length ? `<table><thead><tr><th>Period</th><th>Pay date</th><th class="num">People</th><th class="num">Gross</th><th class="num">Net pay</th><th>Status</th><th>Payslips</th></tr></thead><tbody>
    ${S.pay.runs.filter(r => runSlips(r.id).length).map(r => { const t = runTotals(r.id), sl = runSlips(r.id), acc = sl.filter(s => s.status === "accepted").length, q = sl.filter(s => s.status === "questioned").length;
      return `<tr class="click" data-a="pay-run" data-id="${r.id}"><td><b>${payLabel(r)}</b></td><td>${fmtD(r.pay_date)}</td><td class="num">${t.n}</td><td class="num">${peso(t.gross)}</td><td class="num"><b>${peso(t.net)}</b></td>
        <td>${r.status === "draft" ? `<span class="chip Proposal">Draft, needs approval</span>` : r.status === "approved" ? `<span class="chip OnHold">Approved, not paid</span>` : `<span class="chip Ongoing">Paid ${r.paid_at ? fmtD(r.paid_at.slice(0, 10)) : ""}</span>`}</td>
        <td class="small">${r.status === "draft" ? "–" : `${acc} of ${sl.length} accepted${q ? ` · <span class="neg">${q} questioned</span>` : ""}`}</td></tr>`; }).join("")}</tbody></table>` : `<div class="empty">No payroll runs yet.</div>`}</div>
  ${(() => { const mine = S.pay.slips.filter(s => s.user_id === ME.id && s.status !== "draft"); return mine.length ? `<div class="card"><h2>My payslips</h2>${slipList(mine)}</div>` : ""; })()}`;
}
function slipList(list) {
  return `<table><thead><tr><th>Period</th><th class="num">Net pay</th><th>Status</th><th></th></tr></thead><tbody>${list.map(s => { const r = (S.pay.runs || []).find(x => x.id === s.run_id) || {};
    return `<tr><td>${r.period_start ? payLabel(r) : "–"}</td><td class="num"><b>${peso(s.net)}</b></td><td>${slipChip(s, r)}</td><td><a href="#" class="btn sm" data-a="pay-slip" data-id="${s.id}">Open payslip</a></td></tr>`; }).join("")}</tbody></table>`;
}
const slipChip = (s, r) => s.status === "accepted" ? `<span class="chip Ongoing">Accepted</span>` : s.status === "questioned" ? `<span class="chip Unconfirmed">Questioned</span>` : s.status === "issued" ? `<span class="chip Proposal">Waiting for acceptance</span>` : `<span class="chip OnHold">Draft</span>`;

/* ---------- owner: Employees & pay ---------- */
function vPaySetup() {
  const people = (S.profiles || []).filter(u => u.role === "employee" || u.role === "owner");
  const card = u => { const x = paySetupOf(u.id) || { user_id: u.id, position: u.role === "owner" ? "CEO / General Manager" : "", monthly_basic: 0, schedule: "semi", allowance: 0, contrib_mode: "standard", contrib_ee_pct: 100, wht_mode: "auto", wht_fixed: 0, start_date: ymd(new Date()), active: true, notes: "" };
    const prev = +x.monthly_basic ? payCompute(x, x.schedule === "monthly" ? "month" : "first", {}) : null, id = u.id;
    return `<div class="card paycard" data-uid="${id}"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2>${esc(payName(id))} <span class="small muted" style="font-weight:400">${u.role === "owner" ? "Owner" : "Employee"}${paySetupOf(id) ? "" : " · not set up yet"}</span></h2>
      <label class="small"><input type="checkbox" data-pf="active" ${x.active ? "checked" : ""}> On payroll</label></div>
      <div class="fg">
        <label class="f">Position<input data-pf="position" value="${esc(x.position)}" placeholder="e.g. Site engineer"></label>
        <label class="f">Monthly basic salary (₱)<input data-pf="monthly_basic" type="number" min="0" step="0.01" value="${+x.monthly_basic || ""}"></label>
        <label class="f">Paid on<select data-pf="schedule"><option value="semi" ${x.schedule !== "monthly" ? "selected" : ""}>15th and 30th</option><option value="monthly" ${x.schedule === "monthly" ? "selected" : ""}>30th only</option></select></label>
        <label class="f">Allowance per month (₱)<input data-pf="allowance" type="number" min="0" step="0.01" value="${+x.allowance || ""}"><span class="small muted">Up to ${peso(PAY_DEMIN_MO)} a month is tax free (rice, laundry, medical); the rest is taxed.</span></label>
        <label class="f">SSS, PhilHealth, Pag-IBIG<select data-pf="contrib_mode"><option value="standard" ${x.contrib_mode === "standard" ? "selected" : ""}>Standard: employee share deducted</option><option value="company" ${x.contrib_mode === "company" ? "selected" : ""}>Company covers both shares</option><option value="custom" ${x.contrib_mode === "custom" ? "selected" : ""}>Custom split</option><option value="none" ${x.contrib_mode === "none" ? "selected" : ""}>None (not covered)</option></select></label>
        <label class="f ${x.contrib_mode === "custom" ? "" : "hide"}" data-show="custom">Employee pays (% of employee share)<input data-pf="contrib_ee_pct" type="number" min="0" max="100" step="1" value="${+x.contrib_ee_pct}"></label>
        <label class="f">Withholding tax<select data-pf="wht_mode"><option value="auto" ${x.wht_mode !== "fixed" ? "selected" : ""}>Compute from BIR table</option><option value="fixed" ${x.wht_mode === "fixed" ? "selected" : ""}>Fixed amount per payslip</option></select></label>
        <label class="f ${x.wht_mode === "fixed" ? "" : "hide"}" data-show="fixed">Fixed withholding tax per payslip (₱)<input data-pf="wht_fixed" type="number" min="0" step="0.01" value="${+x.wht_fixed || ""}"></label>
        <label class="f">On payroll from<input data-pf="start_date" type="date" value="${esc(x.start_date || "")}"></label>
        <label class="f wide">Notes<input data-pf="notes" value="${esc(x.notes)}" placeholder="e.g. Raise to ₱30,000 from Jan 2027"></label>
      </div>
      ${prev ? `<p class="small muted" style="margin:6px 0 0">Each ${x.schedule === "monthly" ? "month" : "cutoff"}: basic ${peso(prev.basic)} + allowance ${peso(prev.allow)} − contributions ${peso(prev.eeDed)} − withholding tax ${peso(prev.wht)} = <b>net ${peso(prev.net)}</b> · employer shares ${peso(prev.er)}</p>` : ""}
      <div class="row" style="margin-top:10px"><button class="btn primary sm" data-a="pay-save-setup" data-id="${id}">Save</button></div></div>`; };
  return `<div class="head"><div><a href="#" class="small" data-a="pay-back">← Payroll</a><h1>Employees & pay</h1><p class="sub">Each person's pay. Changes apply to draft payslips straight away; approved payslips keep what was approved.</p></div></div>
  ${people.map(card).join("") || `<div class="empty">No employee accounts yet. Give someone the Employee role in Team & Access.</div>`}
  <p class="small muted">Contributions use the 2026 rates (SSS 15% split 10% employer and 5% employee; PhilHealth 5% split equally; Pag-IBIG 2% each up to ₱10,000). Withholding tax uses the BIR table effective January 1, 2023, on pay less the employee's contributions and the tax free part of the allowance. Have your accountant confirm the setup before the first run.</p>`;
}

/* ---------- owner: one payroll run ---------- */
function vPayRun() {
  const r = S.pay.runs.find(x => x.id === S.payRun); if (!r) { S.payRun = ""; return vPayroll(); }
  const sl = runSlips(r.id), t = runTotals(r.id), draft = r.status === "draft";
  return `<div class="head"><div><a href="#" class="small" data-a="pay-back">← Payroll</a><h1>${payLabel(r)}</h1><p class="sub">Pay date ${fmtD(r.pay_date)} · ${draft ? "Draft: change anything for this period, then approve. Employees see nothing until you approve." : r.status === "approved" ? "Approved: employees can see and accept their payslips. Mark paid once the money is sent." : "Paid " + (r.paid_at ? fmtD(r.paid_at.slice(0, 10)) : "")}</p></div>
    <div class="row">${draft ? `<button class="btn primary" data-a="pay-approve" data-id="${r.id}">Approve payroll</button>` : r.status === "approved" ? `<button class="btn primary" data-a="pay-paid" data-id="${r.id}">Mark paid</button><button class="btn" data-a="pay-unapprove" data-id="${r.id}">Back to draft</button>` : `<button class="btn" data-a="pay-unpaid" data-id="${r.id}">Undo paid</button>`}</div></div>
  <div class="card scroll"><table class="paytab"><thead><tr><th>Employee</th><th class="num">Net pay</th><th class="num">Basic</th>${draft ? `<th class="num">Absent days</th><th class="num">Overtime</th><th class="num">Bonus</th>` : `<th class="num">Additions</th>`}<th class="num">Allowance</th><th class="num">Contributions</th><th class="num">Withholding tax</th><th class="num">Other deductions</th>${draft ? "" : "<th>Employee</th>"}</tr></thead><tbody>
  ${sl.map(s => { const c = slipCalc(s), a = (s.data || {}).adj || {};
    const num = (k, v, extra) => `<input type="number" step="0.01" min="0" class="tin" data-adj="${k}" data-id="${s.id}" value="${v === undefined || v === null || v === "" ? "" : v}" ${extra || ""}>`;
    return `<tr><td><b>${esc(payName(s.user_id))}</b><div class="small muted">${esc((paySetupOf(s.user_id) || {}).position || "")}${c.part === "month" ? " · monthly" : ""}</div>${draft ? `<a href="#" class="small" data-a="pay-slip" data-id="${s.id}">Preview payslip</a>` : ""}</td><td class="num"><b>${peso(c.net)}</b></td><td class="num">${peso(c.basic)}</td>
      ${draft ? `<td class="num">${num("absent_days", a.absent_days, 'step="0.5" style="width:70px"')}${c.absent ? `<div class="small muted">−${peso(c.absent)}</div>` : ""}</td><td class="num">${num("ot", a.ot)}</td><td class="num">${num("bonus", a.bonus)}</td>`
        : `<td class="num">${c.ot || c.bonus || c.absent ? peso(c.ot + c.bonus - c.absent) : "–"}</td>`}
      <td class="num">${c.allow ? peso(c.allow) : "–"}${c.allowTax ? `<div class="small muted">${peso(c.allowTax)} taxed</div>` : ""}</td>
      <td class="num">${c.eeDed ? "(" + peso(c.eeDed) + ")" : "–"}${c.eeByCompany ? `<div class="small muted">company covers ${peso(c.eeByCompany)}</div>` : ""}</td>
      <td class="num">${draft ? `${num("wht_override", a.wht_override, `placeholder="${c.whtAuto}"`)}<div class="small muted">${a.wht_override !== undefined && a.wht_override !== "" ? "typed" : "computed"}</div>` : (c.wht ? "(" + peso(c.wht) + ")" : "–")}</td>
      <td class="num">${draft ? num("other_ded", a.other_ded) + `<input class="tin" data-adj="other_note" data-id="${s.id}" placeholder="e.g. cash advance" value="${esc(a.other_note || "")}" style="margin-top:4px">` : (c.otherDed ? "(" + peso(c.otherDed) + ")" + (c.other_note ? `<div class="small muted">${esc(c.other_note)}</div>` : "") : "–")}</td>
      ${draft ? "" : `<td>${slipChip(s, r)}${s.employee_note ? `<div class="small">${esc(s.employee_note)}</div>` : ""}<div><a href="#" class="small" data-a="pay-slip" data-id="${s.id}">Payslip</a></div></td>`}</tr>`; }).join("")}
  </tbody><tfoot><tr><td>${t.n} ${t.n === 1 ? "person" : "people"}</td><td class="num">${peso(t.net || 0)}</td><td class="num">${peso(sl.reduce((a, s) => a + slipCalc(s).basic, 0))}</td><td colspan="${draft ? 3 : 1}"></td><td></td><td class="num">(${peso(t.eeDed || 0)})</td><td class="num">(${peso(t.wht || 0)})</td><td></td>${draft ? "" : "<td></td>"}</tr></tfoot></table>
  <p class="small muted" style="margin:8px 0 0">Employer shares this run: ${peso(t.er || 0)}${t.eeByCompany ? ` plus ${peso(t.eeByCompany)} of employee shares the company covers` : ""}. To remit: ${peso(t.remit || 0)} contributions and ${peso(t.wht || 0)} withholding tax. Overhead cost: ${peso(t.cost || 0)}.</p></div>`;
}

/* ---------- payslip document (owner and the employee) ---------- */
function vPayslip() {
  if (S.pay === null) { payLoad(); return `<div class="empty">Loading…</div>`; }
  const s = (S.pay.slips || []).find(x => x.id === S.paySlip); if (!s) return `<div class="empty">Payslip not found. <a href="#payslips">Back</a></div>`;
  const r = S.pay.runs.find(x => x.id === s.run_id) || {}, c = slipCalc(s), mine = s.user_id === ME.id, own = IS("owner");
  const line = (l, v, neg) => v ? `<tr><td>${l}</td><td class="num">${neg ? "(" + peso(v) + ")" : peso(v)}</td></tr>` : "";
  return `<div class="head no-print"><div><a href="#${own ? "payroll" : "payslips"}" class="small" data-a="${own ? "pay-back" : ""}">← ${own ? "Payroll" : "My payslips"}</a><h1>Payslip · ${r.period_start ? payLabel(r) : ""}</h1><div class="row" style="margin-top:6px">${slipChip(s, r)}</div></div>
    <div class="row"><button class="btn" data-a="print">Download PDF</button>${mine && (s.status === "issued" || s.status === "questioned") ? `<button class="btn primary" data-a="slip-accept" data-id="${s.id}">Accept</button><button class="btn" data-a="slip-question" data-id="${s.id}">Question</button>` : ""}</div></div>
  ${s.status === "draft" ? `<div class="card no-print"><p style="margin:0"><b>Preview.</b> This payslip is still a draft: ${esc(payName(s.user_id))} can't see it until you approve the payroll. <a href="#" data-a="pay-run" data-id="${s.run_id}">Back to the draft</a></p></div>` : ""}
  ${s.status === "questioned" && s.employee_note ? `<div class="card no-print"><p style="margin:0"><b>Question:</b> ${esc(s.employee_note)}</p></div>` : ""}
  <article class="report-doc preq payslip">
    <header class="rd-head"><img src="logo.png" alt="LDM Construction"><div><b>PAYSLIP</b><span>${r.period_start ? payLabel(r) : ""}</span><span>Pay date ${r.pay_date ? fmtD(r.pay_date) : ""}</span></div></header>
    <div class="rd-info"><div><span>Employee</span><b>${esc(payName(s.user_id))}</b></div><div><span>Position</span><b>${esc((own ? (paySetupOf(s.user_id) || {}).position : (s.data && s.data.position)) || "—")}</b></div>
      <div><span>Monthly basic</span><b>${peso(c.monthly)}</b></div><div><span>Paid</span><b>${c.sched === "monthly" ? "Monthly (30th)" : "15th and 30th"}</b></div></div>
    <section><h3>Earnings</h3><table class="btable"><tbody>
      ${line("Basic pay", c.basic)}${line(`Absences (${c.absent_days} day${c.absent_days === 1 ? "" : "s"})`, c.absent, true)}${line("Overtime", c.ot)}${line("Bonus", c.bonus)}
      ${line("Allowance, tax free (de minimis)", c.allowFree)}${line("Allowance, taxable", c.allowTax)}
    </tbody><tfoot><tr><td><b>Gross pay</b></td><td class="num"><b>${peso(c.gross)}</b></td></tr></tfoot></table></section>
    <section><h3>Deductions</h3><table class="btable"><tbody>
      ${c.mode === "none" ? "" : `${line("SSS, employee share", pr2(c.sss.ee * c.eePct / 100), true)}${line("PhilHealth, employee share", pr2(c.ph.ee * c.eePct / 100), true)}${line("Pag-IBIG, employee share", pr2(c.pi.ee * c.eePct / 100), true)}`}
      ${line("Withholding tax", c.wht, true)}${line("Other deductions" + (c.other_note ? " (" + esc(c.other_note) + ")" : ""), c.otherDed, true)}
    </tbody><tfoot><tr><td><b>Total deductions</b></td><td class="num"><b>(${peso(pr2(c.eeDed + c.wht + c.otherDed))})</b></td></tr></tfoot></table></section>
    <section><table class="bsum"><tbody><tr class="due"><td>NET PAY</td><td class="num">${peso(c.net)}</td></tr></tbody></table>
      ${c.mode === "none" ? "" : `<p class="small" style="margin:8px 0 0">Paid by LDM for you this period: SSS ${peso(c.sss.er)}, PhilHealth ${peso(c.ph.er)}, Pag-IBIG ${peso(c.pi.er)}${c.eeByCompany ? `, plus ${peso(c.eeByCompany)} of your share` : ""}.</p>`}</section>
    ${s.status === "accepted" ? `<p class="small" style="margin-top:14px">Accepted by ${esc(payName(s.user_id))} on ${s.responded_at ? fmtD(s.responded_at.slice(0, 10)) : ""}.</p>` : ""}
  </article>`;
}
/* ---------- employee: My payslips ---------- */
function vPayslips() {
  if (S.pay === null) { payLoad(); return `<div class="empty">Loading…</div>`; }
  if (S.payErr === "missing") return `<div class="head"><div><h1>Payslips</h1></div></div><div class="empty">Payslips aren't switched on yet.</div>`;
  const mine = (S.pay.slips || []).filter(s => s.user_id === ME.id && s.status !== "draft").sort((a, b) => { const ra = S.pay.runs.find(x => x.id === a.run_id) || {}, rb = S.pay.runs.find(x => x.id === b.run_id) || {}; return (rb.period_start || "").localeCompare(ra.period_start || ""); });
  const waiting = mine.filter(s => s.status === "issued").length;
  return `<div class="head"><div><h1>Payslips</h1><p class="sub">Your payslips from LDM. Open each one and tap Accept, or Question if something looks wrong.</p></div></div>
  ${waiting ? `<div class="card dlremind"><div><b>${waiting} payslip${waiting > 1 ? "s" : ""} waiting for you to accept</b><span class="small muted">Please check and accept.</span></div></div>` : ""}
  <div class="card">${mine.length ? slipList(mine) : `<div class="empty">No payslips yet.</div>`}</div>`;
}

/* ---------- wiring ---------- */
VIEWS.payroll = vPayroll; VIEWS.payslip = vPayslip; VIEWS.payslips = vPayslips;
NAV.employee.push(["payslips", "Payslips"]);
{ const a0 = allowed; allowed = function () { return a0().concat(["payslip"]); }; }
async function paySaveSlipAdj(id) {
  const s = S.pay.slips.find(x => x.id === id); if (!s) return;
  const adj = {}; document.querySelectorAll(`[data-adj][data-id="${id}"]`).forEach(e => { if (e.value !== "") adj[e.dataset.adj] = e.dataset.adj === "other_note" ? e.value : +e.value; });
  s.data = { ...(s.data || {}), adj }; const c = slipCalc(s); s.data.calc = c; s.net = c.net;
  const r = await sb.from("payslips").update({ data: s.data, net: s.net }).eq("id", id); if (r.error) toast(friendly(r.error));
}
document.addEventListener("change", async e => { const t = e.target;
  if (t.dataset && t.dataset.adj && t.dataset.id) { await paySaveSlipAdj(t.dataset.id); render(); }
  if (t.dataset && t.dataset.pf && (t.dataset.pf === "contrib_mode" || t.dataset.pf === "wht_mode")) { const card = t.closest(".paycard"); card.querySelectorAll("[data-show]").forEach(x => x.classList.toggle("hide", x.dataset.show !== t.value)); }
});
document.addEventListener("click", async e => {
  const el = e.target.closest && e.target.closest("[data-a^=pay-],[data-a^=slip-]"); if (!el) return;
  const a = el.dataset.a, id = el.dataset.id; e.preventDefault();
  if (typeof PV !== "undefined" && PV && !["pay-slip", "pay-back"].includes(a)) { toast("This view is read only."); return; }
  try {
    if (a === "pay-setup") { S.payView = "setup"; S.payRun = ""; location.hash = "payroll"; render(); window.scrollTo(0, 0); }
    else if (a === "pay-back") { S.payView = ""; S.payRun = ""; S.paySlip = ""; location.hash = IS("owner") ? "payroll" : "payslips"; render(); window.scrollTo(0, 0); }
    else if (a === "pay-prepare") { el.disabled = true; S.payForceNext = true; S.pay = null; await payLoad(); }
    else if (a === "pay-run") { S.payRun = id; S.payView = ""; location.hash = "payroll"; render(); window.scrollTo(0, 0); }
    else if (a === "pay-slip") { S.paySlip = id; location.hash = "payslip"; render(); window.scrollTo(0, 0); }
    else if (a === "pay-save-setup") {
      const card = el.closest(".paycard"), row = { user_id: id, updated_at: new Date().toISOString() };
      card.querySelectorAll("[data-pf]").forEach(x => { const k = x.dataset.pf; row[k] = x.type === "checkbox" ? x.checked : ["monthly_basic", "allowance", "contrib_ee_pct", "wht_fixed"].includes(k) ? +x.value || 0 : x.value; });
      if (!row.start_date) row.start_date = ymd(new Date());
      el.disabled = true; await q(sb.from("pay_setup").upsert(row)); toast("Saved " + payName(id) + "'s pay. Draft payrolls are updated; approved ones keep their amounts.");
      S.pay = null; await payLoad();
    }
    else if (a === "pay-approve" || a === "pay-unapprove" || a === "pay-paid" || a === "pay-unpaid") {
      const r = S.pay.runs.find(x => x.id === id); if (!r) return;
      if (a === "pay-approve") { // freeze every payslip as computed now, then show it to the employee
        for (const s of runSlips(id)) { const c = slipCalc(s), pos = (paySetupOf(s.user_id) || {}).position || "";
          await q(sb.from("payslips").update({ data: { ...(s.data || {}), calc: c, position: pos }, net: c.net, status: s.user_id === ME.id ? "accepted" : "issued", responded_at: s.user_id === ME.id ? new Date().toISOString() : null }).eq("id", s.id)); }
        await q(sb.from("payroll_runs").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", id)); toast("Payroll approved. Employees can now see and accept their payslips.");
      } else if (a === "pay-unapprove") {
        if (!el.dataset.armed) { el.dataset.armed = 1; el.textContent = "Click again: payslips are hidden again"; return; }
        await q(sb.from("payslips").update({ status: "draft", employee_note: "", responded_at: null }).eq("run_id", id));
        await q(sb.from("payroll_runs").update({ status: "draft", approved_at: null }).eq("id", id)); toast("Back to draft");
      } else if (a === "pay-paid") { await q(sb.from("payroll_runs").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", id)); toast("Marked paid"); }
      else { await q(sb.from("payroll_runs").update({ status: "approved", paid_at: null }).eq("id", id)); toast("Marked not paid"); }
      S.pay = null; await payLoad();
    }
    else if (a === "slip-accept" || a === "slip-question") {
      let note = "";
      if (a === "slip-question") { note = prompt("What looks wrong on this payslip?") || ""; if (!note.trim()) return; }
      await q(sb.rpc("respond_payslip", { slip: id, accept: a === "slip-accept", note }));
      toast(a === "slip-accept" ? "Payslip accepted. Thank you!" : "Your question was sent to LDM"); S.pay = null; await payLoad();
    }
  } catch (err) { toast(friendly(err)); el.disabled = false; }
});
/* employee badge: payslips waiting to be accepted */
{ const r0 = render; render = function () {
  if (S.loaded && S.pay === null && !S.payLoading && (IS("owner") || IS("employee")) && !(typeof PV !== "undefined" && PV)) payLoad();
  r0.apply(this, arguments);
  const n = IS("employee") && S.pay ? (S.pay.slips || []).filter(s => s.user_id === ME.id && s.status === "issued").length : IS("owner") && S.pay ? payDrafts().length : 0;
  const a = document.querySelector(`#nav a[data-v="${IS("owner") ? "payroll" : "payslips"}"]`);
  if (a) { let b = a.querySelector(".n"); if (!b) { b = document.createElement("span"); b.className = "n"; a.appendChild(document.createTextNode(" ")); a.appendChild(b); } b.textContent = n || ""; }
}; }
if (ROLE && S.loaded) { buildNav(); render(); }

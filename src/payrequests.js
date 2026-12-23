/* ================================================================
   LDM Portal: payment requests.
   The owner requests a scheduled payment (or a one-off amount); only requested
   payments appear on the client's account, until they are recorded as paid.
   ================================================================ */
const MSTAT = { scheduled: ["Scheduled", "OnHold"], requested: ["Requested", "Proposal"], paid: ["Paid", "Ongoing"] };
/* partial payments: collections recorded against a request (update-019 links them) */
const reqPays = m => S.collections.filter(c => c.milestoneId === m.id);
const reqPaidCash = m => reqPays(m).reduce((a, c) => a + colCash(c), 0);
const reqPaidBase = m => reqPays(m).reduce((a, c) => a + (+c.amount || 0), 0);
const reqBal = m => Math.max(0, Math.round((reqDue(m) - reqPaidCash(m)) * 100) / 100);   // what the client still has to send
const reqPartial = m => m.status === "requested" && reqPaidCash(m) > 0;
function mchip(m) { const over = m.status === "requested" && m.due_date && parseD(m.due_date) < today();
  if (reqPartial(m)) return `<span class="chip ${over ? "Unconfirmed" : "Proposal"}">${over ? "Overdue · " : ""}Partly paid</span>`;
  return over ? `<span class="chip Unconfirmed">Overdue</span>` : `<span class="chip ${MSTAT[m.status || "scheduled"][1]}">${MSTAT[m.status || "scheduled"][0]}</span>`; }
const partNote = m => reqPartial(m) ? `<div class="small muted">${peso(reqPaidCash(m))} of ${peso(reqDue(m))} paid</div>` : "";
/* Progress billings that are sent or accepted and not yet fully paid (payments recorded with reference "PB n"). */
function billPaid(b) { return S.collections.filter(c => c.projectId === b.project_id && new RegExp(`\\bPB ${b.billing_no}\\b`).test(c.reference || "")).reduce((a, c) => a + c.amount, 0); }
function openBillings(pid) { return (S.billings || []).filter(b => (!pid || b.project_id === pid) && ["sent", "accepted"].includes(b.status) && billPaid(b) < (+b.amount_due || 0) - 0.5); }
const msSort = (a, b) => (a.stage === b.stage ? 0 : a.stage === "Design" ? -1 : 1) || a.sort - b.sort;

function vRequests() {
  if (IS("client")) return vClientBilling();
  const req = S.milestones.filter(m => m.status === "requested");
  const bills = openBillings().filter(b => b.status === "accepted"), billsDue = bills.reduce((a, b) => a + (+b.amount_due - billPaid(b)), 0);
  const overdue = req.filter(m => m.due_date && parseD(m.due_date) < today());
  const mNow = ym(new Date());
  const paidMonth = S.milestones.filter(m => m.status === "paid" && (m.paid_at || "").startsWith(mNow));
  const projs = S.projects.filter(p => S.milestones.some(m => m.project_id === p.id) || ["Onboarded", "Ongoing"].includes(p.status));
  const nextUp = p => S.milestones.filter(m => m.project_id === p.id && (m.status || "scheduled") === "scheduled").sort(msSort)[0];
  return `
  <div class="head"><div><h1>Billing and payments</h1><p class="sub">Request payments from the schedule, send progress billings, and record what clients pay. Clients only see a payment once you request it, and a progress billing once you send it.</p></div>
  <div class="row"><button class="btn" data-a="new-bill">New progress billing</button><button class="btn primary" data-a="mr-new">New payment request</button></div></div>
  <div class="grid-tiles">
    <div class="tile hi"><span class="k">Requested, unpaid</span><span class="v">${peso(req.reduce((a, m) => a + reqBal(m), 0) + billsDue)}</span><span class="h">${req.length} request${req.length === 1 ? "" : "s"}${bills.length ? ` and ${bills.length} accepted billing${bills.length === 1 ? "" : "s"}` : ""} with clients</span></div>
    <div class="tile"><span class="k">Overdue</span><span class="v ${overdue.length ? "neg" : ""}">${overdue.length}</span><span class="h">${overdue.length ? peso(overdue.reduce((a, m) => a + reqBal(m), 0)) + " past due date" : "nothing past due"}</span></div>
    <div class="tile"><span class="k">Paid this month</span><span class="v">${peso(paidMonth.reduce((a, m) => a + +m.amount, 0))}</span><span class="h">${paidMonth.length} request${paidMonth.length === 1 ? "" : "s"} settled</span></div>
  </div>
  ${req.length || bills.length ? `<div class="card scroll"><h2>Waiting for payment (${req.length + bills.length})</h2><table><thead><tr><th>Project</th><th>Payment</th><th>Due</th><th class="num">Amount</th><th>Status</th><th></th></tr></thead><tbody>
    ${req.sort((a, b) => (a.due_date || "9").localeCompare(b.due_date || "9")).map(m => `<tr><td><b>${esc(projName(m.project_id))}</b></td><td class="small">${esc(m.label)}<div class="muted">${esc(m.milestone)}</div></td><td class="small">${m.due_date ? fmtD(m.due_date) : "—"}</td><td class="num">${peso(reqBal(m))}${reqPartial(m) ? partNote(m) : m.vat || m.wht ? `<div class="small muted">${peso(m.amount)}${m.vat ? " + VAT" : ""}${m.wht ? " − WTH" : ""}</div>` : ""}</td><td>${mchip(m)}</td>
      <td><div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm primary" data-a="mr-pay" data-id="${m.id}">Record payment</button><button class="btn sm" data-a="mr-edit" data-id="${m.id}">Edit</button><button class="btn sm" data-a="mr-doc" data-id="${m.id}">Document</button><button class="btn sm danger" data-a="mr-del" data-id="${m.id}">Delete</button></div></td></tr>`).join("")}
    ${bills.map(b => `<tr><td><b>${esc(projName(b.project_id))}</b></td><td class="small">Progress Billing No. ${b.billing_no}<div class="muted">Accepted ${fmtD((b.responded_at || "").slice(0, 10))}${billPaid(b) ? ` · ${peso(billPaid(b))} received` : ""}</div></td><td class="small">—</td><td class="num">${peso(+b.amount_due - billPaid(b))}</td><td><span class="chip Ongoing">Accepted</span></td>
      <td><div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm primary" data-a="pay-bill" data-id="${b.id}">Record payment</button><button class="btn sm" data-a="open-bill" data-id="${b.id}">Open</button></div></td></tr>`).join("")}</tbody></table></div>` : ""}
  ${vBilling(true)}
  <h2 style="font-size:22px;margin-top:8px">Payment schedules</h2>
  ${projs.map(p => { const ms = S.milestones.filter(m => m.project_id === p.id).sort(msSort), nx = nextUp(p);
    const paid = ms.filter(m => m.status === "paid").reduce((a, m) => a + +m.amount, 0), total = ms.reduce((a, m) => a + +m.amount, 0);
    return `<div class="card scroll"><div class="row" style="justify-content:space-between"><div><h2>${esc(p.name)}</h2><span class="small muted">${esc(p.client || "")}${total ? ` · ${peso(paid)} of ${peso(total)} scheduled payments received` : ""}</span></div>
      <div class="row">${nx ? `<button class="btn sm primary" data-a="mr-request" data-id="${nx.id}">Request next: ${esc(nx.label)} (${peso(nx.amount)})</button>` : ""}<button class="btn sm" data-a="mr-new" data-pid="${p.id}">One-off request</button></div></div>
      ${ms.length ? `<table><thead><tr><th>Payment</th><th>Milestone</th><th class="num">Amount</th><th>Status</th><th></th></tr></thead><tbody>
      ${ms.map(m => `<tr><td class="small"><b>${esc(m.label)}</b>${+m.percent ? ` · ${+m.percent}%` : ""}<div class="muted">${esc(m.stage)}</div></td><td class="small">${esc(m.milestone)}${m.status === "requested" && m.due_date ? `<div class="muted">Due ${fmtD(m.due_date)}</div>` : ""}${m.status === "paid" && m.paid_at ? `<div class="muted">Paid ${fmtD(m.paid_at.slice(0, 10))}</div>` : ""}</td>
        <td class="num">${peso(m.amount)}${reqPartial(m) ? `<div class="small muted">${peso(reqBal(m))} balance</div>` : ""}</td><td>${mchip(m)}</td><td><div class="row" style="gap:6px;flex-wrap:nowrap">
        ${(m.status || "scheduled") === "scheduled" ? `<button class="btn sm" data-a="mr-request" data-id="${m.id}">Request</button>` : ""}<button class="btn sm" data-a="mr-edit" data-id="${m.id}">Edit</button>
        ${m.status === "requested" ? `<button class="btn sm primary" data-a="mr-pay" data-id="${m.id}">Record payment</button><button class="btn sm" data-a="mr-doc" data-id="${m.id}">Document</button><button class="btn sm" data-a="mr-cancel" data-id="${m.id}">Cancel request</button>` : ""}
        ${m.status === "paid" ? `<button class="btn sm" data-a="mr-doc" data-id="${m.id}">Document</button><button class="btn sm" data-a="mr-unpay" data-id="${m.id}">Undo paid</button>` : ""}<button class="btn sm danger" data-a="mr-del" data-id="${m.id}" title="Delete this payment">Delete</button></div></td></tr>`).join("")}</tbody></table>` : `<div class="empty">No payment schedule. Use One-off request to bill this client.</div>`}</div>`; }).join("")}`;
}

/* mode: "new" (one-off request), "request" (send a scheduled payment), "edit" (change any payment) */
function requestForm(m, pid, mode) {
  const isNew = !m, projs = S.projects.filter(p => p.status !== "Proposal");
  if (isNew && !projs.length) { toast("Add a project first."); return; }
  mode = isNew ? "new" : mode || (m.status === "scheduled" || !m.status ? "request" : "edit");
  const due = new Date(); due.setDate(due.getDate() + 7);
  m = m || { project_id: pid || projs[0].id, stage: "Design", label: "", milestone: "", amount: "", status: "scheduled" };
  const sending = mode !== "edit", showDue = sending || m.status === "requested";
  const title = { new: "New payment request", request: "Request payment", edit: m.status === "requested" ? "Edit payment request" : m.status === "paid" ? "Edit paid payment" : "Edit scheduled payment" }[mode];
  openModal(`<h2>${title}</h2>
  <p class="small muted" style="margin:0">${showDue ? "The client sees this on their account as a payment due, with your note." : m.status === "paid" ? "Changes here don't change the collection you recorded for it." : "The client doesn't see this until you request it."}</p>
  <form id="mrf" class="fg">
    ${isNew ? `<label class="f wide" for="mr-proj">Project<select id="mr-proj">${projs.map(p => `<option value="${p.id}" ${p.id === m.project_id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>`
      : `<div class="f wide" style="display:flex;flex-direction:column;gap:4px"><span class="muted" style="font-weight:600">Project</span><b>${esc(projName(m.project_id))}</b></div>`}
    <label class="f" for="mr-stage">For<select id="mr-stage"><option ${m.stage === "Design" ? "selected" : ""}>Design</option><option ${m.stage === "Construction" ? "selected" : ""}>Construction</option></select></label>
    <label class="f" for="mr-label">Payment<input id="mr-label" value="${esc(m.label)}" placeholder="e.g. Additional works, Change order 1" required></label>
    <label class="f wide" for="mr-ms">Description<input id="mr-ms" value="${esc(m.milestone || "")}" placeholder="What the payment is for"></label>
    <label class="f" for="mr-amt-base">Amount, before VAT (₱)<input id="mr-amt-base" type="number" min="0" step="0.01" value="${m.amount === "" ? "" : (+m.amount || 0) + (+m.discount || 0)}" required></label>
    ${discFields("mr", +m.discount ? { mode: "amt", value: +m.discount } : null)}
    ${taxFields("mr", !!m.vat, !!m.wht, false)}
    ${showDue ? `<label class="f" for="mr-due">Due date<input id="mr-due" type="date" value="${esc(m.due_date || ymd(due))}" required></label>
    <label class="f wide" for="mr-note">Note to client (optional)<textarea id="mr-note" rows="2" placeholder="e.g. Initial design and 3D perspectives submitted Nov 24. Please settle via EastWest Bank.">${esc(m.request_note || "")}</textarea></label>` : ""}
  </form>
  <div class="row end"><div>${!isNew ? `<button class="btn danger" data-a="mr-del" data-id="${m.id}">Delete</button>` : ""}</div><div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="mr-save" data-id="${m.id || ""}" data-mode="${mode}">${sending ? "Send request to client" : "Save"}</button></div></div>`);
  taxRefresh("mr", "mr-amt-base");
}

/* Client: only what is currently due */
function clientDueCard(p, noProposal) {
  const due = S.milestones.filter(m => m.project_id === p.id && m.status === "requested").sort((a, b) => (a.due_date || "9").localeCompare(b.due_date || "9"));
  const props = S.clientProposals.filter(x => x.project_id === p.id);
  const bills = openBillings(p.id).filter(b => b.status === "accepted"), review = openBillings(p.id).filter(b => b.status === "sent");
  let html = `<h3 class="sec" style="border:none;padding:0">Payment due</h3>`;
  const billHtml = bills.map(b => { const left = +b.amount_due - billPaid(b), review = b.status === "sent";
    return `<div class="due ${review ? "review" : ""}"><div><b>Progress Billing No. ${b.billing_no}</b><span class="small muted">${review ? "Waiting for your review. Please check and accept it." : `Accepted ${fmtD((b.responded_at || "").slice(0, 10))}`}</span>
      <a href="#" class="small" data-a="open-bill" data-id="${b.id}">${review ? "Review billing" : "View billing"}</a></div><div class="r"><b>${peso(left)}</b><span class="small muted">${review ? "after you accept" : "due now"}</span></div></div>`; }).join("");
  const dueTotal = due.reduce((a, m) => a + reqBal(m), 0) + bills.filter(b => b.status === "accepted").reduce((a, b) => a + +b.amount_due - billPaid(b), 0);
  html += due.length || bills.length ? `<div class="duelist">${billHtml}` + (due.length ? due.map(m => { const over = m.due_date && parseD(m.due_date) < today();
      return `<div class="due ${over ? "over" : ""}"><div><b>${esc(m.label)}</b><span class="small muted">${esc(m.milestone)}</span>${m.request_note ? `<span class="small">${esc(m.request_note)}</span>` : ""}<a href="#" class="small" data-a="mr-doc" data-id="${m.id}">Download payment request</a></div>
        <div class="r"><b>${peso(reqBal(m))}</b>${reqPartial(m) ? `<span class="small muted">balance · ${peso(reqPaidCash(m))} of ${peso(reqDue(m))} received</span>` : m.vat || m.wht ? `<span class="small muted">${peso(m.amount)}${m.vat ? " + 12% VAT" : ""}${m.wht ? " less 2% WTH" : ""}</span>` : ""}<span class="small ${over ? "neg" : "muted"}">${m.due_date ? (over ? "Overdue since " : "Due ") + fmtD(m.due_date) : ""}</span></div></div>`; }).join("") : "") +
      `<p class="small muted" style="margin:0">Total due now ${peso(dueTotal)}. Bank details are on each payment request document.</p></div>`
    : `<div class="empty">No payment due right now.</div>`;
  html += review.map(b => `<div class="answer" style="border-left-color:var(--warn);background:var(--warn-soft)"><b style="font-size:15px">Progress Billing No. ${b.billing_no} (${peso(b.amount_due)}) is waiting for your review.</b> Once you accept it, it shows here as a payment due. <a href="#" data-a="open-bill" data-id="${b.id}">Review billing</a></div>`).join("");
  return html + (noProposal ? [] : props).map(x => `<p class="small" style="margin:0">Your ${esc((x.kind || "design").toLowerCase())} proposal ${esc(x.proposal_no)}, accepted ${fmtD((x.responded_at || "").slice(0, 10))}. <a href="#" data-a="open-prop" data-id="${x.id}">View proposal</a></p>`).join("");
}

function vClientBilling() {
  return `<div class="head"><div><h1>Billing and payments</h1><p class="sub">What is due now, progress billings from LDM for your review, and your payment history.</p></div></div>
    ${S.projects.map(p => `<div class="card"><h2>${esc(p.name)}</h2>${clientDueCard(p, true)}</div>`).join("")}
    ${vBilling(true)}
    <div class="card scroll"><h2>Payment history</h2>${S.collections.length ? `<table><thead><tr><th>Date</th><th>Project</th><th>For</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody>${S.collections.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "")).map(c => `<tr><td class="small">${fmtD(c.date)}</td><td class="small">${esc(projName(c.projectId))}</td><td class="small">${esc(c.stage)} · ${esc(c.type)}</td><td class="small">${esc(c.reference)}</td><td class="num">${peso(c.amount)}${taxNote(c)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No payments recorded yet.</div>`}</div>`;
}

/* ---------- downloadable payment request document ---------- */
function reqContract(p, stage) {
  if (IS("owner")) { const f = fin(p); return (stage === "Design" ? f.designC : f.constrC) + billDisc(p.id, stage); } // before discounts on requests and billings; those are listed on their own line
  const sm = (S.summary || []).find(x => x.project_id === p.id) || {}; return +(stage === "Design" ? sm.design_contract : sm.construction_contract) || 0;
}
function reqBank(p) {
  const props = (IS("owner") ? S.proposals || [] : S.clientProposals || []).filter(x => x.project_id === p.id && x.content && x.content.bank && x.content.bank.account_no);
  return (props[0] && props[0].content.bank) || designTemplate().bank;
}
function vPayReq() {
  const m = S.milestones.find(x => x.id === S.viewReq);
  if (!m || (m.status || "scheduled") === "scheduled") return `<div class="empty">This payment request isn't available. <a href="#billing">Back to billing and payments</a></div>`;
  const p = S.projects.find(x => x.id === m.project_id) || {}, owner = IS("owner"), bank = reqBank(p);
  const no = `PR-${(m.requested_at || "").slice(0, 4) || new Date().getFullYear()}-${String(m.sort || 1).padStart(2, "0")}`;
  const paidBefore = S.collections.filter(c => c.projectId === m.project_id && (m.stage === "Design" ? c.stage === "Design" : c.stage !== "Design") && c.milestoneId !== m.id && (!m.paid_at || (c.date || "") < m.paid_at.slice(0, 10))).reduce((a, c) => a + c.amount, 0);
  const contract = reqContract(p, m.stage), over = m.status === "requested" && m.due_date && parseD(m.due_date) < today();
  return `
  <div class="head no-print"><div><a href="#billing" class="small">← Billing and payments</a><h1>Payment request ${esc(no)}</h1><div class="row" style="margin-top:6px">${mchip(m)}</div></div>
  <div class="row"><button class="btn primary" data-a="print">Download PDF</button>${owner && m.status === "requested" ? `<button class="btn" data-a="mr-pay" data-id="${m.id}">Record payment</button>` : ""}${owner ? `<button class="btn" data-a="mr-edit" data-id="${m.id}">Edit</button><button class="btn danger" data-a="mr-del" data-id="${m.id}">Delete</button>` : ""}</div></div>
  <p class="small muted no-print" style="margin:-6px 0 0">In the print window, choose <b>Save as PDF</b> as the destination to download the file.</p>
  <article class="report-doc preq">
    <header class="rd-head"><img src="logo.png" alt="LDM Construction"><div><b>PAYMENT REQUEST</b><span>No. ${esc(no)}</span><span>Date ${fmtD((m.requested_at || ymd(new Date())).slice(0, 10))}</span></div></header>
    ${m.status === "paid" ? `<div class="preq-stamp">PAID${m.paid_at ? " · " + fmtD(m.paid_at.slice(0, 10)) : ""}</div>` : ""}
    <div class="rd-info">
      <div><span>Billed to</span><b>${esc(p.client || "—")}</b></div><div><span>Project</span><b>${esc(p.name || "")}</b></div>
      <div><span>Location</span><b>${esc(p.location || "—")}</b></div><div><span>Due date</span><b class="${over ? "neg" : ""}">${m.due_date ? fmtD(m.due_date) : "Upon receipt"}</b></div>
    </div>
    <section><h3>Details</h3><table class="btable"><thead><tr><th>Description</th><th>Contract</th><th class="num">Amount</th></tr></thead><tbody>
      <tr><td><b>${esc(m.label)}</b>${m.milestone ? `<div>${esc(m.milestone)}</div>` : ""}${+m.percent ? `<div class="small">${+m.percent}% of the ${m.stage === "Design" ? "design" : "construction"} contract</div>` : ""}</td><td>${m.stage === "Design" ? "Design" : "Construction"}</td><td class="num">${peso((+m.amount || 0) + (+m.discount || 0))}</td></tr>
    </tbody><tfoot>${+m.discount ? `<tr><td colspan="2">Less: Discount</td><td class="num">(${peso(m.discount)})</td></tr>${m.vat || m.wht ? `<tr><td colspan="2">Amount after discount</td><td class="num">${peso(m.amount)}</td></tr>` : ""}` : ""}${m.vat || m.wht ? (() => { const t = taxOf(+m.amount, m.vat, m.wht);
      return `${m.vat ? `<tr><td colspan="2">Add 12% VAT</td><td class="num">${peso(t.vat)}</td></tr>` : ""}${m.wht ? `<tr><td colspan="2">Less 2% withholding tax (WTH)</td><td class="num">(${peso(t.wht)})</td></tr>` : ""}`; })() : ""}
      <tr><td colspan="2"><b>${reqPays(m).length ? "Total amount" : "Amount due"}</b></td><td class="num"><b>${peso(reqDue(m))}</b></td></tr>
      ${reqPays(m).length ? `${reqPays(m).slice().sort((a, b) => (a.date || "").localeCompare(b.date || "")).map(c => `<tr><td colspan="2">Less payment received ${fmtD(c.date)}${c.reference ? ` (${esc(c.reference)})` : ""}</td><td class="num">(${peso(colCash(c))})</td></tr>`).join("")}
      <tr><td colspan="2"><b>${reqBal(m) > 0 ? "Balance due" : "Balance"}</b></td><td class="num"><b>${peso(reqBal(m))}</b></td></tr>` : ""}</tfoot></table>
      ${m.wht ? `<p class="small" style="margin:8px 0 0">Please issue BIR Form 2307 (Certificate of Creditable Tax Withheld at Source) for the ${peso(taxOf(+m.amount, m.vat, m.wht).wht)} withheld.</p>` : ""}</section>
    ${contract ? `<section><h3>${m.stage === "Design" ? "Design" : "Construction"} contract summary</h3><table class="bsum"><tbody>
      <tr><td>Contract amount</td><td class="num">${peso(contract)}</td></tr>
      <tr><td>Payments received before this request</td><td class="num">${peso(paidBefore)}</td></tr>
      ${(() => { const dAll = billDisc(m.project_id, m.stage); return dAll ? `<tr><td>Discounts given</td><td class="num">(${peso(dAll)})</td></tr>` : ""; })()}
      <tr><td>This request</td><td class="num">${peso(m.amount)}</td></tr>
      <tr class="due"><td>Remaining balance after this payment</td><td class="num">${peso(Math.max(0, contract - billDisc(m.project_id, m.stage) - paidBefore - +m.amount))}</td></tr></tbody></table></section>` : ""}
    ${m.request_note ? `<section><h3>Note</h3><p class="pre">${esc(m.request_note)}</p></section>` : ""}
    <section><h3>Payment details</h3><dl class="pd-bank preq-bank"><dt>Bank name</dt><dd>: ${esc(bank.name)}</dd><dt>Account name</dt><dd>: ${esc(bank.account_name)}</dd><dt>Account no.</dt><dd>: ${esc(bank.account_no)}</dd></dl>
      <p class="small" style="margin:8px 0 0">Please send the deposit slip or transfer confirmation to LDM after payment so we can issue your receipt.</p></section>
    <footer class="rd-foot"><div><span>Prepared by</span>${m.status && m.status !== "scheduled" ? ownerSigImg() : ""}<b>Engr. Lester D. Miranda</b><span>LDM Construction OPC</span></div><div><span>Received by (client)</span><b>&nbsp;</b><span>Signature over printed name and date</span></div></footer>
    <p class="rd-addr">LDM Construction OPC · 2F Mandaue Foam Bldg, Shaw Boulevard, Addition Hills, Mandaluyong City</p>
  </article>`;
}

let PAYING = null;
document.addEventListener("click", async ev => {
  const el = ev.target.closest("[data-a]"); if (!el) return;
  const a = el.dataset.a, id = el.dataset.id;
  if (!/^mr-/.test(a)) return;
  try {
    if (a === "mr-doc") { ev.preventDefault(); S.viewReq = id; location.hash = "payreq"; render(); window.scrollTo(0, 0); }
    else if (a === "mr-new") requestForm(null, el.dataset.pid);
    else if (a === "mr-request") requestForm(S.milestones.find(m => m.id === id), null, "request");
    else if (a === "mr-edit") requestForm(S.milestones.find(m => m.id === id), null, "edit");
    else if (a === "mr-save") {
      const f = document.getElementById("mrf"); if (!f.reportValidity()) return;
      const g = x => (document.getElementById(x) || {}).value;
      const mode = el.dataset.mode || "new", old = id ? S.milestones.find(m => m.id === id) || {} : {}, gross = +g("mr-amt-base") || 0;
      const discount = discOf(gross, discRead("mr")), amount = Math.round((gross - discount) * 100) / 100; // amount is after discount; VAT and WTH follow it
      const fields = { stage: g("mr-stage"), label: g("mr-label").trim(), milestone: (g("mr-ms") || "").trim(), amount,
        vat: document.getElementById("mr-vat").checked, wht: document.getElementById("mr-wht").checked };
      if (discount || +old.discount) fields.discount = discount;
      if (id && Math.abs(gross - (+old.amount || 0) - (+old.discount || 0)) > 0.005) fields.percent = 0; // a changed amount is no longer "x% of the contract"
      if (document.getElementById("mr-due")) Object.assign(fields, { due_date: g("mr-due") || null, request_note: (g("mr-note") || "").trim() });
      if (mode !== "edit") Object.assign(fields, { status: "requested", requested_at: new Date().toISOString() });
      el.disabled = true;
      const run = () => { if (id) return sb.from("project_milestones").update(fields).eq("id", id);
        const pid = g("mr-proj"), n = S.milestones.filter(m => m.project_id === pid).length;
        return sb.from("project_milestones").insert({ project_id: pid, percent: 0, sort: n + 1, ...fields }); };
      let r = await run();
      if (r.error && /'?(vat|wht)'?/.test(r.error.message || "") && /column/.test(r.error.message || "")) { // update-018 not run yet
        const lost = fields.vat || fields.wht; delete fields.vat; delete fields.wht; r = await run();
        if (!r.error && lost) setTimeout(() => toast("Sent without VAT/WTH. Run update-018.sql in Supabase to add them."), 600); }
      if (r.error && /discount/.test(r.error.message || "")) throw new Error("Run update-024.sql in Supabase first to switch on discounts.");
      if (r.error) throw r.error;
      closeModal(); await loadAll(); render(); toast(mode === "edit" ? (old.status === "requested" ? "Saved. The client sees the updated request." : "Saved") : "Request sent. The client can now see it on their account.");
    }
    else if (a === "mr-cancel") {
      if (!el.dataset.armed) { el.dataset.armed = "1"; el.textContent = "Click again to cancel"; setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.textContent = "Cancel request"; } }, 4000); return; }
      await q(sb.from("project_milestones").update({ status: "scheduled", requested_at: null, due_date: null }).eq("id", id)); await loadAll(); render(); toast("Request cancelled. The client no longer sees it.");
    }
    else if (a === "mr-del") {
      const m = S.milestones.find(x => x.id === id); if (!m) return;
      if (!el.dataset.armed) { el.dataset.armed = "1"; el.textContent = "Click again to delete"; setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.textContent = "Delete"; } }, 4000); return; }
      el.disabled = true;
      await q(sb.from("project_milestones").delete().eq("id", id)); closeModal();
      if (S.viewReq === id && location.hash === "#payreq") location.hash = "billing";
      await loadAll(); render();
      toast(m.status === "paid" ? "Payment deleted. The collection you recorded for it stays in Collections." : "Payment deleted. The client no longer sees it.");
    }
    else if (a === "mr-unpay") { await q(sb.from("project_milestones").update({ status: "requested", paid_at: null }).eq("id", id)); await loadAll(); render(); toast("Back to requested"); }
    else if (a === "mr-pay") {
      const m = S.milestones.find(x => x.id === id); PAYING = id;
      const left = Math.max(0, Math.round((+m.amount - reqPaidBase(m)) * 100) / 100);
      collectionForm({ projectId: m.project_id, milestoneId: m.id, payingFor: m, date: ymd(new Date()), amount: left, vatOn: !!m.vat, whtOn: !!m.wht, stage: m.stage, type: /^PB|progress/i.test(m.label) ? "Progress billing" : /down|1st|^design 1st/i.test(m.label) ? "Downpayment" : "Other", reference: "", notes: `${m.label}${m.milestone ? ": " + m.milestone : ""}`.slice(0, 200) });
    }
  } catch (e) { toast(friendly(e)); el.disabled = false; }
});
/* After a collection is saved from "Record payment", mark the request paid. */
async function markPayingPaid(linked) {
  if (!PAYING) return; const id = PAYING; PAYING = null;
  try {
    const m = S.milestones.find(x => x.id === id);
    if (linked && m && reqBal(m) > 1) { // partial: keep it requested, the client sees the balance
      render(); toast(`Partial payment recorded. ${peso(reqPaidCash(m))} of ${peso(reqDue(m))} paid; ${peso(reqBal(m))} balance still requested.`); return; }
    await q(sb.from("project_milestones").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", id)); await loadAll(); render();
    toast(linked ? "Payment recorded. The request is fully paid." : "Payment recorded and request marked paid. Run update-019.sql in Supabase to track partial payments.");
  } catch (e) { toast(friendly(e)); }
}
document.addEventListener("click", e => { const el = e.target.closest("[data-a]"); if (el && (el.dataset.a === "close") && PAYING && !document.getElementById("kf")) PAYING = null; });

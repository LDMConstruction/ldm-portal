/* LDM Portal: cost plus agreements (Construction Management Agreement, cost plus basis).
   A third proposal type with its own client link. On acceptance and onboarding, the project is created as a cost plus
   project (PM fee %, fee billing, estimated budget) and the initial project fund becomes a payment milestone. */

const CP_KIND = "Cost Plus";
function costPlusTemplate() {
  return {
    title_bar: "CONSTRUCTION MANAGEMENT AGREEMENT (COST PLUS BASIS)",
    fee_pct: 10, fee_billing: "monthly", budget: 0, deposit: 0, approval_limit: 50000, pay_days: 7,
    start_month: ym(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)), months: 6, warranty_months: 12, notice_days: 15,
    scope: ["Planning, scheduling and coordination of all construction works", "Procurement of materials and equipment at the best available prices",
      "Hiring and supervision of labor and subcontractors", "Quality control, site safety and housekeeping", "Weekly progress reports with photos",
      "Recording of every project cost with receipts in the Owner's LDM portal"],
    clauses: [
      { h: "Parties and Project", b: "This Agreement is entered into by {client} (the \"Owner\") and LDM Construction OPC, represented by {signatory} (the \"Contractor\"), for the {project} located at {location}." },
      { h: "Scope of Services", b: "The Contractor shall manage and carry out the construction of the Project, including the services listed under Scope of Services above." },
      { h: "Contract Basis", b: "The Owner shall pay the actual Direct Cost of the works plus a Project Management Fee of {fee} of the Direct Cost. No other markup is added to Direct Costs." },
      { h: "Direct Costs", b: "Direct Costs are the materials, labor, subcontracts, equipment rental, mobilization, temporary facilities, site overhead costs and permitting costs actually incurred for the Project, supported by receipts or payroll records. Permit and government fees are passed through at cost and are not subject to the Project Management Fee." },
      { h: "Estimated Budget", b: "The estimated Direct Cost of the Project is {budget}. This is an estimate for planning only and not a fixed contract price. The Contractor shall inform the Owner in writing, before proceeding, when the projected cost is expected to exceed this estimate." },
      { h: "Project Fund", b: "Before mobilization, the Owner shall deposit an initial project fund of {deposit}. The Contractor shall use the fund only for Direct Costs and shall liquidate it with receipts. The Owner shall replenish the fund within {days} days of each replenishment request." },
      { h: "Project Management Fee", b: "The Project Management Fee is billed {billing}, computed on the Direct Costs recorded, and is payable within {days} days of billing." },
      { h: "Owner Approval of Purchases", b: "Any single purchase or subcontract above {approval} requires the Owner's prior approval. Purchases made directly by the Owner are recorded as Direct Costs paid by the Owner and are subject to the Project Management Fee, except permit and government fees." },
      { h: "Transparency", b: "All Direct Costs are posted in the Owner's LDM portal under Project Costs, showing the date, category, description and amount. Original receipts are available upon request, and a statement of project costs can be downloaded at any time." },
      { h: "Changes", b: "Changes in scope, design or specifications requested by the Owner shall be confirmed in writing and are charged at Direct Cost plus the Project Management Fee." },
      { h: "Schedule", b: "Target start of construction is {start}, with an estimated duration of {months}. The schedule may move due to weather, availability of materials, timely funding and Owner requested changes." },
      { h: "Warranty", b: "The Contractor warrants its workmanship for {warranty} from turnover. Manufacturer warranties on materials and equipment are passed on to the Owner." },
      { h: "Termination", b: "Either party may terminate this Agreement with {notice} days written notice. The Owner shall pay all Direct Costs incurred and committed up to the date of termination, plus the Project Management Fee on those costs." },
      { h: "Force Majeure", b: "Neither party is liable for delays caused by events beyond its control, such as natural disasters, government restrictions or similar events." },
      { h: "Taxes", b: "All amounts in this Agreement are exclusive of VAT unless stated otherwise." }],
    closing: "By signing below, both parties agree to the terms of this Agreement.",
    signatory: "Engr. Lester D. Miranda", signatory_title: "CEO / General Manager"
  };
}
function nextCostPlusNo() { const y = new Date().getFullYear(); const n = S.proposals.filter(p => (p.proposal_no || "").startsWith(`CA-${y}-`)).length + 1; return `CA-${y}-${String(n).padStart(3, "0")}`; }
function cpMonth(m) { if (!m) return "to be agreed"; const [y, mo] = m.split("-").map(Number); return new Date(y, mo - 1, 1).toLocaleDateString("en-PH", { month: "long", year: "numeric" }); }
function cpTotal(c) { return Math.round((+c.budget || 0) * (1 + (+c.fee_pct || 0) / 100) * 100) / 100; }
function cpFill(text, p, c) {
  const mo = n => `${n} month${+n === 1 ? "" : "s"}`;
  const map = { client: p.client_name || "the Owner", signatory: c.signatory, project: p.title || "Project", location: p.location || "the project site",
    fee: `${+c.fee_pct || 0}%`, billing: c.fee_billing === "monthly" ? "monthly" : "at project close out", budget: php(+c.budget || 0), deposit: php(+c.deposit || 0),
    approval: php(+c.approval_limit || 0), days: String(+c.pay_days || 7), start: cpMonth(c.start_month), months: mo(+c.months || 0), warranty: mo(+c.warranty_months || 12), notice: String(+c.notice_days || 15) };
  return esc(text).replace(/\{(\w+)\}/g, (m, k) => map[k] !== undefined ? `<b>${esc(map[k])}</b>` : m);
}

function costPlusDoc(p) {
  const c = { ...costPlusTemplate(), ...(p.content || {}) }, bank = (p.content && p.content.bank) || designTemplate().bank;
  const accepted = ["accepted", "onboarded"].includes(p.status) && p.accepted_name;
  const row = (k, v) => `<tr><td>${k}</td><td><b>${v}</b></td></tr>`;
  return `<article class="pdoc cpa">
    <img class="pd-head" src="assets/letterhead.jpg" alt="LDM Construction, Engineers, Architects, Builders">
    <div class="pd-body">
      <div class="pd-meta"><div><b>Project:</b> ${esc(p.title)}</div><div><b>Date:</b> ${longDate(p.proposal_date)}</div>
        <div><b>Location:</b> ${esc(p.location)}</div><div><b>Owner:</b> <b>${esc(p.client_name)}</b></div><div><b>Agreement no.:</b> ${esc(p.proposal_no)}</div></div>
      <div class="pd-bar">${esc(c.title_bar)}</div>
      <h3 class="cpa-h">Key Terms</h3>
      <table class="cpa-keys"><tbody>
        ${row("Contract basis", "Actual Direct Cost plus Project Management Fee")}
        ${row("Project Management Fee", `${+c.fee_pct || 0}% of Direct Cost (permit and government fees excluded)`)}
        ${row("Fee billing", c.fee_billing === "monthly" ? "Monthly" : "At project close out")}
        ${row("Estimated Direct Cost", `${php(+c.budget || 0)} <span class="cpa-note">(estimate only, not a fixed price)</span>`)}
        ${+c.deposit ? row("Initial project fund", `${php(+c.deposit)} before mobilization`) : ""}
        ${row("Owner approval needed above", php(+c.approval_limit || 0) + " per purchase")}
        ${row("Target start and duration", `${esc(cpMonth(c.start_month))}, about ${+c.months || 0} month${+c.months === 1 ? "" : "s"}`)}
        ${row("Payment terms", `Within ${+c.pay_days || 7} days of each request or billing`)}
      </tbody></table>
      <h3 class="cpa-h">Scope of Services</h3>
      <ul class="cpa-scope">${(c.scope || []).map(s => `<li>${esc(s)}</li>`).join("")}</ul>
      <h3 class="cpa-h">Terms and Conditions</h3>
      <ol class="cpa-terms">${(c.clauses || []).map(x => `<li><b>${esc(x.h)}.</b> ${cpFill(x.b, p, c)}</li>`).join("")}</ol>
      <h3 class="cpa-h">Payment Details</h3>
      <dl class="pd-bank"><dt>Bank name</dt><dd>: ${esc(bank.name)}</dd><dt>Account name</dt><dd>: ${esc(bank.account_name)}</dd><dt>Account no.</dt><dd>: ${esc(bank.account_no)}</dd></dl>
      <p class="pd-closing">${esc(c.closing)}</p>
      <div class="pd-sign"><div><span class="small">Contractor:</span><span class="sline"></span><b>${esc(c.signatory)}</b><i>${esc(c.signatory_title)}, LDM Construction OPC</i></div>
        <div>${accepted ? `<span class="accepted">Accepted online by ${esc(p.accepted_name)}</span>` : ""}<span class="small">Owner:</span><span class="sline"></span><b>${esc(p.client_name || "Owner")}</b><i>Date: ${accepted && p.responded_at ? longDate(p.responded_at.slice(0, 10)) : "_____________"}</i></div></div>
    </div>
    <footer class="pd-foot"><div><b>Contact us :</b><span>☎ 0945 681 0515</span><span>ⓕ https://www.facebook.com/ldm.designbuild</span><span>✉ ldmengineeringdesign@gmail.com</span></div>
      <div class="r"><b>LDM Construction OPC</b><span>2F Mandaue Foam Bldg, Shaw Boulevard</span><span>Addition Hills, Mandaluyong City</span></div></footer>
  </article>`;
}

/* ---------- owner: editor ---------- */
function costPlusForm(p, dup) {
  PDRAFT = p ? JSON.parse(JSON.stringify(p)) : { proposal_no: nextCostPlusNo(), kind: CP_KIND, title: "", location: "", client_name: "", client_email: "", client_phone: "", proposal_date: ymd(new Date()), valid_days: 30, total: 0, content: costPlusTemplate(), status: "draft" };
  if (dup) { delete PDRAFT.id; delete PDRAFT.token; Object.assign(PDRAFT, { proposal_no: nextCostPlusNo(), status: "draft", proposal_date: ymd(new Date()), project_id: null, accepted_name: "", client_note: "", responded_at: null, sent_at: null }); }
  PDRAFT.content = { ...costPlusTemplate(), ...(PDRAFT.content || {}) };
  drawCostPlusForm();
}
function drawCostPlusForm() {
  const p = PDRAFT, c = p.content;
  const inp = (id, label, val, type = "text", extra = "", wide) => `<label class="f ${wide ? "wide" : ""}" for="${id}">${label}<input id="${id}" type="${type}" value="${esc(val ?? "")}" ${extra}></label>`;
  openModal(`<h2>${p.id ? "Edit agreement " + esc(p.proposal_no) : "New cost plus agreement"}</h2>
  <div class="sec">Owner and project</div>
  <div class="fg">${inp("xa-title", "Project", p.title, "text", 'placeholder="e.g. Construction of Two Storey Residence"', true)}
    ${inp("xa-loc", "Location", p.location)}${inp("xa-client", "Owner (client) name", p.client_name)}${inp("xa-email", "Client email (links their portal account later)", p.client_email, "email")}
    ${inp("xa-phone", "Client mobile", p.client_phone)}${inp("xa-no", "Agreement no.", p.proposal_no)}${inp("xa-date", "Date", p.proposal_date, "date")}${inp("xa-valid", "Valid for (days)", p.valid_days, "number", 'min="1"')}</div>
  <div class="sec">Key terms</div>
  <div class="fg">${inp("xa-fee", "Project management fee (%)", c.fee_pct, "number", 'min="0" max="100" step="0.01"')}
    <label class="f" for="xa-bill">Fee billing<select id="xa-bill"><option value="monthly" ${c.fee_billing === "monthly" ? "selected" : ""}>Monthly</option><option value="closeout" ${c.fee_billing === "monthly" ? "" : "selected"}>At project close out</option></select></label>
    ${inp("xa-budget", "Estimated direct cost (₱)", c.budget || "", "number", 'min="0" step="0.01"')}${inp("xa-dep", "Initial project fund (₱, 0 if none)", c.deposit || "", "number", 'min="0" step="0.01"')}
    ${inp("xa-appr", "Owner approval needed above (₱ per purchase)", c.approval_limit, "number", 'min="0" step="0.01"')}${inp("xa-days", "Payment terms (days)", c.pay_days, "number", 'min="0"')}
    ${inp("xa-start", "Target start", c.start_month, "month")}${inp("xa-months", "Estimated duration (months)", c.months, "number", 'min="1" max="60"')}
    ${inp("xa-war", "Warranty (months)", c.warranty_months, "number", 'min="0"')}${inp("xa-notice", "Termination notice (days)", c.notice_days, "number", 'min="0"')}</div>
  <div class="calc" id="xa-calc"></div>
  <label class="f" for="xa-scope">Scope of services (one per line)<textarea id="xa-scope" rows="6">${esc((c.scope || []).join("\n"))}</textarea></label>
  <details ${PDRAFT._clOpen ? "open" : ""} id="xa-det"><summary class="small">Terms and conditions, title and signatory</summary>
    <p class="small muted">Words in curly brackets are filled in from the fields above: {client} {project} {location} {fee} {billing} {budget} {deposit} {approval} {days} {start} {months} {warranty} {notice} {signatory}.</p>
    <div id="xa-clauses">${(c.clauses || []).map((x, i) => `<div class="xa-cl"><span class="pp-no">${i + 1}</span><input data-xc="${i}" data-k="h" value="${esc(x.h)}" aria-label="Clause title"><textarea data-xc="${i}" data-k="b" rows="3" aria-label="Clause text">${esc(x.b)}</textarea>
      <span class="pp-move"><button type="button" class="btn sm" data-a="xa-mv" data-i="${i}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="Move clause up">↑</button><button type="button" class="btn sm" data-a="xa-mv" data-i="${i}" data-d="1" ${i === c.clauses.length - 1 ? "disabled" : ""} aria-label="Move clause down">↓</button><button type="button" class="btn sm" data-a="xa-rm" data-i="${i}" aria-label="Remove clause">✕</button></span></div>`).join("")}</div>
    <div class="row"><button type="button" class="btn sm" data-a="xa-add">Add clause</button></div>
    <div class="fg" style="margin-top:10px">${inp("xa-bar", "Title bar", c.title_bar, "text", "", true)}${inp("xa-closing", "Closing line", c.closing, "text", "", true)}
      ${inp("xa-sign", "Signatory", c.signatory)}${inp("xa-signt", "Signatory title", c.signatory_title)}</div></details>
  <div class="row end"><div></div><div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn" data-a="save-xprop" data-s="draft">Save draft</button><button class="btn primary" data-a="save-xprop" data-s="sent">Save and get client link</button></div></div>`);
  updateCostPlusCalc();
}
function readCostPlusForm() {
  const p = PDRAFT, c = p.content, g = id => (document.getElementById(id) || {}).value;
  if (g("xa-title") === undefined) return;
  Object.assign(p, { title: g("xa-title").trim(), location: g("xa-loc").trim(), client_name: g("xa-client").trim(), client_email: g("xa-email").trim(), client_phone: g("xa-phone").trim(),
    proposal_no: g("xa-no").trim(), proposal_date: g("xa-date"), valid_days: +g("xa-valid") || 30 });
  Object.assign(c, { fee_pct: +g("xa-fee") || 0, fee_billing: g("xa-bill") === "monthly" ? "monthly" : "closeout", budget: +g("xa-budget") || 0, deposit: +g("xa-dep") || 0,
    approval_limit: +g("xa-appr") || 0, pay_days: +g("xa-days") || 0, start_month: g("xa-start"), months: +g("xa-months") || 0, warranty_months: +g("xa-war") || 0, notice_days: +g("xa-notice") || 0,
    scope: g("xa-scope").split("\n").map(s => s.trim()).filter(Boolean) });
  document.querySelectorAll("[data-xc]").forEach(e => { const x = c.clauses[+e.dataset.xc]; if (x) x[e.dataset.k] = e.value; });
  if (g("xa-bar") !== undefined) { c.title_bar = g("xa-bar"); c.closing = g("xa-closing"); c.signatory = g("xa-sign"); c.signatory_title = g("xa-signt"); }
  p.total = cpTotal(c);
}
function updateCostPlusCalc() {
  const box = document.getElementById("xa-calc"); if (!box) return;
  readCostPlusForm(); const c = PDRAFT.content, fee = (+c.budget || 0) * (+c.fee_pct || 0) / 100;
  box.innerHTML = `<div><span>Estimated direct cost</span><b>${php(+c.budget || 0)}</b><span>paid by the Owner at actual cost</span></div>
    <div><span>Estimated PM fee</span><b>${php(fee)}</b><span>${+c.fee_pct || 0}% · billed ${c.fee_billing === "monthly" ? "monthly" : "at close out"}</span></div>
    <div><span>Estimated total</span><b>${php(cpTotal(c))}</b><span>shown as the agreement amount in your tracker</span></div>
    <div><span>Initial fund</span><b>${php(+c.deposit || 0)}</b><span>${+c.deposit ? "becomes the first payment request" : "none"}</span></div>`;
}
async function saveCostPlusProposal(status) {
  readCostPlusForm(); const p = PDRAFT;
  if (!p.title) { toast("Enter the project name."); return null; }
  if (!p.client_name) { toast("Enter the Owner's name."); return null; }
  if (!p.content.fee_pct) { toast("Enter the project management fee %."); return null; }
  delete p._clOpen;
  const body = { proposal_no: p.proposal_no, kind: CP_KIND, title: p.title, location: p.location, client_name: p.client_name, client_email: p.client_email, client_phone: p.client_phone,
    proposal_date: p.proposal_date, valid_days: p.valid_days, total: p.total, content: p.content, status: p.status === "draft" || !p.id ? status : p.status };
  if (p.id) return await q(sb.from("proposals").update(body).eq("id", p.id).select().single());
  return await q(sb.from("proposals").insert(body).select().single());
}

document.addEventListener("click", async ev => {
  const el = ev.target.closest("[data-a]"); if (!el) return;
  const a = el.dataset.a;
  if (!/^xa-|xprop/.test(a)) return;
  try {
    if (a === "new-xprop") costPlusForm();
    else if (a === "xa-add") { readCostPlusForm(); PDRAFT._clOpen = true; PDRAFT.content.clauses.push({ h: "", b: "" }); drawCostPlusForm(); }
    else if (a === "xa-rm") { readCostPlusForm(); PDRAFT._clOpen = true; PDRAFT.content.clauses.splice(+el.dataset.i, 1); drawCostPlusForm(); }
    else if (a === "xa-mv") { readCostPlusForm(); PDRAFT._clOpen = true; const l = PDRAFT.content.clauses, i = +el.dataset.i, j = i + +el.dataset.d; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; drawCostPlusForm(); }
    else if (a === "save-xprop") {
      el.disabled = true; const row = await saveCostPlusProposal(el.dataset.s); el.disabled = false;
      if (row) { closeModal(); await loadAll(); S.viewProposal = row.id; location.hash = "proposal"; render(); toast(row.status === "sent" ? "Saved. Copy the client link and send it." : "Draft saved"); }
    }
  } catch (e) { toast(friendly(e)); el.disabled = false; }
});
document.addEventListener("input", e => { if (e.target.closest && e.target.closest("#xa-fee, #xa-bill, #xa-budget, #xa-dep")) updateCostPlusCalc(); });
document.addEventListener("change", e => { if (e.target.id === "xa-bill") updateCostPlusCalc(); });

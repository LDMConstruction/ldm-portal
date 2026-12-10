/* LDM Portal: cost plus agreements (Construction Management Agreement, cost plus basis).
   A third proposal type with its own client link. On acceptance and onboarding, the project is created as a cost plus
   project (PM fee %, fee billing, estimated budget) and the initial project fund becomes a payment milestone. */

const CP_KIND = "Cost Plus";
function costPlusTemplate() {
  return {
    title_bar: "CONSTRUCTION MANAGEMENT AGREEMENT (COST PLUS BASIS)",
    fee_pct: 10, fee_billing: "monthly", budget: 0, owner_budget: 0, show_breakdown: true,
    design_fee: 0, design_payments: [
      { label: "1st Payment", pct: 50, milestone: "Down payment upon signing of this Agreement" },
      { label: "2nd Payment", pct: 30, milestone: "Upon submission of Initial Design Development and 3D Perspectives" },
      { label: "3rd Payment", pct: 20, milestone: "Upon submission of Final Drawings and Complete Set of Plans" }],
    breakdown: [["A", "General Requirements"], ["B", "Finishing/Tiling Works"], ["C", "Ceiling Works"], ["K", "Finish Carpentry"], ["M", "Basic Cabinet Works"],
      ["N", "Painting Works"], ["O", "Plumbing Works"], ["P", "Electrical Works"]].map(([code, scope]) => ({ code, scope, cost: 0 })), deposit: 0, approval_limit: 50000, pay_days: 7,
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
      { h: "Owner's Budget", b: "The estimated Direct Cost by scope is a planning guide only and shows the expected cost of each scope of work. The Owner's approved budget of {owner_budget} shall prevail. The Contractor shall plan, procure and carry out the works to achieve the best possible result within this budget, and may adjust the allocation among scopes, specifications and quantities as needed, with the Owner's approval. The Contractor shall not exceed the approved budget without the Owner's prior written approval." },
      { h: "Project Fund", b: "Before mobilization, the Owner shall deposit an initial project fund of {deposit}. The Contractor shall use the fund only for Direct Costs and shall liquidate it with receipts. The Owner shall replenish the fund within {days} days of each replenishment request." },
      { h: "Design Fee", b: "The design of the Project is charged separately as a fixed Design Fee of {design_fee}, payable according to the design payment schedule in this Agreement. The Design Fee is not part of the Direct Cost and is not subject to the Project Management Fee." },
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
function cpBreakTotal(c) { return Math.round((c.breakdown || []).reduce((a, r) => a + (+r.cost || 0), 0) * 100) / 100; }
function cpNextCode(list) { const used = new Set(list.map(r => (r.code || "").toUpperCase())); for (let i = 0; i < 26; i++) { const L = String.fromCharCode(65 + i); if (!used.has(L)) return L; } return ""; }
function cpTotal(c) { return Math.round(((+c.budget || 0) * (1 + (+c.fee_pct || 0) / 100) + (+c.design_fee || 0)) * 100) / 100; }
function cpFill(text, p, c) {
  const mo = n => `${n} month${+n === 1 ? "" : "s"}`;
  const map = { client: p.client_name || "the Owner", signatory: c.signatory, project: p.title || "Project", location: p.location || "the project site",
    fee: `${+c.fee_pct || 0}%`, billing: c.fee_billing === "monthly" ? "monthly" : "at project close out", budget: php(+c.budget || 0), owner_budget: php(+c.owner_budget || +c.budget || 0), design_fee: php(+c.design_fee || 0), deposit: php(+c.deposit || 0),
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
        ${+c.design_fee ? row("Design fee", `${php(+c.design_fee)} <span class="cpa-note">(fixed, separate from the Project Management Fee)</span>`) : ""}
        ${+c.owner_budget ? row("Owner's approved budget", `${php(+c.owner_budget)} <span class="cpa-note">(prevails over the estimate)</span>`) : ""}
        ${+c.deposit ? row("Initial project fund", `${php(+c.deposit)} before mobilization`) : ""}
        ${row("Owner approval needed above", php(+c.approval_limit || 0) + " per purchase")}
        ${row("Target start and duration", `${esc(cpMonth(c.start_month))}, about ${+c.months || 0} month${+c.months === 1 ? "" : "s"}`)}
        ${row("Payment terms", `Within ${+c.pay_days || 7} days of each request or billing`)}
      </tbody></table>
      ${c.show_breakdown !== false && (c.breakdown || []).some(r => r.scope) ? `<h3 class="cpa-h">Estimated Direct Cost by Scope</h3>
      <table class="cpa-bd"><thead><tr><th></th><th>SCOPE OF WORK</th><th>TOTAL COST</th></tr></thead><tbody>
        ${(c.breakdown || []).filter(r => r.scope).map(r => `<tr><td class="c">${esc(r.code || "")}</td><td><b>${esc(r.scope)}</b></td><td class="r">${(+r.cost || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>`).join("")}
        <tr class="cpa-bdt"><td></td><td>TOTAL LABOR &amp; MATERIAL DIRECT COST</td><td class="r">${cpBreakTotal(c).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr></tbody></table>
      <p class="cpa-note" style="margin:4px 0 0">Estimate for planning only. The Owner pays the actual Direct Cost as recorded.</p>` : ""}
      <h3 class="cpa-h">Scope of Services</h3>
      <ul class="cpa-scope">${(c.scope || []).map(s => `<li>${esc(s)}</li>`).join("")}</ul>
      <h3 class="cpa-h">Terms and Conditions</h3>
      <ol class="cpa-terms">${(c.clauses || []).filter(x => +c.design_fee || !/\{design_fee\}/.test(x.b || "")).map(x => `<li><b>${esc(x.h)}.</b> ${cpFill(x.b, p, c)}</li>`).join("")}</ol>
      ${+c.design_fee && (c.design_payments || []).length ? `<h3 class="cpa-h">Design Fee Payment Schedule</h3>
      <table class="cpa-bd"><thead><tr><th>PAYMENT</th><th>MILESTONE</th><th>%</th><th>AMOUNT</th></tr></thead><tbody>
        ${c.design_payments.map(x => `<tr><td><b>${esc(x.label)}</b></td><td>${esc(x.milestone)}</td><td class="c">${+x.pct || 0}%</td><td class="r">${php(Math.round(+c.design_fee * (+x.pct || 0)) / 100)}</td></tr>`).join("")}
        <tr class="cpa-bdt"><td></td><td>TOTAL DESIGN FEE</td><td class="c">${c.design_payments.reduce((a, x) => a + (+x.pct || 0), 0)}%</td><td class="r">${php(+c.design_fee)}</td></tr></tbody></table>` : ""}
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
  if (p && !(p.content || {}).breakdown) PDRAFT.content.breakdown = []; // agreements made before the scope table: start empty, keep their budget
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
    ${inp("xa-budget", "Estimated direct cost (₱, from the scope table when filled)", c.budget || "", "number", `min="0" step="0.01" ${cpBreakTotal(c) ? "readonly" : ""}`)}${inp("xa-obud", "Owner's approved budget (₱, blank = same as estimate)", c.owner_budget || "", "number", 'min="0" step="0.01"')}${inp("xa-dep", "Initial project fund (₱, 0 if none)", c.deposit || "", "number", 'min="0" step="0.01"')}
    ${inp("xa-appr", "Owner approval needed above (₱ per purchase)", c.approval_limit, "number", 'min="0" step="0.01"')}${inp("xa-days", "Payment terms (days)", c.pay_days, "number", 'min="0"')}
    ${inp("xa-start", "Target start", c.start_month, "month")}${inp("xa-months", "Estimated duration (months)", c.months, "number", 'min="1" max="60"')}
    ${inp("xa-war", "Warranty (months)", c.warranty_months, "number", 'min="0"')}${inp("xa-notice", "Termination notice (days)", c.notice_days, "number", 'min="0"')}</div>
  <div class="sec">Estimated direct cost by scope</div>
  <div class="xa-bd-head"><span>Code</span><span>Scope of work</span><span>Total cost (₱)</span><span></span></div>
  <div id="xa-bd">${(c.breakdown || []).map((r, i) => `<div class="xa-bd"><input data-xb="${i}" data-k="code" value="${esc(r.code || "")}" aria-label="Code" maxlength="4">
    <input data-xb="${i}" data-k="scope" value="${esc(r.scope || "")}" placeholder="e.g. Masonry Works" aria-label="Scope of work">
    <input data-xb="${i}" data-k="cost" type="number" min="0" step="0.01" value="${+r.cost || ""}" placeholder="0.00" aria-label="Total cost">
    <span class="pp-move"><button type="button" class="btn sm" data-a="xa-bmv" data-i="${i}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="Move scope up">↑</button><button type="button" class="btn sm" data-a="xa-bmv" data-i="${i}" data-d="1" ${i === c.breakdown.length - 1 ? "disabled" : ""} aria-label="Move scope down">↓</button><button type="button" class="btn sm" data-a="xa-brm" data-i="${i}" aria-label="Remove scope">✕</button></span></div>`).join("")}</div>
  <div class="row"><button type="button" class="btn sm" data-a="xa-badd">Add scope</button><span class="small">Total labor and material direct cost <b id="xa-bdtot"></b></span>
    <label class="checkrow" style="margin-left:auto"><input type="checkbox" id="xa-bdshow" ${c.show_breakdown !== false ? "checked" : ""}> Show this breakdown in the agreement</label></div>
  <div class="sec">Design fee <span class="small muted" style="font-weight:400;text-transform:none;letter-spacing:0">separate from the PM fee; leave 0 if the client already has plans</span></div>
  <div class="fg">${inp("xa-dfee", "Design fee (₱)", c.design_fee || "", "number", 'min="0" step="0.01"')}</div>
  <div id="xa-dp">${(c.design_payments || []).map((x, i) => `<div class="xa-dp"><input data-xd="${i}" data-k="label" value="${esc(x.label)}" aria-label="Payment"><input data-xd="${i}" data-k="milestone" value="${esc(x.milestone)}" aria-label="Milestone">
    <input data-xd="${i}" data-k="pct" type="number" min="0" max="100" value="${+x.pct || 0}" aria-label="Percent"><b class="xa-dpamt" id="xa-dpa-${i}"></b><button type="button" class="btn sm" data-a="xa-drm" data-i="${i}" aria-label="Remove payment">✕</button></div>`).join("")}</div>
  <div class="row"><button type="button" class="btn sm" data-a="xa-dadd">Add payment</button><span class="small" id="xa-dptot"></span></div>
  <div class="calc" id="xa-calc"></div>
  <label class="f" for="xa-scope">Scope of services (one per line)<textarea id="xa-scope" rows="6">${esc((c.scope || []).join("\n"))}</textarea></label>
  <details ${PDRAFT._clOpen ? "open" : ""} id="xa-det"><summary class="small">Terms and conditions, title and signatory</summary>
    <p class="small muted">Words in curly brackets are filled in from the fields above: {client} {project} {location} {fee} {billing} {budget} {owner_budget} {design_fee} (a clause with {design_fee} is left out when there is no design fee) {deposit} {approval} {days} {start} {months} {warranty} {notice} {signatory}.</p>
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
  Object.assign(c, { fee_pct: +g("xa-fee") || 0, fee_billing: g("xa-bill") === "monthly" ? "monthly" : "closeout", budget: +g("xa-budget") || 0, owner_budget: +g("xa-obud") || 0, deposit: +g("xa-dep") || 0,
    approval_limit: +g("xa-appr") || 0, pay_days: +g("xa-days") || 0, start_month: g("xa-start"), months: +g("xa-months") || 0, warranty_months: +g("xa-war") || 0, notice_days: +g("xa-notice") || 0,
    scope: g("xa-scope").split("\n").map(s => s.trim()).filter(Boolean) });
  document.querySelectorAll("[data-xc]").forEach(e => { const x = c.clauses[+e.dataset.xc]; if (x) x[e.dataset.k] = e.value; });
  if (document.getElementById("xa-dfee")) c.design_fee = +g("xa-dfee") || 0;
  document.querySelectorAll("[data-xd]").forEach(e => { const x = c.design_payments[+e.dataset.xd]; if (x) x[e.dataset.k] = e.dataset.k === "pct" ? (+e.value || 0) : e.value; });
  document.querySelectorAll("[data-xb]").forEach(e => { const r = c.breakdown[+e.dataset.xb]; if (r) r[e.dataset.k] = e.dataset.k === "cost" ? (+e.value || 0) : e.value; });
  if (document.getElementById("xa-bdshow")) c.show_breakdown = document.getElementById("xa-bdshow").checked;
  const bt = cpBreakTotal(c); if (bt) { c.budget = bt; const b = document.getElementById("xa-budget"); if (b) { b.value = bt; b.readOnly = true; } } else { const b = document.getElementById("xa-budget"); if (b) b.readOnly = false; }
  if (g("xa-bar") !== undefined) { c.title_bar = g("xa-bar"); c.closing = g("xa-closing"); c.signatory = g("xa-sign"); c.signatory_title = g("xa-signt"); }
  p.total = cpTotal(c);
}
function updateCostPlusCalc() {
  const box = document.getElementById("xa-calc"); if (!box) return;
  readCostPlusForm(); const c = PDRAFT.content, fee = (+c.budget || 0) * (+c.fee_pct || 0) / 100;
  const bt = document.getElementById("xa-bdtot"); if (bt) bt.textContent = php(cpBreakTotal(c));
  (c.design_payments || []).forEach((x, i) => { const e = document.getElementById("xa-dpa-" + i); if (e) e.textContent = php(Math.round(+c.design_fee * (+x.pct || 0)) / 100); });
  const dsum = (c.design_payments || []).reduce((a, x) => a + (+x.pct || 0), 0), dt = document.getElementById("xa-dptot");
  if (dt) { dt.textContent = +c.design_fee ? `Payments total ${dsum}%${dsum !== 100 ? " (should be 100%)" : ""}` : ""; dt.className = "small " + (+c.design_fee && dsum !== 100 ? "neg" : "muted"); }
  box.innerHTML = `<div><span>Estimated direct cost</span><b>${php(+c.budget || 0)}</b><span>paid by the Owner at actual cost</span></div>
    <div><span>Estimated PM fee</span><b>${php(fee)}</b><span>${+c.fee_pct || 0}% · billed ${c.fee_billing === "monthly" ? "monthly" : "at close out"}</span></div>
    ${+c.owner_budget ? `<div><span>Owner's budget</span><b>${php(+c.owner_budget)}</b><span class="${+c.owner_budget < (+c.budget || 0) ? "neg" : ""}">${+c.owner_budget < (+c.budget || 0) ? php((+c.budget || 0) - c.owner_budget) + " below the estimate" : php(c.owner_budget - (+c.budget || 0)) + " above the estimate"} · used as the project budget</span></div>` : ""}
    ${+c.design_fee ? `<div><span>Design fee</span><b>${php(+c.design_fee)}</b><span>fixed · ${(c.design_payments || []).length} payments</span></div>` : ""}
    <div><span>Estimated total</span><b>${php(cpTotal(c))}</b><span>direct cost + PM fee${+c.design_fee ? " + design fee" : ""} · agreement amount in your tracker</span></div>
    <div><span>Initial fund</span><b>${php(+c.deposit || 0)}</b><span>${+c.deposit ? "becomes the first payment request" : "none"}</span></div>`;
}
async function saveCostPlusProposal(status) {
  readCostPlusForm(); const p = PDRAFT;
  if (!p.title) { toast("Enter the project name."); return null; }
  if (!p.client_name) { toast("Enter the Owner's name."); return null; }
  if (!p.content.fee_pct) { toast("Enter the project management fee %."); return null; }
  if (+p.content.design_fee && (p.content.design_payments || []).reduce((a, x) => a + (+x.pct || 0), 0) !== 100) { toast("The design fee payments should add up to 100%."); return null; }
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
    else if (a === "xa-dadd") { readCostPlusForm(); const l = PDRAFT.content.design_payments; l.push({ label: `${["1st", "2nd", "3rd"][l.length] || (l.length + 1) + "th"} Payment`, pct: 0, milestone: "" }); drawCostPlusForm(); }
    else if (a === "xa-drm") { readCostPlusForm(); PDRAFT.content.design_payments.splice(+el.dataset.i, 1); drawCostPlusForm(); }
    else if (a === "xa-badd") { readCostPlusForm(); const l = PDRAFT.content.breakdown; l.push({ code: cpNextCode(l), scope: "", cost: 0 }); drawCostPlusForm(); const ins = document.querySelectorAll('[data-xb][data-k="scope"]'); if (ins.length) ins[ins.length - 1].focus(); }
    else if (a === "xa-brm") { readCostPlusForm(); PDRAFT.content.breakdown.splice(+el.dataset.i, 1); drawCostPlusForm(); }
    else if (a === "xa-bmv") { readCostPlusForm(); const l = PDRAFT.content.breakdown, i = +el.dataset.i, j = i + +el.dataset.d; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; drawCostPlusForm(); }
    else if (a === "xa-add") { readCostPlusForm(); PDRAFT._clOpen = true; PDRAFT.content.clauses.push({ h: "", b: "" }); drawCostPlusForm(); }
    else if (a === "xa-rm") { readCostPlusForm(); PDRAFT._clOpen = true; PDRAFT.content.clauses.splice(+el.dataset.i, 1); drawCostPlusForm(); }
    else if (a === "xa-mv") { readCostPlusForm(); PDRAFT._clOpen = true; const l = PDRAFT.content.clauses, i = +el.dataset.i, j = i + +el.dataset.d; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; drawCostPlusForm(); }
    else if (a === "save-xprop") {
      el.disabled = true; const row = await saveCostPlusProposal(el.dataset.s); el.disabled = false;
      if (row) { closeModal(); await loadAll(); S.viewProposal = row.id; location.hash = "proposal"; render(); toast(row.status === "sent" ? "Saved. Copy the client link and send it." : "Draft saved"); }
    }
  } catch (e) { toast(friendly(e)); el.disabled = false; }
});
document.addEventListener("input", e => { if (e.target.closest && e.target.closest("#xa-fee, #xa-bill, #xa-budget, #xa-obud, #xa-dep, #xa-dfee, [data-xb], [data-xd]")) updateCostPlusCalc(); });
document.addEventListener("change", e => { if (e.target.id === "xa-bill") updateCostPlusCalc(); });

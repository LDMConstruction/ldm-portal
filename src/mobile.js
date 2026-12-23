/* ---------- phone layout: top bar, bottom bar by section, menu sheets, wide tables as cards ---------- */
const MOB_Q = window.matchMedia("(max-width: 900px)");
const MOB_ICON = {
  Home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  Sales: '<path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
  Projects: '<path d="M3 21V9l9-6 9 6v12"/><path d="M9 21v-7h6v7"/>',
  Accounting: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  Menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  Schedule: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  Billing: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  Reports: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h4"/>',
  Costs: '<circle cx="12" cy="12" r="9"/><path d="M9 9h4.5a2 2 0 0 1 0 4H10a2 2 0 0 0 0 4h5M12 6v2M12 16v2"/>',
  Log: '<path d="M4 4h12l4 4v12H4z"/><path d="M8 12l3 3 5-6"/>',
  Progress: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  Pay: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>'
};
const mobSvg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${MOB_ICON[k] || MOB_ICON.Menu}</svg>`;
const MOB_KEY_ICON = { home: "Home", overview: "Home", schedule: "Schedule", schedules: "Schedule", billing: "Billing", reports: "Reports", ledger: "Costs", daily: "Log", progress: "Progress", running: "Costs", payslips: "Pay" };
const MOB_SHORT = { home: "My Project", schedule: "Schedule", billing: "Billing", reports: "Reports", ledger: "Costs", daily: "Daily Log", schedules: "Schedules", progress: "Progress", running: "Running Cost", payslips: "Payslips" };

// The tabs for the bottom bar, built from the same NAV the sidebar uses
function mobTabs() {
  const shown = new Set(navList().map(x => x[0])), nav = NAV[ROLE] || [];
  if (IS("owner")) {
    const groups = []; let g = { name: "", items: [] }; groups.push(g);
    nav.forEach(e => { if (e[0] === "#") { g = { name: e[1], items: [] }; groups.push(g); } else if (shown.has(e[0])) g.items.push(e); });
    const by = n => (groups.find(x => x.name === n) || { items: [] }).items;
    const rest = groups.filter(x => x.name && !["Sales", "Projects", "Accounting"].includes(x.name) && x.items.length);
    const top = groups[0].items.filter(e => e[0] !== "overview");
    return [{ name: "Home", icon: "Home", go: "overview", pages: [["overview", "Dashboard"]] },
      { name: "Sales", icon: "Sales", groups: [["Sales", by("Sales")]] },
      { name: "Projects", icon: "Projects", groups: [["Projects", by("Projects")]] },
      { name: "Accounting", icon: "Accounting", groups: [["Accounting", by("Accounting")]] },
      { name: "Menu", icon: "Menu", groups: (top.length ? [["More", top]] : []).concat(rest.map(x => [x.name, x.items])), account: true }]
      .map(t => ({ ...t, pages: t.pages || t.groups.flatMap(x => x[1]) }));
  }
  const PRI = { employee: ["daily", "schedules", "progress", "reports"] }[ROLE] || [];
  const list = navList().slice().sort((a, b) => (PRI.includes(a[0]) ? PRI.indexOf(a[0]) : 99) - (PRI.includes(b[0]) ? PRI.indexOf(b[0]) : 99)), max = list.length <= 5 ? 5 : 4;
  const tabs = list.slice(0, max).map(([k, t]) => ({ name: MOB_SHORT[k] || t, icon: MOB_KEY_ICON[k] || "Menu", go: k, pages: [[k, t]] }));
  if (list.length > max) tabs.push({ name: "Menu", icon: "Menu", groups: [["More", list.slice(max)]], pages: list.slice(max), account: true });
  return tabs;
}
function mobCurrentKey() { const v = current(); return v === "report" ? "reports" : (v === "bill" || v === "payreq") ? "billing" : v === "proposal" ? (IS("owner") ? "proposals" : "home") : v; }
function mobBadge(k) { const id = { reports: "n-rep", billing: "n-bill", proposals: "n-prop" }[k]; const e = id && document.getElementById(id); let n = e ? +e.textContent || 0 : 0;
  const a = document.querySelector(`#nav a[data-v="${k}"]`); if (!id && a) { const s = a.querySelector(".n, .badge, .dl-n, span"); if (s && /^\d+$/.test(s.textContent.trim())) n = +s.textContent.trim(); } return n; }
function mobBuild() {
  if (!ROLE || !document.getElementById("mbar")) return;
  const tabs = mobTabs(), cur = mobCurrentKey(), title = ((navList().find(x => x[0] === cur) || [])[1]) || ({ report: "Weekly Report", bill: "Billing", payreq: "Payment Request", proposal: "Proposal" })[current()] || "";
  const ini = (ME.full_name || ME.email || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join("").toUpperCase();
  document.getElementById("mtop").innerHTML = `<a href="#${(navList()[0] || ["overview"])[0]}" class="mt-logo"><img src="logo.png" alt="LDM Construction"></a><span class="mt-t">${esc(title)}</span><button type="button" class="mt-av" data-a="mob-acct" aria-label="Account">${esc(ini)}</button>`;
  const bar = document.getElementById("mbar"); bar.style.setProperty("--n", tabs.length);
  bar.innerHTML = tabs.map((t, i) => { const on = t.pages.some(p => p[0] === cur), n = t.pages.reduce((a, p) => a + mobBadge(p[0]), 0);
    return `<button type="button" class="${on ? "on" : ""}" data-a="mob-tab" data-i="${i}" aria-current="${on ? "page" : "false"}">${mobSvg(t.icon)}<span>${esc(t.name)}</span>${n ? `<em>${n}</em>` : ""}</button>`; }).join("");
  mobBuild.tabs = tabs;
}
function mobSheet(html) {
  const s = document.getElementById("msheet"); s.innerHTML = `<div class="ms-shade" data-a="mob-close"></div><div class="ms-panel" role="dialog" aria-modal="true"><div class="ms-grab"></div>${html}</div>`;
  s.classList.add("on"); document.body.classList.add("ms-open");
}
function mobClose() { const s = document.getElementById("msheet"); if (s) { s.classList.remove("on"); s.innerHTML = ""; } document.body.classList.remove("ms-open"); }
function mobAcct() { return `<div class="ms-foot"><b>${esc(ME.full_name || ME.email)}</b><span>${{ owner: "Owner", employee: "Employee", client: "Client" }[ROLE]}</span>${typeof S.sigOff !== "undefined" && !S.sigOff ? `<a href="#" data-a="sig-open">My signature</a>` : ""}<a href="#" data-a="signout">Sign out</a></div>`; }
function mobTabSheet(t) {
  const cur = mobCurrentKey();
  const grid = items => `<div class="ms-grid">${items.map(([k, n]) => { const b = mobBadge(k); return `<a href="#${k}" class="${k === cur ? "on" : ""}" data-a="mob-go">${esc(n)}${b ? `<em>${b}</em>` : ""}</a>`; }).join("")}</div>`;
  mobSheet(t.groups.map(([g, items]) => items.length ? `<div class="ms-g">${esc(g)}</div>${grid(items)}` : "").join("") + (t.account ? mobAcct() : ""));
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-a^=mob-]"); if (!b) return;
  const a = b.dataset.a;
  if (a === "mob-tab") { e.preventDefault(); const t = mobBuild.tabs[+b.dataset.i]; if (!t) return;
    if (t.go) { mobClose(); if (location.hash !== "#" + t.go) location.hash = t.go; else window.scrollTo({ top: 0, behavior: "smooth" }); }
    else if (t.pages.length === 1 && !t.account) { mobClose(); location.hash = t.pages[0][0]; }
    else mobTabSheet(t); }
  else if (a === "mob-acct") { e.preventDefault(); mobSheet(mobAcct()); }
  else if (a === "mob-close") mobClose();
  else if (a === "mob-go") { e.preventDefault(); const h = b.getAttribute("href"); mobClose(); if (location.hash !== h) location.hash = h.slice(1); else render(); }
  else if (a === "mob-more") { e.preventDefault(); b.closest("tr").classList.toggle("mc-open"); b.textContent = b.closest("tr").classList.contains("mc-open") ? "Less ▴" : "More ▾"; }
});
document.addEventListener("click", e => { if (e.target.closest('#msheet [data-a="sig-open"], #msheet [data-a="signout"]')) setTimeout(mobClose, 0); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("ms-open")) mobClose(); });
window.addEventListener("hashchange", mobClose);

/* Wide tables become cards on a phone. Labels come from the table's own header.
   A card shows its first cell as the title, the next 3 values, and any buttons or inputs; "More" shows the rest. */
function mobCards() {
  if (!MOB_Q.matches) return;
  const view = document.getElementById("view"); if (!view) return; const W = view.clientWidth;
  view.querySelectorAll("table").forEach(t => {
    if (t.classList.contains("mcards") || t.closest(".mfold-shut") || t.closest(".pages, .pgwrap, .spage, .sg, .nocards, .modal, .sig-pad") || t.scrollWidth <= W + 2) return;
    const head = t.tHead && t.tHead.rows.length ? t.tHead.rows[t.tHead.rows.length - 1] : (t.rows[0] && [...t.rows[0].cells].every(c => c.tagName === "TH") ? t.rows[0] : null);
    const labels = []; if (head) [...head.cells].forEach(c => { for (let i = 0; i < (c.colSpan || 1); i++) labels.push(c.textContent.trim()); });
    // a timeline grid (months or quarters across) reads better scrolled sideways than as cards
    if (labels.filter(x => /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|^q[1-4]\b|^(19|20)\d\d$/i.test(x)).length >= 6) return;
    const cols = Math.max(labels.length, ...[...t.rows].map(r => [...r.cells].reduce((a, c) => a + (c.colSpan || 1), 0)));
    [...t.rows].forEach(r => {
      if (head && r === head) return; if (r.parentElement.tagName === "THEAD") { r.classList.add("mc-h"); return; }
      const cells = [...r.cells];
      if (cells.length === 1 || (cells[0] && cells[0].colSpan >= cols - 1)) { r.classList.add("mc-group"); return; }
      if (r.parentElement.tagName === "TFOOT" || /total/i.test((cells[0] || {}).textContent || "")) r.classList.add("mc-total");
      let col = 0, shown = 0;
      cells.forEach((c, i) => {
        const lab = labels[col] || ""; col += c.colSpan || 1; if (lab && !c.dataset.l) c.dataset.l = lab;
        const act = !!c.querySelector("button, .btn, input, select, textarea, a[data-a]");
        const empty = !c.textContent.trim() && !c.querySelector("img, svg, input, select, textarea, button");
        if (i === 0) c.classList.add("mc-title");
        else if (empty) c.classList.add("mc-empty");
        else if (act) c.classList.add("mc-act");
        else if (shown < 3) { shown++; c.classList.add("mc-key"); }
        else c.classList.add("mc-more");
      });
      if (r.querySelector(".mc-more")) { const last = r.insertCell(-1); last.className = "mc-toggle"; last.innerHTML = `<a href="#" data-a="mob-more">More ▾</a>`; }
    });
    t.classList.add("mcards");
    const box = t.closest(".card, .tablewrap, .tw, div"); if (box && box.scrollWidth > W) box.classList.add("mc-box");
  });
}
/* Owner dashboard on a phone: "Needs attention" first, 4 figures with "Show all", the other sections fold (remembered on this phone) */
const MOB_FOLD = "ldm-mob-fold";
function mobFolds() { try { return JSON.parse(localStorage.getItem(MOB_FOLD) || "null"); } catch (e) { return null; } }
function mobDash() {
  if (!MOB_Q.matches || !IS("owner") || current() !== "overview") return;
  const v = document.getElementById("view"), head = v.querySelector(":scope > .head"), tiles = v.querySelector(":scope > .grid-tiles"); if (v.dataset.mob) return; v.dataset.mob = 1;
  const hOf = c => [...c.querySelectorAll("h2")].find(h => h.closest(".card") === c);
  const cards = [...v.querySelectorAll(".card")].filter(c => hOf(c) && !c.parentElement.closest(".card"));
  const att = cards.find(c => /needs attention/i.test(hOf(c).textContent));
  if (tiles && tiles.children.length > 4) { tiles.classList.add("mt-less"); tiles.insertAdjacentHTML("afterend", `<button type="button" class="btn sm mt-all" data-a="mob-tiles">Show all ${tiles.children.length} figures</button>`); }
  if (att) (tiles ? (tiles.nextElementSibling && tiles.nextElementSibling.classList.contains("mt-all") ? tiles.nextElementSibling : tiles) : head || v.firstChild).after(att);
  const open = mobFolds() || [];
  cards.forEach(c => { if (c === att) return; const h = hOf(c), name = h.textContent.trim(); let top = h; while (top.parentElement !== c) top = top.parentElement;
    c.classList.add("mfold"); top.classList.add("mfold-h"); if (!open.includes(name)) c.classList.add("mfold-shut"); top.dataset.a = "mob-fold"; top.dataset.name = name; top.setAttribute("role", "button"); });
}
document.addEventListener("click", e => {
  const h = e.target.closest("[data-a=mob-fold]"); if (h && !e.target.closest("a[href], button:not([data-a=mob-fold])")) { const c = h.closest(".card"); c.classList.toggle("mfold-shut"); let o = mobFolds() || []; o = o.filter(x => x !== h.dataset.name); if (!c.classList.contains("mfold-shut")) o.push(h.dataset.name); try { localStorage.setItem(MOB_FOLD, JSON.stringify(o)); } catch (_) {} if (!c.classList.contains("mfold-shut")) requestAnimationFrame(mobCards); }
  const t = e.target.closest("[data-a=mob-tiles]"); if (t) { const g = t.previousElementSibling; g.classList.toggle("mt-less"); t.textContent = g.classList.contains("mt-less") ? `Show all ${g.children.length} figures` : "Show fewer"; }
});
{ const r0 = render; render = function () { r0.apply(this, arguments); mobBuild(); const v = document.getElementById("view"); if (v) delete v.dataset.mob; mobDash(); requestAnimationFrame(mobCards); }; }
{ const b0 = buildNav; buildNav = function () { b0.apply(this, arguments); mobBuild(); }; }
MOB_Q.addEventListener && MOB_Q.addEventListener("change", () => { if (ROLE && S.loaded) render(); });
(function () {
  const app = document.querySelector(".app"); if (!app || document.getElementById("mbar")) return;
  app.insertAdjacentHTML("afterbegin", `<header id="mtop" class="mtop"></header>`);
  app.insertAdjacentHTML("beforeend", `<nav id="mbar" class="mbar" aria-label="Sections"></nav><div id="msheet" class="msheet"></div>`);
  if (ROLE && S.loaded) { buildNav(); render(); }
})();

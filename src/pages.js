/* LDM Portal: A4 pages for every document.
   Any rendered .pdoc (proposals, agreements) or .report-doc (billing, payment requests, weekly reports) is laid out
   onto A4 sheets: LDM letterhead at the top and the contact footer with page numbers at the bottom of every page.
   Long tables, lists and sections are split between pages (table headers repeat); headings stay with what follows.
   The same pages are what prints or saves as PDF. */

const PG_FOOT = `<div><b>Contact us :</b><span>☎ 0945 681 0515</span><span>ⓕ https://www.facebook.com/ldm.designbuild</span><span>✉ ldmengineeringdesign@gmail.com</span></div>
  <div class="r"><b>LDM Construction OPC</b><span>2F Mandaue Foam Bldg, Shaw Boulevard</span><span>Addition Hills, Mandaluyong City</span></div>`;

const pgWait = img => img.complete ? Promise.resolve() : new Promise(r => { img.addEventListener("load", r, { once: true }); img.addEventListener("error", r, { once: true }); });
const pgHeading = el => el && el.nodeType === 1 && (/^H[1-6]$/.test(el.tagName) || el.matches(".cpa-h, .cd-h, .pd-bar, .lg-mh"));

function pgSplittable(el) {
  if (el.nodeType !== 1 || el.matches(".pd-sign, .rd-foot, .rd-info, .pd-meta, .cj, .no-split")) return null;
  const t = el.tagName;
  if (t === "TABLE") { const rows = el.tBodies.length ? [...el.tBodies].flatMap(b => [...b.rows]) : [...el.rows].filter(r => r.parentElement.tagName !== "THEAD"); return rows.length > 1 ? rows.concat(el.tFoot ? [el.tFoot] : []) : null; }
  if (t === "UL" || t === "OL" || t === "DL") return el.children.length > 1 ? [...el.children] : null;
  if (t === "P" || t === "TR" || t === "IMG" || t === "FIGURE" || t === "H1" || t === "H2" || t === "H3" || t === "H4") return null;
  const d = getComputedStyle(el);
  const stacked = d.display === "block" || (d.display === "flex" && d.flexDirection === "column") || el.matches(".rd-photos");
  return stacked && el.children.length > 1 ? [...el.children] : null;
}
function pgShell(src) { // makes an empty copy of a split container for each page it continues on
  const tpl = { src, count: 0 };
  tpl.make = () => {
    const el = src.cloneNode(false); el.removeAttribute("id");
    if (src.tagName === "TABLE") { if (src.tHead) el.appendChild(src.tHead.cloneNode(true)); const tb = document.createElement("tbody"); el.appendChild(tb); el._inner = tb; }
    if (src.tagName === "OL") el.start = (src.start || 1) + tpl.count;
    return el;
  };
  return tpl;
}

async function paginate(doc) {
  if (doc.dataset.paging) return; doc.dataset.paging = "1";
  await Promise.all([...doc.querySelectorAll("img")].map(pgWait));
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  if (!doc.isConnected) return;
  if (!doc.getClientRects().length) { delete doc.dataset.paging; return; } // not visible yet: try again when shown
  const srcHTML = doc.outerHTML, tries = +(doc.dataset.tries || 0);
  const isP = doc.classList.contains("pdoc");
  const srcBody = isP ? doc.querySelector(".pd-body") : doc;
  const blocks = [...srcBody.children].filter(n => !n.matches(".pd-head, .pd-foot, .rd-addr"));
  const book = document.createElement("div"); book.className = "pages";
  const wrap = document.createElement("div"); wrap.className = "pgwrap"; wrap.appendChild(book);
  wrap._src = srcHTML; wrap._tries = tries;
  doc.after(wrap);
  const bodyClass = [...doc.classList].join(" ");
  const pages = []; let cur;
  const newPage = () => {
    const page = document.createElement("section"); page.className = "page";
    page.innerHTML = `<img class="pg-head" src="assets/letterhead.jpg" alt="LDM Construction, Engineers, Architects, Builders"><div class="pg-body ${bodyClass}">${isP ? `<div class="pd-body"></div>` : ""}</div><footer class="pd-foot pg-foot">${PG_FOOT}<span class="pg-no"></span></footer>`;
    book.appendChild(page);
    const box = page.querySelector(".pg-body"), root = isP ? box.firstChild : box;
    cur = { page, box, root, open: [], used: false }; pages.push(cur);
  };
  const fits = () => cur.box.scrollHeight <= cur.box.clientHeight + 1;
  const target = (chain, forFoot) => {
    let parent = cur.root;
    for (let i = 0; i < chain.length; i++) {
      if (!cur.open[i] || cur.open[i].tpl !== chain[i]) { const el = chain[i].make(); parent.appendChild(el); cur.open[i] = { tpl: chain[i], el }; cur.open.length = i + 1; }
      parent = (i === chain.length - 1 && forFoot) ? cur.open[i].el : (cur.open[i].el._inner || cur.open[i].el);
    }
    return parent;
  };
  const lastLeaf = el => { let e = el.lastElementChild; while (e && !pgHeading(e) && e.lastElementChild && !/^(TABLE|P|UL|OL)$/.test(e.tagName)) e = e.lastElementChild; return e; };
  const place = (node, chain) => {
    const parent = target(chain, node.tagName === "TFOOT");
    parent.appendChild(node);
    if (fits()) { cur.used = true; if (node.tagName === "LI" && chain.length) chain[chain.length - 1].count++; return; }
    const kids = pgSplittable(node); // measure its layout while it's still on the page
    node.remove();
    if (kids) { const tpl = pgShell(node); kids.forEach(k => place(k, chain.concat(tpl))); return; }
    if (cur.used) {
      const prev = cur;
      // remove copies of split tables/lists opened on this page that ended up empty, so a heading above them is really last
      for (let i = prev.open.length - 1; i >= 0; i--) { const el = prev.open[i].el, inner = el._inner || el; if (!inner.children.length || (el.tagName === "TABLE" && !el.tBodies[0].rows.length && !el.tFoot)) el.remove(); else break; }
      const tail = lastLeaf(prev.root);
      newPage();
      if (pgHeading(tail) && tail.parentElement === prev.root) { cur.root.appendChild(tail); cur.used = true; } // keep a heading with what follows it
      place(node, chain); return;
    }
    target(chain, node.tagName === "TFOOT").appendChild(node); cur.used = true; // taller than a whole page: keep it here
  };
  newPage();
  blocks.forEach(b => place(b, []));
  // tidy: drop table/list copies left empty on a page, and empty trailing pages
  book.querySelectorAll(".pg-body table").forEach(t => { if (![...t.tBodies].some(b => b.rows.length) && !t.tFoot) t.remove(); });
  book.querySelectorAll(".pg-body ul, .pg-body ol").forEach(l => { if (!l.children.length) l.remove(); });
  [...book.children].forEach(p => { if (!p.querySelector(".pg-body").textContent.trim() && !p.querySelector(".pg-body img") && book.children.length > 1) p.remove(); });
  const n = book.children.length;
  [...book.children].forEach((p, i) => { p.querySelector(".pg-no").textContent = `Page ${i + 1} of ${n}`; });
  doc.remove();
  fitPages();
}

function paginateAll() { document.querySelectorAll(".pdoc:not(.pg-body), .report-doc:not(.pg-body)").forEach(d => { if (!d.closest(".pages") && d.getClientRects().length) paginate(d); }); }
let pgQueued = false;
new MutationObserver(() => { if (pgQueued) return; pgQueued = true; requestAnimationFrame(() => { pgQueued = false; if (document.querySelector(".pdoc:not(.pg-body), .report-doc:not(.pg-body)")) paginateAll(); }); })
  .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });

/* Fit pages to narrow screens with a transform (works in every phone browser), keeping the layout identical. */
function fitPages() {
  document.querySelectorAll(".pgwrap").forEach(wrap => {
    const book = wrap.firstElementChild; if (!book) return;
    book.style.transform = ""; wrap.style.height = ""; wrap.style.width = "";
    const host = wrap.parentElement, cs = getComputedStyle(host);
    const avail = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), w = book.offsetWidth;
    if (!(avail > 0) || w <= avail + 1) return;
    const s = avail / w;
    book.style.transform = `scale(${s})`; wrap.style.width = Math.floor(w * s) + "px"; wrap.style.height = Math.ceil(book.offsetHeight * s) + "px";
  });
}

/* Save as PDF. Computers use the browser's print dialog; phones (where print often does nothing, e.g. inside Messenger)
   get a real PDF file made from the same A4 pages. */
const PDF_LIBS = ["assets/vendor/html2canvas.min.js", "assets/vendor/jspdf.umd.min.js"];
const loadScript = src => new Promise((res, rej) => { if ([...document.scripts].some(s => s.src.endsWith(src))) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Could not load " + src)); document.head.appendChild(s); });
function pdfName() {
  const t = (document.querySelector("main .head h1") || {}).textContent || (document.querySelector(".pg-body .pd-meta") ? "LDM Proposal" : "LDM Document");
  return ("LDM " + t).replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 90) + ".pdf";
}
async function savePdf() {
  const books = [...document.querySelectorAll(".pages")];
  const phone = matchMedia("(pointer: coarse)").matches || innerWidth <= 900;
  if (!books.length || !phone) { window.print(); return; }
  const cover = document.createElement("div"); cover.className = "pdf-busy"; cover.textContent = "Preparing your PDF…"; document.body.appendChild(cover);
  try {
    for (const src of PDF_LIBS) await loadScript(src);
    books.forEach(b => { b.style.transform = ""; b.parentElement.style.height = ""; b.parentElement.style.width = ""; });
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 80)));
    pgVerify(); await new Promise(r => setTimeout(r, 400));
    const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
    const pages = [...document.querySelectorAll(".pages > .page")];
    for (let i = 0; i < pages.length; i++) {
      cover.textContent = `Preparing your PDF… page ${i + 1} of ${pages.length}`;
      const canvas = await html2canvas(pages[i], { scale: 2, useCORS: true, backgroundColor: "#ffffff", logging: false, windowWidth: 1200 });
      if (i) pdf.addPage();
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, 210, 297);
    }
    const name = pdfName(), blob = pdf.output("blob");
    const file = typeof File === "function" ? new File([blob], name, { type: "application/pdf" }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { console.error(e); cover.remove(); fitPages(); try { window.print(); } catch (_) {} alertMsg("If no PDF appeared, open this link in Chrome or Safari and tap Print or save as PDF again."); }
  finally { cover.remove(); fitPages(); }
}
function alertMsg(m) { if (typeof toast === "function") toast(m); else alert(m); }
document.addEventListener("click", e => { const el = e.target.closest && e.target.closest('[data-a="print"], [data-a="pub-print"]'); if (!el) return; e.preventDefault(); e.stopImmediatePropagation(); savePdf(); }, true);
addEventListener("resize", () => requestAnimationFrame(fitPages));
addEventListener("beforeprint", () => document.querySelectorAll(".pgwrap").forEach(w => { w.style.height = ""; w.style.width = ""; if (w.firstElementChild) w.firstElementChild.style.transform = ""; }));
addEventListener("afterprint", () => requestAnimationFrame(fitPages));

/* Safety net: if anything ends up cut off at the bottom of a page (a late loading image or font on a slow phone),
   lay the document out again from its original content. */
function pgVerify() {
  document.querySelectorAll(".pgwrap").forEach(wrap => {
    if (!wrap._src || wrap._tries >= 3) return;
    const cut = [...wrap.querySelectorAll(".pg-body")].some(b => b.scrollHeight > b.clientHeight + 2);
    if (!cut) return;
    const t = document.createElement("template"); t.innerHTML = wrap._src.trim();
    const doc = t.content.firstElementChild; delete doc.dataset.paging; doc.dataset.tries = wrap._tries + 1;
    wrap.replaceWith(doc); paginate(doc);
  });
}
addEventListener("load", () => setTimeout(pgVerify, 50));
setInterval(() => { if (document.visibilityState === "visible" && document.querySelector(".pgwrap")) pgVerify(); }, 1500);

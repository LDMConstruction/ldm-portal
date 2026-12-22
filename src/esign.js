/* ================================================================
   E-signatures (update-023)
   * Everyone can keep a saved signature ("My signature"): drawn or uploaded, background cleaned.
   * The owner's saved signature is printed on every document he approves or sends.
   * Employees sign each payslip they accept (drawn, or their saved signature).
   * Clients sign every progress billing and proposal they accept, drawn fresh each time.
   * A signature on an accepted document is kept with it and never changes afterwards.
   ================================================================ */
S.mySig = S.mySig || ""; S.ownerSig = S.ownerSig || ""; S.sigOff = !!S.sigOff;
const SIG_LATER = "ldm-sig-later-";
// safeSig, sigImg, ownerSigImg and fmtDT live in views.js so documents can use them before this file loads

async function sigLoad() {
  if (!sb || !ME) return;
  try {
    const [mine, own] = await Promise.all([sb.from("signatures").select("image").eq("user_id", ME.id).maybeSingle(), sb.rpc("owner_signature")]);
    if (mine.error && /signatures|relation|schema cache|does not exist/i.test(mine.error.message || "")) { S.sigOff = true; return; }
    S.mySig = safeSig(mine.data && mine.data.image); S.ownerSig = safeSig(own.data) || (IS("owner") ? S.mySig : "");
  } catch (e) { /* signatures are optional until update-023 runs */ }
}

/* ---------- the drawing pad ---------- */
// Mounts a pad in a container. Returns { get(): Promise<dataURL|"">, clear(), empty() }.
function sigMount(box, opts) {
  opts = opts || {};
  box.innerHTML = `<div class="sigpad"><canvas aria-label="Sign here"></canvas><span class="sigpad-hint">Sign here</span>
    <div class="sigpad-saved" hidden></div></div>
    <div class="row sigpad-tools"><button type="button" class="btn sm" data-sp="clear">Clear</button>
      ${opts.upload ? `<label class="btn sm">Upload a photo of my signature<input type="file" accept="image/*" hidden data-sp="file"></label>` : ""}
      ${opts.saved && safeSig(opts.saved) ? `<button type="button" class="btn sm" data-sp="use">Use my saved signature</button>` : ""}</div>`;
  const cv = box.querySelector("canvas"), pad = box.querySelector(".sigpad"), hint = box.querySelector(".sigpad-hint"), savedBox = box.querySelector(".sigpad-saved");
  const ctx = cv.getContext("2d"); let inked = false, useSaved = false, drawing = false, last = null;
  const size = () => { const r = pad.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.max(200, r.width || 520), h = 170;
    const keep = inked ? cv.toDataURL() : null; cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + "px"; cv.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0d1b2a"; ctx.lineWidth = 2.4;
    if (keep) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0, w, h); im.src = keep; } };
  requestAnimationFrame(size);
  const pt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener("pointerdown", e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); drawing = true; last = pt(e); ctx.beginPath(); ctx.arc(last.x, last.y, 1.1, 0, 7); ctx.fillStyle = "#0d1b2a"; ctx.fill(); mark(); });
  cv.addEventListener("pointermove", e => { if (!drawing) return; e.preventDefault(); const p = pt(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; });
  ["pointerup", "pointercancel", "pointerleave"].forEach(t => cv.addEventListener(t, () => { drawing = false; }));
  const mark = () => { inked = true; hint.hidden = true; if (useSaved) setSaved(false); };
  const clear = () => { ctx.clearRect(0, 0, cv.width, cv.height); inked = false; hint.hidden = false; setSaved(false); };
  const setSaved = on => { useSaved = on; savedBox.hidden = !on; cv.hidden = on; if (on) { savedBox.innerHTML = sigImg(opts.saved) + `<span class="small muted">Your saved signature</span>`; hint.hidden = true; } else hint.hidden = inked; };
  box.addEventListener("click", e => { const b = e.target.closest("[data-sp]"); if (!b || b.dataset.sp === "file") return; e.preventDefault(); if (b.dataset.sp === "clear") clear(); else if (b.dataset.sp === "use") { clear(); setSaved(true); } });
  const file = box.querySelector('[data-sp="file"]');
  if (file) file.addEventListener("change", async () => { const f = file.files[0]; if (!f) return; try { const u = await sigFromPhoto(f); clear(); const im = new Image(); im.onload = () => { const w = cv.clientWidth, h = cv.clientHeight, k = Math.min((w - 20) / im.width, (h - 20) / im.height, 1.5); ctx.drawImage(im, (w - im.width * k) / 2, (h - im.height * k) / 2, im.width * k, im.height * k); mark(); }; im.src = u; } catch (e) { toast("Couldn't read that picture. Try another photo."); } file.value = ""; });
  return { clear, empty: () => !inked && !useSaved, usedSaved: () => useSaved, get: async () => useSaved ? safeSig(opts.saved) : inked ? sigTrim(cv) : "" };
}
// Trim the drawing to its ink, keep it small: a transparent PNG no wider than 600 px.
function sigTrim(cv) {
  const w = cv.width, h = cv.height, d = cv.getContext("2d").getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return "";
  const pad = 8; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = Math.min(1, 600 / bw, 220 / bh);
  const out = document.createElement("canvas"); out.width = Math.max(1, Math.round(bw * k)); out.height = Math.max(1, Math.round(bh * k));
  out.getContext("2d").drawImage(cv, x0, y0, bw, bh, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}
// A photo of a signature on paper: drop the paper, keep the ink.
function sigFromPhoto(file) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => { const im = new Image(); im.onerror = rej; im.onload = () => {
    const k = Math.min(1, 1200 / im.width, 600 / im.height), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    const x = c.getContext("2d"); x.drawImage(im, 0, 0, c.width, c.height); const id = x.getImageData(0, 0, c.width, c.height), p = id.data;
    let sum = 0; for (let i = 0; i < p.length; i += 4) sum += (p[i] + p[i + 1] + p[i + 2]) / 3; const paper = sum / (p.length / 4), cut = Math.min(200, paper - 45);
    for (let i = 0; i < p.length; i += 4) { const l = (p[i] + p[i + 1] + p[i + 2]) / 3; if (p[i + 3] < 20 || l > cut) p[i + 3] = 0; else { const a = Math.min(1, (cut - l) / 60); p[i] = 13; p[i + 1] = 27; p[i + 2] = 42; p[i + 3] = Math.round(255 * Math.max(0.35, a)); } }
    x.putImageData(id, 0, 0); res(sigTrim(c)); }; im.src = fr.result; }; fr.readAsDataURL(file); });
}

/* ---------- sign and accept (modal) ---------- */
// opts: { title, text, agree, button, saved (allow saved signature), offerSave }
function sigAsk(opts) {
  return new Promise(resolve => {
    openModal(`<h2>${esc(opts.title || "Sign and accept")}</h2>${opts.text ? `<p class="small muted" style="margin:0">${opts.text}</p>` : ""}
      <div id="sa-pad"></div>
      ${opts.offerSave && !S.mySig ? `<label class="checkrow small"><input type="checkbox" id="sa-keep" checked> Save this as my signature for next time</label>` : ""}
      <label class="checkrow"><input type="checkbox" id="sa-agree"> ${esc(opts.agree || "I have reviewed this document and agree to it.")}</label>
      <div id="sa-msg"></div>
      <div class="row end"><div></div><div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn primary" id="sa-go">${esc(opts.button || "Sign and accept")}</button></div></div>`);
    const pad = sigMount(document.getElementById("sa-pad"), { saved: opts.saved ? S.mySig : "", upload: false });
    const go = document.getElementById("sa-go"), msg = document.getElementById("sa-msg"), bad = t => { msg.innerHTML = `<div class="amsg bad">${esc(t)}</div>`; };
    const ov = document.getElementById("overlay"), done = v => { ov.removeEventListener("click", off, true); resolve(v); };
    const off = e => { if (e.target.id === "overlay" || (e.target.closest && e.target.closest('#modal [data-a="close"]'))) done(null); };
    ov.addEventListener("click", off, true);
    go.addEventListener("click", async e => { e.preventDefault();
      const img = await pad.get(); if (!img) return bad("Please sign in the box first.");
      if (!document.getElementById("sa-agree").checked) return bad("Please tick the box to confirm you have reviewed and agree.");
      const keep = document.getElementById("sa-keep"); if (keep && keep.checked && !pad.usedSaved()) await sigSave(img, true);
      closeModal(); done(img); });
  });
}
async function sigSave(img, quiet) {
  const r = await sb.from("signatures").upsert({ user_id: ME.id, image: img, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (r.error) { toast(friendly(r.error)); return false; }
  S.mySig = img; if (IS("owner")) S.ownerSig = img; if (!quiet) toast("Signature saved"); return true;
}

/* ---------- My signature ---------- */
function sigManage(first) {
  if (S.sigOff) { toast(IS("owner") ? "Run update-023.sql in Supabase to switch on e-signatures." : "E-signatures aren't switched on yet."); return; }
  const use = IS("owner") ? "It is printed on every payslip, report, billing, payment request and proposal you approve or send." : IS("employee") ? "You can use it when you accept your payslips." : "Keep it on file. When you accept a billing or a proposal you sign fresh each time.";
  openModal(`<h2>${first ? "Add your e-signature" : "My signature"}</h2><p class="small muted" style="margin:0">${use} Only you can change it.</p>
    ${S.mySig ? `<div class="sig-current"><span class="small muted">Saved signature</span>${sigImg(S.mySig)}</div><p class="small" style="margin:0">Draw or upload below to replace it.</p>` : ""}
    <div id="ms-pad"></div><div id="ms-msg"></div>
    <div class="row end">${S.mySig ? `<button class="btn danger" data-a="sig-remove">Remove</button>` : "<div></div>"}<div class="row"><button class="btn" data-a="${first ? "sig-later" : "close"}">${first ? "Later" : "Cancel"}</button><button class="btn primary" data-a="sig-save">Save signature</button></div></div>`);
  S.sigPad = sigMount(document.getElementById("ms-pad"), { upload: true });
}
document.addEventListener("click", async e => {
  const el = e.target.closest && e.target.closest("[data-a^=sig-]"); if (!el) return;
  e.preventDefault(); e.stopPropagation(); const a = el.dataset.a;
  if (typeof PV !== "undefined" && PV && a !== "sig-later") { toast("This view is read only."); return; }
  try {
    if (a === "sig-open") sigManage(false);
    else if (a === "sig-later") { try { localStorage.setItem(SIG_LATER + ME.id, String(Date.now())); } catch (_) {} closeModal(); }
    else if (a === "sig-save") { const img = S.sigPad && await S.sigPad.get(); if (!img) { document.getElementById("ms-msg").innerHTML = `<div class="amsg bad">Please draw or upload your signature first.</div>`; return; }
      el.disabled = true; if (await sigSave(img)) { closeModal(); render(); } el.disabled = false; }
    else if (a === "sig-remove") { if (!el.dataset.armed) { el.dataset.armed = 1; el.textContent = "Click again to remove"; return; }
      const r = await sb.from("signatures").delete().eq("user_id", ME.id); if (r.error) throw r.error; S.mySig = ""; if (IS("owner")) S.ownerSig = ""; closeModal(); render(); toast("Signature removed"); }
  } catch (err) { toast(friendly(err)); el.disabled = false; }
}, true);

/* ---------- wiring ---------- */
function sigMountInline() { // pads that sit inside a page: billing acceptance, the client's proposal link
  const bs = document.getElementById("bill-sig"); if (bs && !bs.dataset.on) { bs.dataset.on = 1; BILL_PAD = sigMount(bs, {}); }
  const ps = document.getElementById("pub-sig"); if (ps && !ps.dataset.on) { ps.dataset.on = 1; PUB_PAD = sigMount(ps, {}); }
}
{ const r0 = render; render = function () { r0.apply(this, arguments); sigMountInline(); }; }
{ const l0 = loadAll; loadAll = async function () { const r = await l0.apply(this, arguments); await sigLoad(); return r; }; }
{ const b0 = buildNav; buildNav = function () { b0.apply(this, arguments);
  const s = document.getElementById("sync"), out = s && s.querySelector('[data-a="signout"]');
  if (out && !s.querySelector('[data-a="sig-open"]')) out.insertAdjacentHTML("beforebegin", `<a href="#" data-a="sig-open">My signature</a> · `); }; }
// First sign in: ask for a signature once (Later hides it for 30 days)
{ const r0 = render; let asked = false; render = function () { r0.apply(this, arguments);
  if (asked || !S.loaded || !ME || S.sigOff || S.mySig || (typeof PV !== "undefined" && PV) || document.getElementById("overlay").classList.contains("on")) return;
  asked = true; let later = 0; try { later = +localStorage.getItem(SIG_LATER + ME.id) || 0; } catch (_) {}
  if (Date.now() - later > 30 * 864e5) setTimeout(() => { if (!S.mySig && !document.getElementById("overlay").classList.contains("on")) sigManage(true); }, 400); }; }
{ const t0 = VIEWS.team; if (t0) VIEWS.team = function () { const h = t0.apply(this, arguments);
  return (IS("owner") && !S.sigOff ? `<div class="card dlremind" style="border-left-color:var(--brand)"><div><b>My e-signature</b><span class="small muted">${S.mySig ? "Saved. It goes on documents you approve or send." : "Not added yet. Add it so approved documents carry your signature."}</span></div>${S.mySig ? sigImg(S.mySig, "team-sig") : ""}<a href="#" class="btn sm" data-a="sig-open">${S.mySig ? "Change" : "Add my signature"}</a></div>` : "") + h; }; }
sigMountInline();
if (ROLE && S.loaded) { sigLoad().then(() => { buildNav(); render(); }); }

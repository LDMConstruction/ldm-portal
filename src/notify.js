/* ================================================================
   Email notifications (update-026 + the "notify" Supabase function)
   Team & Access > Email notifications: switch each email on or off, send yourself a test.
   The database emails people when something reaches their portal; this page only holds the settings.
   ================================================================ */
Object.assign(S, { notify: null, notifyErr: "", notifyLoading: false, notifyTest: "" });
const NOTIFY_TYPES = [
  ["client_report", "Clients", "A new weekly report is approved"],
  ["client_billing", "Clients", "A progress billing is sent"],
  ["client_payreq", "Clients", "A payment request is sent"],
  ["client_schedule", "Clients", "A construction schedule is waiting for their approval"],
  ["owner_schedule", "You", "A schedule is sent for your approval, or the client approves it or asks for changes"],
  ["owner_billing", "You", "A client accepts or questions a progress billing"],
  ["employee_schedule", "Employees", "A schedule they prepared is returned with notes, or approved"]];
const notifyFnUrl = () => ((window.LDM_CONFIG || {}).supabaseUrl || "").replace(/\/$/, "") + "/functions/v1/notify";
async function notifyLoad() {
  if (S.notifyLoading || !sb || !IS("owner")) return; S.notifyLoading = true;
  const r = await sb.from("notify_prefs").select("*").eq("id", 1).maybeSingle();
  S.notifyLoading = false;
  if (r.error) { S.notify = {}; S.notifyErr = /notify_prefs|relation|schema cache|does not exist/i.test(r.error.message || "") ? "missing" : friendly(r.error); render(); return; }
  S.notify = r.data || { prefs: {} }; S.notifyErr = "";
  const want = notifyFnUrl(); // tell the database where the email function lives
  if (want.startsWith("http") && S.notify.fn_url !== want) { const u = await sb.from("notify_prefs").update({ fn_url: want }).eq("id", 1); if (!u.error) S.notify.fn_url = want; }
  render();
}
function notifyCard() {
  if (!IS("owner")) return "";
  if (S.notify === null) { notifyLoad(); return `<div class="card"><h2>Email notifications</h2><div class="empty">Loading…</div></div>`; }
  if (S.notifyErr === "missing") return `<div class="card"><h2>Email notifications</h2><p style="margin:0">Run <b>update-026.sql</b> in Supabase to switch on email notifications.</p></div>`;
  const pr = S.notify.prefs || {}, on = k => pr[k] !== false;
  return `<div class="card"><h2>Email notifications</h2>
    <p class="small muted" style="margin-top:0">Emails come from your Gmail with a short message and an "Open in portal" button, never amounts. People can stop them from a link in each email. Setup: see <b>EMAIL-SETUP.md</b> in the portal's files (two one-time steps).</p>
    <div class="ntf">${NOTIFY_TYPES.map(([k, who, what]) => `<label class="checkrow"><input type="checkbox" data-ntf="${k}" ${on(k) ? "checked" : ""}> <span><b>${who}:</b> ${esc(what)}</span></label>`).join("")}</div>
    <div class="row" style="margin-top:10px"><button class="btn" data-a="ntf-test">Send me a test email</button><span class="small ${/^Sent/.test(S.notifyTest) ? "pos" : "neg"}">${esc(S.notifyTest)}</span></div></div>`;
}
document.addEventListener("change", async e => {
  const t = e.target; if (!t.dataset || !t.dataset.ntf) return;
  const prefs = { ...((S.notify || {}).prefs || {}), [t.dataset.ntf]: t.checked };
  const r = await sb.from("notify_prefs").update({ prefs, updated_at: new Date().toISOString() }).eq("id", 1);
  if (r.error) { toast(friendly(r.error)); t.checked = !t.checked; return; }
  S.notify.prefs = prefs; toast(t.checked ? "Email switched on" : "Email switched off");
});
document.addEventListener("click", async e => {
  const el = e.target.closest && e.target.closest('[data-a="ntf-test"]'); if (!el) return; e.preventDefault();
  el.disabled = true; S.notifyTest = "Sending…"; render();
  try {
    const r = await sb.functions.invoke("notify", { body: { event: "test" } });
    if (r.error) { let m = r.error.message || ""; try { const b = await r.error.context.json(); if (b && b.error) m = b.error; } catch (_) {} throw new Error(m); }
    S.notifyTest = `Sent to ${(r.data && r.data.to) || "your email"}. Check your inbox (and spam).`;
  } catch (err) { S.notifyTest = /Failed to send|not found|404|FunctionsFetchError|FunctionsHttpError/i.test(err.message || "") ? "The email function isn't set up yet. Follow EMAIL-SETUP.md, then try again." : "Couldn't send: " + (err.message || err); }
  render();
});
{ const t0 = VIEWS.team; if (t0) VIEWS.team = function () { const h = t0.apply(this, arguments); return h + notifyCard(); }; }
if (ROLE && S.loaded) render();

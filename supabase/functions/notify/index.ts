// LDM Portal: email notifications (Supabase Edge Function "notify").
// The database calls this when something reaches someone's portal (see update-026.sql). It looks up who should
// know, skips anyone who switched emails off, and sends a short email from the LDM Gmail with an "Open in portal" button.
// Secrets to set in Supabase (Edge Functions > notify > Secrets): GMAIL_USER, GMAIL_APP_PASSWORD, PORTAL_URL (optional).
import { createClient } from "npm:@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const PORTAL = (Deno.env.get("PORTAL_URL") || "https://ldmconstruction.github.io/ldm-portal/").replace(/#.*$/, "");
const GMAIL = Deno.env.get("GMAIL_USER") || "", PASS = (Deno.env.get("GMAIL_APP_PASSWORD") || "").replace(/\s+/g, "");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

async function prefs() { const { data } = await db.from("notify_prefs").select("*").eq("id", 1).maybeSingle(); return data || { prefs: {}, hook_secret: "", fn_url: "" }; }
async function hmac(secret: string, text: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text)));
  return Array.from(sig.slice(0, 16)).map(b => b.toString(16).padStart(2, "0")).join("");
}
async function people(ids: string[]) {
  if (!ids.length) return [];
  const { data } = await db.from("profiles").select("id, email, full_name, role, email_off").in("id", ids);
  return (data || []).filter(p => p.email && !p.email_off);
}
async function owners() { const { data } = await db.from("profiles").select("id").eq("role", "owner"); return (data || []).map(x => x.id); }
async function clientsOf(pid: string) {
  const { data: mem } = await db.from("project_members").select("user_id").eq("project_id", pid);
  const ids = (mem || []).map((x: any) => x.user_id); if (!ids.length) return [];
  const { data } = await db.from("profiles").select("id").in("id", ids).eq("role", "client");
  return (data || []).map((x: any) => x.id);
}
async function projectName(pid: string) { const { data } = await db.from("projects").select("name").eq("id", pid).maybeSingle(); return data?.name || "your project"; }

type Mail = { to: string[]; pref: string; subject: string; line: string; link: string; button: string };
async function build(ev: string, id: string): Promise<Mail[]> {
  const out: Mail[] = [];
  if (ev === "report_approved") {
    const { data: r } = await db.from("reports").select("project_id, week_start, week_end").eq("id", id).maybeSingle(); if (!r) return out;
    const pn = await projectName(r.project_id);
    out.push({ to: await clientsOf(r.project_id), pref: "client_report", subject: `New weekly report for ${pn}`, line: `Your weekly progress report for ${r.week_start} to ${r.week_end} is ready to read.`, link: "#reports", button: "Read the report" });
  } else if (ev === "billing_sent" || ev === "billing_reply") {
    const { data: b } = await db.from("progress_billings").select("project_id, billing_no, status").eq("id", id).maybeSingle(); if (!b) return out;
    const pn = await projectName(b.project_id);
    if (ev === "billing_sent") out.push({ to: await clientsOf(b.project_id), pref: "client_billing", subject: `Progress billing ${b.billing_no} for ${pn}`, line: `Progress Billing No. ${b.billing_no} is ready for your review. Please accept it or tell us what to check.`, link: "#billing", button: "Review the billing" });
    else out.push({ to: await owners(), pref: "owner_billing", subject: `${pn}: billing ${b.billing_no} ${b.status === "accepted" ? "accepted" : "questioned"} by the client`, line: b.status === "accepted" ? `The client accepted Progress Billing No. ${b.billing_no}.` : `The client raised a concern on Progress Billing No. ${b.billing_no}.`, link: "#billing", button: "Open in portal" });
  } else if (ev === "payreq_sent") {
    const { data: m } = await db.from("project_milestones").select("project_id, label, due_date").eq("id", id).maybeSingle(); if (!m) return out;
    const pn = await projectName(m.project_id);
    out.push({ to: await clientsOf(m.project_id), pref: "client_payreq", subject: `Payment request for ${pn}: ${m.label}`, line: `A payment request (${m.label}) is on your portal${m.due_date ? `, due ${m.due_date}` : ""}.`, link: "#billing", button: "View the request" });
  } else if (ev.startsWith("schedule_")) {
    const { data: s } = await db.from("schedules").select("project_id, rev, prepared_by, owner_note, client_note").eq("id", id).maybeSingle(); if (!s) return out;
    const pn = await projectName(s.project_id), rev = `Rev ${s.rev}`, prep = s.prepared_by ? [s.prepared_by] : [];
    const own = await owners(), prepNotOwner = prep.filter(x => !own.includes(x));
    if (ev === "schedule_review") out.push({ to: own, pref: "owner_schedule", subject: `${pn}: construction schedule ${rev} waiting for your approval`, line: `A construction schedule (${rev}) was sent to you for approval.`, link: "#schedules", button: "Review the schedule" });
    if (ev === "schedule_returned") out.push({ to: prepNotOwner, pref: "employee_schedule", subject: `${pn}: schedule ${rev} returned with notes`, line: `Engr. Lester returned the construction schedule${s.owner_note ? `: "${s.owner_note}"` : "."}`, link: "#schedules", button: "Open the schedule" });
    if (ev === "schedule_client") {
      out.push({ to: await clientsOf(s.project_id), pref: "client_schedule", subject: `Your construction schedule for ${pn}`, line: "Your construction schedule is ready. Please review it and approve it on your portal.", link: "#schedule", button: "Review the schedule" });
      out.push({ to: prepNotOwner, pref: "employee_schedule", subject: `${pn}: schedule ${rev} approved and sent to the client`, line: "Engr. Lester approved the construction schedule and sent it to the client.", link: "#schedules", button: "Open the schedule" });
    }
    if (ev === "schedule_changes") {
      out.push({ to: own, pref: "owner_schedule", subject: `${pn}: client asked for changes to schedule ${rev}`, line: `The client asked for changes${s.client_note ? `: "${s.client_note}"` : "."}`, link: "#schedules", button: "Open the schedule" });
      out.push({ to: prepNotOwner, pref: "employee_schedule", subject: `${pn}: client asked for changes to schedule ${rev}`, line: `The client asked for changes${s.client_note ? `: "${s.client_note}"` : "."}`, link: "#schedules", button: "Open the schedule" });
    }
    if (ev === "schedule_approved") {
      out.push({ to: own, pref: "owner_schedule", subject: `${pn}: client approved schedule ${rev}`, line: "The client signed and approved the construction schedule.", link: "#schedules", button: "Open the schedule" });
      out.push({ to: prepNotOwner, pref: "employee_schedule", subject: `${pn}: client approved schedule ${rev}`, line: "The client signed and approved the construction schedule.", link: "#schedules", button: "Open the schedule" });
    }
  }
  return out;
}

function html(name: string, line: string, link: string, button: string, unsub: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;background:#f4f6f6;padding:24px"><div style="max-width:520px;margin:auto;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e3e7e7">
  <div style="background:#111;color:#fff;padding:14px 20px;font-weight:bold;letter-spacing:.04em">LDM CONSTRUCTION <span style="color:#0fb5ad">·</span> <span style="font-weight:normal;font-size:13px">Project Portal</span></div>
  <div style="padding:22px 20px;color:#111;font-size:15px;line-height:1.5"><p style="margin:0 0 10px">Hi ${esc(name)},</p><p style="margin:0 0 18px">${esc(line)}</p>
  <a href="${link}" style="display:inline-block;background:#0fb5ad;color:#fff;text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:8px">${esc(button)}</a>
  <p style="margin:22px 0 0;color:#667;font-size:12px">Sign in to your LDM portal to see the details.</p></div>
  <div style="padding:12px 20px;border-top:1px solid #eef1f1;color:#889;font-size:11px">LDM Construction OPC · 2F Mandaue Foam Bldg, Shaw Boulevard, Mandaluyong City${unsub ? ` · <a href="${unsub}" style="color:#889">Stop these emails</a>` : ""}</div></div></div>`;
}

async function send(list: { to: string; subject: string; html: string; text: string }[]) {
  if (!GMAIL || !PASS) throw new Error("Email isn't set up yet: add GMAIL_USER and GMAIL_APP_PASSWORD in Supabase secrets.");
  const c = new SMTPClient({ connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: GMAIL, password: PASS } } });
  try { for (const m of list) await c.send({ from: `LDM Construction <${GMAIL}>`, to: m.to, subject: m.subject, content: m.text, html: m.html }); }
  finally { await c.close(); }
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url), P = await prefs();
  // Unsubscribe link from an email
  if (req.method === "GET" && url.searchParams.get("unsub")) {
    const uid = url.searchParams.get("unsub")!, ok = (await hmac(P.hook_secret, uid)) === url.searchParams.get("t");
    if (ok) await db.from("profiles").update({ email_off: true }).eq("id", uid);
    return new Response(`<!doctype html><meta name="viewport" content="width=device-width"><body style="font-family:Arial;padding:40px;text-align:center"><h2>${ok ? "You won't get these emails anymore." : "This link isn't valid."}</h2><p>You can still see everything on your LDM portal.</p></body>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  let body: any = {}; try { body = await req.json(); } catch (_) {}
  // A test email from the owner's portal (signed in)
  if (body.event === "test") {
    const auth = req.headers.get("Authorization") || "";
    const { data: u } = await db.auth.getUser(auth.replace(/^Bearer /, ""));
    const { data: me } = u?.user ? await db.from("profiles").select("email, full_name, role").eq("id", u.user.id).maybeSingle() : { data: null };
    if (!me || me.role !== "owner") return json({ error: "Only the owner can send a test email." }, 403);
    try { await send([{ to: me.email, subject: "LDM portal: test email", text: "Email notifications are working.", html: html(me.full_name || "Engr. Lester", "Email notifications are working. Clients and your team will get emails like this one.", PORTAL, "Open the portal", "") }]); return json({ ok: true, to: me.email }); }
    catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
  }
  // From the database (update-026 triggers)
  if (!P.hook_secret || req.headers.get("x-ldm-hook") !== P.hook_secret) return json({ error: "not allowed" }, 401);
  const mails = await build(String(body.event || ""), String(body.id || ""));
  const on = (k: string) => (P.prefs || {})[k] !== false;
  const queue: { to: string; subject: string; html: string; text: string }[] = [];
  for (const m of mails) {
    if (!on(m.pref)) continue;
    for (const p of await people([...new Set(m.to)])) {
      const unsub = P.fn_url ? `${P.fn_url}?unsub=${p.id}&t=${await hmac(P.hook_secret, p.id)}` : "";
      const link = PORTAL + m.link;
      queue.push({ to: p.email, subject: `LDM Construction: ${m.subject}`, text: `${m.line}\n\nOpen your portal: ${link}`, html: html(p.full_name || "there", m.line, link, m.button, unsub) });
    }
  }
  if (!queue.length) return json({ ok: true, sent: 0 });
  try { await send(queue); return json({ ok: true, sent: queue.length }); }
  catch (e) { console.error(e); return json({ error: String((e as Error).message || e) }, 500); }
});

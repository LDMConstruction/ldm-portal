/* ================================================================
   Construction schedules: Gantt charts (update-026)
   * The team (employees on the project, or the owner) generates a schedule from a few criteria. Tasks come from the
     project's construction phases and their checklist items, linked by the critical path method (CPM): each line
     starts after other lines finish or start, with a lag in work days. A negative lag (or "after it starts") lets works overlap.
   * Flow: draft -> review (owner) -> client (client signs) -> approved. The owner can return it; the client can ask for changes.
   * During construction the team turns on "Actual" per line (started, finished, % done). Line % feed the project's phase progress.
   * Planned by today vs actual decides behind / on track / ahead (3 day tolerance) and the forecast turnover.
   * Clients see the planned bars, the % done and the Today line only.
   ================================================================ */
Object.assign(S, { schedules: null, schedErr: "", schedLoading: false, schedId: "", schedMode: "week", schedNew: false });
let SD = null;            // schedule being edited (a copy)
let SD_DIRTY = false;
const SCH_LATE = 3;       // days of tolerance before a project counts as behind / ahead
const SCH_ACK = "I acknowledge that this is an ideal schedule and may be revised due to unforeseen conditions, including weather, permits, material availability, or changes I request.";
const SCH_STAT = { draft: ["Draft", "draft"], review: ["Waiting for Engr. Lester's approval", "rev"], returned: ["Returned with notes", "rev"], client: ["Waiting for the client's approval", "client"], changes: ["Client asked for changes", "rev"], approved: ["Approved", "ok"], superseded: ["Replaced by a newer revision", "draft"] };
const schUid = () => Math.random().toString(36).slice(2, 9);
const schIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const schD = s => new Date(s + "T00:00:00");
const schFmt = (s, y) => s ? schD(s).toLocaleDateString("en-US", y ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" }) : "";
const schCan = () => IS("owner") || IS("employee");

/* ---------- work-day calendar: Mon to Sat (or Mon to Fri), Philippine holidays skipped ---------- */
function schEaster(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da); }
function schHolidays(y, mode) {
  const out = new Set(); if (mode === "none") return out;
  const add = (m, d) => out.add(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  const e = schEaster(y), off = n => { const x = new Date(e); x.setDate(x.getDate() + n); out.add(schIso(x)); };
  add(1, 1); off(-3); off(-2); add(4, 9); add(5, 1); add(6, 12); add(11, 30); add(12, 25); add(12, 30);
  const lm = new Date(y, 8, 0); while (lm.getDay() !== 1) lm.setDate(lm.getDate() - 1); out.add(schIso(lm)); // National Heroes Day, last Monday of August
  if (mode === "all") { off(-1); add(8, 21); add(11, 1); add(11, 2); add(12, 8); add(12, 24); add(12, 31); }
  return out;
}
function schCal(c) {
  const key = [c.start, c.workdays, c.holidays].join("|"); if (schCal.k === key) return schCal.v;
  const cal = [], hol = {}, d = schD(c.start || schIso(new Date()));
  while (cal.length < 1600) { const y = d.getFullYear(); if (!hol[y]) hol[y] = schHolidays(y, c.holidays || "regular"); const dw = d.getDay(), iso = schIso(d);
    if (dw !== 0 && !(dw === 6 && +c.workdays === 5) && !hol[y].has(iso)) cal.push(iso); d.setDate(d.getDate() + 1); }
  schCal.k = key; schCal.v = cal; return cal;
}
const schIdx = (cal, iso) => { let lo = 0, hi = cal.length - 1; if (!iso || iso <= cal[0]) return 0; while (lo < hi) { const m = (lo + hi) >> 1; if (cal[m] < iso) lo = m + 1; else hi = m; } return lo; };

/* ---------- standard sequence (base durations in work days for a 170 sqm two storey house) ---------- */
const SCH_TPL = {
  "Site clearing": [4, []], "Temporary facilities": [5, [["Site clearing", "SS", 2]]], "Layout and staking": [3, [["Site clearing", "FS", 0]]],
  "Removal of existing works": [8, [["Temporary facilities", "FS", 0]]], "Hauling of debris": [4, [["Removal of existing works", "SS", 3]]],
  "Excavation and footings": [15, [["Layout and staking", "FS", 0], ["Hauling of debris", "FS", 0]]],
  "Columns": [20, [["Excavation and footings", "SS", 8]]], "Beams and slabs": [25, [["Columns", "SS", 6]]],
  "Stairs": [8, [["Beams and slabs", "SS", 12]]], "Roof framing": [10, [["Beams and slabs", "FS", 0]]],
  "Roofing installation": [12, [["Roof framing", "FS", 0]]], "CHB laying": [30, [["Columns", "SS", 12]]], "Plastering": [25, [["CHB laying", "SS", 8]]],
  "Electrical roughing": [25, [["CHB laying", "SS", 5]]], "Plumbing and sanitary roughing": [30, [["Excavation and footings", "SS", 5]]],
  "Mechanical and aircon roughing": [10, [["Plastering", "SS", 5]]],
  "Ceiling works": [15, [["Roofing installation", "FS", 0], ["Electrical roughing", "FS", 0]]],
  "Tile works": [20, [["Plastering", "FS", 0], ["Ceiling works", "SS", 5]]], "Painting": [20, [["Ceiling works", "SS", 8], ["Tile works", "SS", 5]]],
  "Doors and windows": [12, [["Painting", "SS", 5]]], "Fixtures and accessories": [10, [["Painting", "SS", 10]]],
  "Punchlist works": [8, [["Painting", "FS", 0], ["Doors and windows", "FS", 0], ["Fixtures and accessories", "FS", 0]]], "Final cleaning": [3, [["Punchlist works", "FS", 0]]],
  "Documents submission": [5, [["Punchlist works", "SS", 0]]], "Inspection": [3, [["Documents submission", "FS", 0]]], "Permit release": [5, [["Inspection", "FS", 0]]],
  "Turnover inspection": [2, [["Final cleaning", "FS", 0]]], "As built documents": [5, [["Punchlist works", "SS", 0]]], "Keys, manuals and warranties": [1, [["Turnover inspection", "FS", 0]]]
};
const SCH_STRUCT = new Set(["Columns", "Beams and slabs", "Stairs", "Excavation and footings"]);
const schConsPhases = p => planOf(p).filter(s => s.name === "Construction Phase" || s.name === "Project Close Out").flatMap(s => s.ids);
function schSuggestMonths(area, storeys) { return Math.max(3, Math.min(24, Math.round(2.5 + (+area || 0) / 45 + Math.max(0, (+storeys || 1) - 1) * 0.5))); }
function schDefaultCrit(p) {
  const ap = new Set(applicable(p)); const scope = schConsPhases(p).filter(ph => ap.has(ph) && ph !== "Occupancy Permit");
  return { start: p.mobilizationDate || p.startDate || schIso(new Date()), area: 150, storeys: 2, months: 0, workdays: 6, holidays: "regular", scope };
}

/* Build the lines from the project's phases and items, link them, then scale every duration so the critical path fits the target. */
/* ---------- project types: what changes from the standard house sequence ---------- */
// on/off: phases ticked by default · f: duration factor per phase · skip: standard lines left out · add: [name, phase, days, links, must finish before]
const SCH_TYPES = {
  house: { name: "New house (residential)" },
  reno: { name: "Renovation", on: ["Demolition"], f: { "Mobilization": 0.6, "Structural": 0.45, "Roofing & Masonry": 0.6, "MEPF Roughing": 0.8, "Finishing": 0.9 }, skip: ["Stairs"],
    add: [["Protection of existing areas", "Mobilization", 3, [["Site clearing", "SS", 0]], ["Removal of existing works"]], ["Structural repairs and retrofitting", "Structural", 10, [["Removal of existing works", "FS", 0]], ["Columns"]]] },
  commercial: { name: "Commercial building", f: { "Structural": 1.2, "MEPF Roughing": 1.4, "Finishing": 1.1 },
    add: [["Fire protection roughing", "MEPF Roughing", 20, [["CHB laying", "SS", 10]], ["Ceiling works"]], ["Fire detection and alarm (FDAS)", "MEPF Roughing", 12, [["Electrical roughing", "SS", 10]], ["Ceiling works"]],
      ["Electrical service entrance and genset", "MEPF Roughing", 10, [["Electrical roughing", "SS", 15]], ["Punchlist works"]], ["Inspections and utility connections", "Punchlist", 10, [["Fixtures and accessories", "FS", 0]], ["Turnover inspection"]]] },
  fitout: { name: "Interior fit-out", on: ["Demolition"], off: ["Structural", "Roofing & Masonry"], f: { "Mobilization": 0.5, "MEPF Roughing": 0.7 },
    add: [["Hoarding and site protection", "Mobilization", 3, [["Site clearing", "SS", 0]], []], ["Partitions and drywall", "Finishing", 15, [["Removal of existing works", "FS", 0]], ["Ceiling works", "Electrical roughing"]],
      ["Built-ins and millwork", "Finishing", 15, [["Painting", "SS", 5]], ["Punchlist works"]], ["Furniture and loose fixtures", "Finishing", 5, [["Painting", "FS", 0]], ["Punchlist works"]]] },
  extension: { name: "Extension or addition", on: ["Demolition"], f: { "Structural": 0.7, "Roofing & Masonry": 0.8, "Finishing": 0.85 },
    add: [["Protection of occupied areas", "Mobilization", 3, [["Site clearing", "SS", 0]], []], ["Tie-in to the existing structure", "Structural", 6, [["Columns", "SS", 5]], ["Beams and slabs"]],
      ["Tie-in of roofing and utilities", "Roofing & Masonry", 5, [["Roofing installation", "SS", 3]], ["Ceiling works"]]] },
  steel: { name: "Warehouse or steel structure", f: { "Structural": 0.8, "Roofing & Masonry": 0.8, "Finishing": 0.6 }, skip: ["Columns", "Beams and slabs", "Stairs", "Plastering"],
    add: [["Steel columns and rafters erection", "Structural", 20, [["Excavation and footings", "FS", 0]], ["Roof framing"]], ["Slab on grade", "Structural", 12, [["Steel columns and rafters erection", "SS", 8]], ["Tile works"]],
      ["Wall cladding", "Roofing & Masonry", 15, [["Roofing installation", "SS", 5]], ["Painting"]]] } };
const SCH_WET = /excavat|footing|column|beam|slab|roof|clearing|pool|landscap|fence|pil|retaining|basement|steel/i; // works the rain slows down
const SCH_MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function schParseDate(t, after) {
  const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?/i); if (!m) return null;
  const mo = SCH_MONTHS[m[1].slice(0, 3).toLowerCase()], d = +m[2]; let y = m[3] ? +m[3] : schD(after || schIso(new Date())).getFullYear();
  let iso = schIso(new Date(y, mo, d)); if (!m[3] && after && iso <= after) iso = schIso(new Date(y + 1, mo, d)); return iso;
}
// Read the description. Each finding: key, what was found, what it does, and the change it makes when generating.
function schUnderstand(crit) {
  const t = (crit.desc || "").trim(), out = [], used = []; if (!t) return { items: [{ key: "rain", label: "Rainy season (Jun to Nov)", text: "excavation, structural and roofing works in those months get 15% more days", fx: { rain: 1 } }], unused: [] };
  const hit = (key, re, label, text, fx) => { const m = t.match(re); if (m) { out.push({ key, label: typeof label === "function" ? label(m) : label, text, fx }); used.push(re); } return m; };
  hit("storeys", /\b(\d)\s*-?\s*(storey|story|stories|storeys|floors?|palapag)\b/i, m => `${m[1]} storey${+m[1] > 1 ? "s" : ""}`, "sets the number of storeys", { storeys: 1 });
  hit("bungalow", /\bbungalow\b/i, "Bungalow", "sets one storey", { storeys1: 1 });
  hit("area", /\b(\d{2,5})\s*(sqm|sq\.?\s*m|square met)/i, m => `${m[1]} sqm`, "sets the floor area", { area: 1 });
  hit("start", /\b(start(?:s|ing)?|mobiliz\w*)\b[^.,;]*?\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(,?\s*\d{4})?/i, m => `Start ${schFmt(schParseDate(m[0]), true)}`, "sets construction start", { start: 1 });
  hit("deadline", /\b(before|by|until|not later than|turn ?over (?:on|by)?|deadline)\b[^.,;]*?\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(,?\s*\d{4})?/i, m => `Turnover by ${schFmt(schParseDate(m[0], crit.start), true)}`, "sets the target so the schedule fits", { deadline: 1 });
  hit("nosun", /\bno\s+sunday|mon(day)?\s*(to|-)\s*sat/i, "No Sunday work", "work days Mon to Sat", { workdays: 6 });
  hit("nosat", /\bno\s+saturday|weekdays only|mon(day)?\s*(to|-)\s*fri/i, "No Saturday work", "work days Mon to Fri", { workdays: 5 });
  hit("roofdeck", /roof\s*deck|terrace|rooftop/i, "Roof deck", "adds roof deck waterproofing and finishing", { add: [["Roof deck waterproofing", "Roofing & Masonry", 8, [["Beams and slabs", "FS", 0]], ["Tile works"]], ["Roof deck finishing", "Finishing", 10, [["Tile works", "SS", 5]], ["Punchlist works"]]] });
  hit("pool", /\bpool\b|swimming/i, "Pool", "adds pool works alongside the house", { add: [["Pool excavation and structure", "Structural", 20, [["Excavation and footings", "SS", 10]], []], ["Pool tiling and equipment", "Finishing", 15, [["Pool excavation and structure", "FS", 5]], ["Punchlist works"]]] });
  hit("basement", /basement|silong/i, "Basement", "adds basement excavation, shoring and waterproofing; structural works take 25% longer", { f: { "Structural": 1.25 }, add: [["Basement excavation and shoring", "Structural", 15, [["Layout and staking", "FS", 0]], ["Excavation and footings"]], ["Basement waterproofing", "Structural", 8, [["Basement excavation and shoring", "SS", 8]], ["Columns"]]] });
  hit("mezz", /mezzanine|loft/i, "Mezzanine", "adds mezzanine framing", { add: [["Mezzanine framing", "Structural", 10, [["Columns", "SS", 10]], ["Ceiling works"]]] });
  hit("lift", /elevator|\blift\b/i, "Elevator", "adds elevator installation (allow for supplier lead time)", { add: [["Elevator installation", "MEPF Roughing", 20, [["Beams and slabs", "FS", 0]], ["Punchlist works"]]] });
  hit("solar", /solar/i, "Solar panels", "adds solar installation after roofing", { add: [["Solar panels installation", "Finishing", 5, [["Roofing installation", "FS", 0]], ["Punchlist works"]]] });
  hit("genset", /generator|genset/i, "Generator", "adds generator set installation", { add: [["Generator set installation", "MEPF Roughing", 5, [["Electrical roughing", "SS", 15]], ["Punchlist works"]]] });
  hit("septic", /septic|poso negro|\bstp\b|sewage/i, "Septic tank or STP", "adds it with the footings", { add: [["Septic tank and sewage works", "Structural", 8, [["Excavation and footings", "SS", 5]], ["Punchlist works"]]] });
  hit("fence", /fence|gate|perimeter|bakod/i, "Fence and gate", "adds perimeter fence and gate works", { add: [["Perimeter fence and gate", "Finishing", 12, [["CHB laying", "SS", 10]], ["Punchlist works"]]] });
  hit("landscape", /landscap|garden|lawn|hardscape/i, "Landscaping", "adds landscaping near the end", { add: [["Landscaping", "Finishing", 10, [["Painting", "SS", 10]], ["Punchlist works"]]] });
  hit("slope", /slope|sloping|hillside|retaining/i, "Sloping site", "adds slope protection or retaining wall; structural works take 15% longer", { f: { "Structural": 1.15 }, add: [["Slope protection and retaining wall", "Structural", 12, [["Excavation and footings", "SS", 0]], ["Columns"]]] });
  hit("piles", /soft soil|poor soil|pile|piling|reclaimed/i, "Soft soil / piling", "adds piling works before the footings", { add: [["Piling works", "Structural", 15, [["Layout and staking", "FS", 0]], ["Excavation and footings"]]] });
  hit("access", /narrow|limited access|tight (site|lot)|congested|no parking|small lot|inner lot/i, "Narrow lot, limited access", "structural and masonry works take 10% longer", { f: { "Structural": 1.1, "Roofing & Masonry": 1.1 } });
  const sup = t.match(/(client|owner)[^.;]*?(suppl|provid|furnish|buy|purchase)[^.;]*/i);
  if (sup) { const SUP = [[/cabinet|kitchen|millwork/i, "cabinets", "Fixtures and accessories|cabinet|millwork|built-in"], [/light/i, "lighting", "Fixtures and accessories|light"], [/fixture|sanitary|faucet/i, "fixtures", "Fixtures and accessories"],
      [/tile/i, "tiles", "Tile works"], [/door|window/i, "doors and windows", "Doors and windows"], [/appliance/i, "appliances", "Fixtures and accessories"], [/aircon|air con/i, "aircon units", "Mechanical and aircon"]].filter(([re]) => re.test(sup[0]));
    const what = SUP.length ? SUP : [[0, "items", "Fixtures and accessories"]];
    out.push({ key: "supply", label: `Client-supplied ${what.map(x => x[1]).join(", ").replace(/, ([^,]*)$/, " and $1")}`, text: `${[...new Set(what.flatMap(x => x[2].split("|")[0]))].join(", ")} wait for delivery (10 work days lead time)`, fx: { lead: what.map(x => x[2]) } }); used.push(/(client|owner)[^.;]*?(suppl|provid|furnish|buy|purchase)/i); }
  out.push({ key: "rain", label: "Rainy season (Jun to Nov)", text: "excavation, structural and roofing works in those months get 15% more days", fx: { rain: 1 } });
  const unused = t.split(/[.,;\n]+/).map(x => x.trim()).filter(x => x.length > 2 && !/^\d+$/.test(x) && !used.some(re => re.test(x)) && !/^(and|with|the|a)$/i.test(x));
  return { items: out, unused };
}
function schSuggestMonthsC(c) { return schSuggestMonths(c.area, c.storeys) * (({ reno: 0.6, fitout: 0.45, extension: 0.7, commercial: 1.25, steel: 0.75 })[c.type] || 1); }

/* Build the lines from the project's phases and items, link them, then scale every duration so the critical path fits the target. */
function schGenerate(p, crit, old) {
  const U = schUnderstand(crit), on = U.items.filter(x => !(crit.off || []).includes(x.key)), fx = Object.assign({}, ...on.map(x => x.fx));
  const T = SCH_TYPES[crit.type] || SCH_TYPES.house, factor = {};
  // criteria set by the description
  const tx = crit.desc || "";
  if (fx.storeys) { const m = tx.match(/\b(\d)\s*-?\s*(storey|story|stories|storeys|floors?|palapag)\b/i); if (m) crit.storeys = +m[1]; }
  if (fx.storeys1) crit.storeys = 1;
  if (fx.area) { const m = tx.match(/\b(\d{2,5})\s*(sqm|sq\.?\s*m|square met)/i); if (m) crit.area = +m[1]; }
  if (fx.start) { const m = tx.match(/\b(start(?:s|ing)?|mobiliz\w*)\b[^.,;]*/i); const d = m && schParseDate(m[0]); if (d) crit.start = d; }
  if (fx.workdays) crit.workdays = fx.workdays;
  let deadline = null; if (fx.deadline) { const m = tx.match(/\b(before|by|until|not later than|turn ?over (?:on|by)?|deadline)\b[^.,;]*/i); deadline = m && schParseDate(m[0], crit.start); }
  on.forEach(x => Object.entries((x.fx && x.fx.f) || {}).forEach(([ph, v]) => factor[ph] = (factor[ph] || 1) * v));
  Object.entries(T.f || {}).forEach(([ph, v]) => factor[ph] = (factor[ph] || 1) * v);
  const keep = {}; (old && old.lines || []).forEach(l => { if (l.edited && l.it) keep[l.ph + "/" + l.it] = l; });
  const stages = crit.scope.map(ph => ({ ph, name: phaseName(p, ph) })), lines = [], byName = {}, skip = new Set(T.skip || []);
  stages.forEach(st => {
    const its = (itemsOf(p, st.ph).length ? itemsOf(p, st.ph) : standardItems(st.ph)).filter(it => !skip.has(it.name) || itemsOf(p, st.ph).length && !standardItems(st.ph).some(x => x.name === it.name));
    (its.length ? its : [{ id: "", name: st.name }]).forEach(it => {
      const k = keep[st.ph + "/" + it.id];
      const t = SCH_TPL[it.name] || [8, null];
      let u = t[0]; if (SCH_STRUCT.has(it.name)) u *= 1 + 0.35 * (Math.max(1, +crit.storeys || 1) - 1);
      const l = k ? { ...k, deps: [] } : { id: schUid(), ph: st.ph, it: it.id || null, name: it.name, dur: u, deps: [], pin: null, ms: false, edited: false, act: null };
      l._tpl = t[1]; l._keep = !!k; lines.push(l); byName[it.name] = l;
    });
  });
  // links: from the standard sequence; anything unknown follows the line before it
  lines.forEach((l, i) => {
    const want = (l._tpl || []).map(([n, t, lag]) => byName[n] && byName[n] !== l ? { id: byName[n].id, t, lag } : null).filter(Boolean);
    l.deps = want.length ? want : (i > 0 ? [{ id: lines[i - 1].id, t: "FS", lag: 0 }] : []);
  });
  // scale the standard sequence to the target duration
  const target0 = Math.round((+crit.months || schSuggestMonthsC(crit)) * (+crit.workdays === 5 ? 22 : 26));
  const len = schCPM({ criteria: crit, lines }).finish || 1, k = target0 / len;
  crit.k = Math.round(k * 1000) / 1000;
  lines.forEach(l => { if (!l._keep) l.dur = Math.max(1, Math.round(l.dur * k * (factor[l.ph] || 1))); l.deps.forEach(d => { d.lag = Math.round(d.lag * k); }); });
  // works added by the project type and the description
  const adds = (T.add || []).concat(...on.map(x => (x.fx && x.fx.add) || []));
  adds.forEach(([name, ph, u, deps, before]) => {
    if (byName[name] || lines.some(l => l.name.toLowerCase() === name.toLowerCase())) return;
    const st = stages.find(x => x.ph === ph) || stages.find(x => x.ph === "Finishing") || stages[stages.length - 1]; if (!st) return;
    const l = { id: schUid(), ph: st.ph, it: null, name, dur: Math.max(1, Math.round(u * k * (factor[st.ph] || 1))), deps: [], pin: null, ms: false, edited: false, act: null };
    l.deps = deps.map(([n, t, lag]) => byName[n] ? { id: byName[n].id, t, lag: Math.round(lag * k) } : null).filter(Boolean);
    if (!l.deps.length) { const prev = lines.filter(x => x.ph === st.ph).pop() || lines[lines.length - 1]; if (prev) l.deps = [{ id: prev.id, t: "FS", lag: 0 }]; }
    const at = lines.map((x, i) => [x, i]).filter(([x]) => x.ph === st.ph).pop(); lines.splice(at ? at[1] + 1 : lines.length, 0, l); byName[name] = l;
    (before || []).forEach(n => { const b = byName[n]; if (b && b !== l) b.deps.push({ id: l.id, t: "FS", lag: 0 }); });
  });
  // client-supplied items wait for delivery
  if (fx.lead) lines.forEach(l => { if (fx.lead.some(w => new RegExp(w, "i").test(l.name)) && l.deps.length && l.note !== "client supplied") { l.deps.forEach(d => d.lag += 10); l.note = "client supplied"; } });
  // turnover milestone
  const succ = new Set(lines.flatMap(l => l.deps.map(d => d.id)));
  lines.push({ id: schUid(), ph: stages.length ? stages[stages.length - 1].ph : "", it: null, name: "Turnover", dur: 0, deps: lines.filter(l => !succ.has(l.id)).map(l => ({ id: l.id, t: "FS", lag: 0 })), pin: null, ms: true, edited: false, act: null });
  // the rainy season: weather-exposed works starting June to November take 15% longer
  if (fx.rain) { const c = schCPM({ criteria: crit, lines }); lines.forEach(l => { if (l.ms || l._keep || !SCH_WET.test(l.name)) return; const mo = +c.n[l.id].start.slice(5, 7); if (mo >= 6 && mo <= 11) l.dur = Math.max(l.dur + 1, Math.round(l.dur * 1.15)); }); }
  // a deadline: squeeze or stretch everything to fit it
  let fit = null;
  if (deadline) { const cal = schCal(crit), want = schIdx(cal, deadline) + 1, now = schCPM({ criteria: crit, lines }).finish;
    if (want > 10 && now) { const r = want / now; if (r < 1) lines.forEach(l => { if (!l._keep && !l.ms) l.dur = Math.max(1, Math.round(l.dur * r)); l.deps.forEach(d => { d.lag = Math.round(d.lag * r); }); }); fit = { deadline, ratio: Math.min(1, r) }; crit.months = 0; } }
  lines.forEach(l => { delete l._tpl; delete l._keep; });
  if (fit) { const end = schCPM({ criteria: crit, lines }).end; fit.end = end; fit.spare = Math.round((schD(deadline) - schD(end)) / 864e5); }
  return { stages, lines, fit };
}
// how the description would play out, for the "What the portal understood" list
function schUnderstoodHtml(s) {
  const crit = s.criteria || {}, U = schUnderstand(crit), off = crit.off || [], p = schProj(s.project_id);
  if (!crit.desc && !crit.type) return "";
  let fitTxt = "";
  if (U.items.some(x => x.key === "deadline") && !off.includes("deadline") && p) { try { const g = schGenerate(p, JSON.parse(JSON.stringify(crit)), s); if (g.fit) fitTxt = g.fit.spare >= 0 ? ` · fits, ending ${schFmt(g.fit.end, true)} (${g.fit.spare} days to spare)${g.fit.ratio < 0.8 ? ` <b class="neg">but only by cutting the usual durations to ${Math.round(g.fit.ratio * 100)}%: plan for bigger crews</b>` : ""}` : ` · <b class="neg">too tight: ends ${schFmt(g.fit.end, true)}, ${-g.fit.spare} days late</b>`; } catch (e) {} }
  return `<div class="sg-understood"><b>What the portal understood</b> <span class="small muted">untick anything that's wrong, then generate</span><div class="sg-und-list">
    ${U.items.map(x => `<label class="checkrow"><input type="checkbox" data-und="${x.key}" ${off.includes(x.key) ? "" : "checked"}> <span><b>${esc(x.label)}</b> · ${esc(x.text)}${x.key === "deadline" ? fitTxt : ""}</span></label>`).join("")}</div>
    ${U.unused.length ? `<p class="small muted" style="margin:8px 0 0">Not used: ${U.unused.map(u => `<i>"${esc(u)}"</i>`).join(", ")}. Add these yourself after generating if they matter.</p>` : ""}</div>`;
}

/* ---------- critical path method ---------- */
function schCPM(s) {
  const lines = s.lines || [], cal = schCal(s.criteria || {}), byId = {}, n = {};
  lines.forEach(l => { byId[l.id] = l; n[l.id] = { es: 0, ef: 0, ls: 0, lf: 0, tf: 0, crit: false }; });
  // order lines so every line comes after the lines it depends on (links that would loop are ignored)
  const order = [], state = {}, bad = new Set();
  const visit = (l, path) => { if (state[l.id] === 2) return; if (state[l.id] === 1) return; state[l.id] = 1;
    (l.deps || []).forEach(d => { const p = byId[d.id]; if (!p) return; if (state[p.id] === 1) { bad.add(l.id + ">" + p.id); return; } visit(p); });
    state[l.id] = 2; order.push(l); };
  lines.forEach(l => visit(l));
  const ok = (l, d) => byId[d.id] && !bad.has(l.id + ">" + d.id);
  order.forEach(l => { let es = l.pin ? schIdx(cal, l.pin) : 0;
    (l.deps || []).forEach(d => { if (!ok(l, d)) return; const p = n[d.id]; es = Math.max(es, (d.t === "SS" ? p.es : p.ef) + (+d.lag || 0)); });
    n[l.id].es = Math.max(0, es); n[l.id].ef = n[l.id].es + Math.max(0, +l.dur || 0); });
  const workEnd = Math.max(0, ...lines.filter(l => !l.ms).map(l => n[l.id].ef));
  lines.filter(l => l.ms && l.auto !== false).forEach(l => { n[l.id].es = n[l.id].ef = Math.max(n[l.id].es, workEnd); }); // turnover sits at the end of the last work
  const finish = Math.max(0, ...lines.map(l => n[l.id].ef));
  lines.forEach(l => { n[l.id].lf = finish; });
  order.slice().reverse().forEach(l => { const me = n[l.id]; me.ls = me.lf - Math.max(0, +l.dur || 0);
    (l.deps || []).forEach(d => { if (!ok(l, d)) return; const p = n[d.id], pl = byId[d.id];
      const lim = d.t === "SS" ? me.ls - (+d.lag || 0) + Math.max(0, +pl.dur || 0) : me.ls - (+d.lag || 0); if (lim < p.lf) p.lf = lim; }); });
  lines.forEach(l => { const x = n[l.id]; x.ls = x.lf - Math.max(0, +l.dur || 0); x.tf = x.ls - x.es; x.crit = x.tf <= 0;
    x.start = l.ms ? cal[Math.max(0, x.es - 1)] : cal[x.es]; x.end = l.ms ? x.start : cal[Math.max(x.es, x.ef - 1)]; });
  return { n, finish, cal, start: cal[0], end: cal[Math.max(0, finish - 1)], loops: bad.size };
}

/* ---------- progress: planned by today vs actual ---------- */
const schWork = s => (s.lines || []).filter(l => !l.ms && +l.dur > 0);
const schItem = (p, l) => p && l.it ? itemsOf(p, l.ph).find(it => it.id === l.it) : null;
// A line tied to a project checklist item shares that item's %: updating either page updates both.
function schActPct(l, s) {
  const p = s && S.projects.find(x => x.id === s.project_id);
  if (p && schItem(p, l)) return Math.max(0, Math.min(100, +((p.phaseProgress || {})[l.ph + "/" + l.it]) || 0));
  const a = l.act || {}; return a.f ? 100 : Math.max(0, Math.min(100, +a.pct || 0));
}
// Weight of a line: from the costs (the same weights as Project Progress) once every line is tied to a costed item, otherwise its work days.
function schWeights(s) {
  const p = S.projects.find(x => x.id === s.project_id), L = schWork(s), out = {};
  const costMode = p && p.phasePlan && p.phasePlan.costWeights && L.length && L.every(l => schItem(p, l));
  if (!costMode) { L.forEach(l => out[l.id] = +l.dur); return out; }
  const phs = [...new Set(L.map(l => l.ph))], pw = {}; phs.forEach(ph => pw[ph] = Math.max(0, wPhase(p, ph)));
  const pTot = phs.reduce((a, ph) => a + pw[ph], 0) || 1;
  phs.forEach(ph => { const its = L.filter(l => l.ph === ph), iw = its.map(l => Math.max(0, +(schItem(p, l).w) || 0)), iTot = iw.reduce((a, v) => a + v, 0);
    its.forEach((l, i) => out[l.id] = pw[ph] / pTot * (iTot ? iw[i] / iTot : 1 / its.length) * 1000); });
  return out;
}
function schPlannedAt(s, c, idx, W) { W = W || schWeights(s); const L = schWork(s), tot = L.reduce((a, l) => a + W[l.id], 0); if (!tot) return 0;
  return L.reduce((a, l) => { const x = c.n[l.id]; return a + W[l.id] * Math.max(0, Math.min(+l.dur, idx - x.es)) / +l.dur; }, 0) / tot * 100; }
function schStatus(s) {
  const c = schCPM(s), L = schWork(s), W = schWeights(s), tot = L.reduce((a, l) => a + W[l.id], 0) || 1, today = schIso(new Date());
  const ti = schIdx(c.cal, today) + (c.cal[schIdx(c.cal, today)] === today ? 1 : 0); // count today as worked once it is a work day
  const actual = L.reduce((a, l) => a + W[l.id] * schActPct(l, s), 0) / tot, planned = schPlannedAt(s, c, ti, W);
  const started = today >= c.start;
  // the work day on which the plan reaches today's actual: behind (positive) or ahead (negative) by that many work days
  let at = 0; if (actual >= 99.999) at = c.finish; else { let lo = 0, hi = c.finish; while (lo < hi) { const m = (lo + hi) >> 1; if (schPlannedAt(s, c, m, W) < actual) lo = m + 1; else hi = m; } at = lo; }
  let wd = started ? ti - at : 0; if (actual >= 99.999 && wd < 0) wd = Math.min(0, wd);
  const forecast = c.cal[Math.max(0, Math.min(c.cal.length - 1, c.finish - 1 + wd))];
  const days = Math.round((schD(c.end) - schD(forecast)) / -864e5); // calendar days later (+) or earlier (-)
  const st = !started ? "notyet" : actual >= 99.999 ? "done" : days > SCH_LATE ? "behind" : days < -SCH_LATE ? "ahead" : "ontrack";
  const late = L.filter(l => { const x = c.n[l.id], a = schActPct(l, s); return a < 100 && (ti >= x.ef || (ti > x.es && a + 0.001 < (ti - x.es) / +l.dur * 100 - 10)); });
  return { c, actual, planned, days, forecast, st, late, started, W, inprog: L.filter(l => { const a = schActPct(l, s); return a > 0 && a < 100; }) };
}
const SCH_ST = { behind: ["Behind", "bad"], ontrack: ["On track", "ok"], ahead: ["Ahead", "ahead"], done: ["Completed", "ok"], notyet: ["Not started", "draft"] };

/* ---------- data ---------- */
async function schLoad() {
  if (S.schedLoading || !sb) return; S.schedLoading = true;
  const r = await sb.from("schedules").select("*").order("created_at", { ascending: false });
  S.schedLoading = false;
  if (r.error) { S.schedules = []; S.schedErr = /schedules|relation|schema cache|does not exist/i.test(r.error.message || "") ? "missing" : friendly(r.error); }
  else { S.schedules = r.data || []; S.schedErr = ""; }
  render();
}
const schOf = id => (S.schedules || []).find(x => x.id === id);
const schProj = pid => S.projects.find(p => p.id === pid) || { id: pid, name: projName(pid) };
const schApproved = pid => (S.schedules || []).find(x => x.project_id === pid && x.status === "approved");
const schOpenFor = pid => (S.schedules || []).filter(x => x.project_id === pid && !["approved", "superseded"].includes(x.status));
function schEditable(s) { if (!s || !schCan()) return false; return ["draft", "returned", "changes"].includes(s.status) || (IS("owner") && s.status === "review"); }

/* ---------- the chart ---------- */
function schChart(s, o) {
  o = o || {}; const c = schCPM(s), mode = o.mode || S.schedMode, edit = !!o.edit, client = !!o.client, showAct = !!o.actual && !client, canAct = !!o.canActual;
  const today = schIso(new Date()), showPct = !edit && (s.status === "approved" || o.showPct);
  const p = S.projects.find(x => x.id === s.project_id), costs = IS("owner") && !client && !o.print && p ? schCosts(p) : null, showCost = !!costs;
  let start = schD(c.start || today), end = schD(c.end || today); end.setDate(end.getDate() + 7);
  if (mode === "week") { while (start.getDay() !== 1) start.setDate(start.getDate() - 1); }
  else { start = new Date(start.getFullYear(), start.getMonth(), 1); end = new Date(end.getFullYear(), end.getMonth() + 1, 1); }
  const days = Math.max(7, Math.round((end - start) / 864e5));
  const COLS = { dt: 56, days: 40, cost: 96, pct: 40, act: 64, ctl: 76 };
  const labW = o.lab || ((client ? 200 : 210) + COLS.dt * 2 + (edit ? COLS.days + COLS.ctl : 0) + (showCost ? COLS.cost : 0) + (showPct ? COLS.pct : 0) + (canAct ? COLS.act : 0));
  const avail = Math.max(520, ((document.getElementById("view") || {}).clientWidth || 1000) - labW - (o.side ? 400 : 40));
  const ppd = o.fit ? o.fit / days : mode === "week" ? 12 : Math.max(2.2, Math.min(9, avail / days)), W = Math.round(days * ppd);
  const x = iso => Math.round((schD(iso) - start) / 864e5 * ppd);
  const cols = [];
  if (mode === "week") { const d = new Date(start); let k = 1; while (d < end) { cols.push({ l: x(schIso(d)), w: 7 * ppd, t: `W${k}`, b: schFmt(schIso(d)) }); d.setDate(d.getDate() + 7); k++; } }
  else { const d = new Date(start); while (d < end) { const nx = new Date(d.getFullYear(), d.getMonth() + 1, 1); cols.push({ l: x(schIso(d)), w: (nx - d) / 864e5 * ppd, t: d.toLocaleDateString("en-US", { month: "short", year: "numeric" }), b: "" }); d.setTime(nx); } }
  const grid = `background-image:${cols.map(() => `linear-gradient(#eef1f1,#eef1f1)`).join(",")};background-size:${cols.map(() => "1px 100%").join(",")};background-position:${cols.map(cc => cc.l + "px 0").join(",")};background-repeat:no-repeat`;
  const tdX = today >= schIso(start) && today < schIso(end) ? x(today) + ppd / 2 : null;
  const tline = tdX != null && !edit ? `<span class="sg-today" style="left:${tdX}px"></span>` : "";
  const pc = (v, late) => `<span class="sg-pc ${late ? "late" : ""}">${Math.round(v)}%</span>`;
  const st = s.status === "approved" ? schStatus(s) : null, ti = st ? schIdx(c.cal, today) : 0, Wt = st ? st.W : schWeights(s);
  const lateOf = l => { if (!st) return false; const a = schActPct(l, s); return a < 100 && ti > c.n[l.id].es && a + 0.001 < Math.min(100, (ti - c.n[l.id].es) / Math.max(1, +l.dur) * 100) - 10; };
  const dt = (v, b) => `<span class="sg-dt">${b ? `<b>${schFmt(v)}</b>` : schFmt(v)}</span>`;
  const costOf = l => costs ? schLineCost(p, costs, l) : 0;
  const money = v => v ? "₱" + Math.round(v).toLocaleString("en-US") : "";
  const costIn = l => `<span class="sg-cost"><input type="number" min="0" step="1000" data-cost="${l.id}" value="${costOf(l) || ""}" placeholder="₱ cost" aria-label="Cost of ${esc(l.name)}"></span>`;
  let h = `<div class="sg ${o.fit ? "sg-print" : ""}" style="--lw:${labW}px;--tw:${W}px"><div class="sg-scroll"><div class="sg-in">
    <div class="sg-row sg-head"><div class="sg-lab"><span class="sg-nm">${client ? "Work" : "Line"}</span><span class="sg-dt">Start</span><span class="sg-dt">End</span>${edit ? `<span class="sg-days">Days</span>` : ""}${showCost ? `<span class="sg-cost">Cost</span>` : ""}${showPct ? `<span class="sg-pc">Done</span>` : ""}${canAct ? `<span class="sg-actw"></span>` : ""}${edit ? `<span class="sg-ctlw"></span>` : ""}</div><div class="sg-track">${cols.map(cc => `<span class="sg-col" style="left:${cc.l}px;width:${cc.w}px">${cc.t}${cc.b ? `<b>${cc.b}</b>` : ""}</span>`).join("")}${tdX != null && !edit ? `<span class="sg-ttag" style="left:${tdX}px">Today</span>` : ""}</div></div>`;
  (s.stages || []).forEach((sg, si) => {
    const L = s.lines.filter(l => l.ph === sg.ph && !l.ms), Lw = L.filter(l => +l.dur > 0);
    const a = L.length ? L.map(l => c.n[l.id].start).sort()[0] : null, b = L.length ? L.map(l => c.n[l.id].end).sort().pop() : null;
    const tot = Lw.reduce((q, l) => q + (Wt[l.id] || 0), 0) || 1, ap = Lw.reduce((q, l) => q + (Wt[l.id] || 0) * schActPct(l, s), 0) / tot;
    const pp = st ? Lw.reduce((q, l) => q + (Wt[l.id] || 0) * Math.max(0, Math.min(+l.dur, ti - c.n[l.id].es)) / +l.dur, 0) / tot * 100 : 0;
    const sc = costs ? L.reduce((q, l) => q + costOf(l), 0) : 0;
    h += `<div class="sg-row sg-stage"><div class="sg-lab"><span class="sg-nm" ${edit ? `data-a="sg-rename" data-i="${si}" title="Rename"` : ""}>${esc(sg.name)}</span>${a ? dt(a, 1) + dt(b, 1) : `<span class="sg-dt"></span><span class="sg-dt"></span>`}${edit ? `<span class="sg-days"></span>` : ""}${showCost ? `<span class="sg-cost sum">${money(sc)}</span>` : ""}${showPct ? pc(ap, st && ap < pp - 3) : ""}${canAct ? `<span class="sg-actw"></span>` : ""}${edit ? `<span class="sg-ctl"><button data-a="sg-stup" data-i="${si}" aria-label="Move stage up">↑</button><button data-a="sg-stdn" data-i="${si}" aria-label="Move stage down">↓</button><button data-a="sg-stdel" data-i="${si}" aria-label="Remove stage">✕</button></span>` : ""}</div>
      <div class="sg-track" style="${grid}">${a ? `<span class="sg-sbar" style="left:${x(a)}px;width:${Math.max(4, x(b) - x(a) + ppd)}px"></span>` : ""}${tline}</div></div>`;
    L.forEach(l => {
      const n = c.n[l.id], act = l.act || {}, late = lateOf(l), on = !!act.on;
      const bar = `<span class="sg-bar ${n.crit && !client ? "crit" : ""} ${edit && l.edited ? "edited" : ""}" ${edit ? `data-bar="${l.id}"` : ""} style="left:${x(n.start)}px;width:${Math.max(ppd, x(n.end) - x(n.start) + ppd)}px" title="${esc(l.name)}: ${schFmt(n.start)} to ${schFmt(n.end)} · ${l.dur} work days${n.crit ? " · critical" : ""}">${edit ? '<i class="sg-grab"></i>' : ""}</span>`;
      const abar = showAct && act.s ? `<span class="sg-abar ${act.f ? "" : "open"}" style="left:${x(act.s)}px;width:${Math.max(ppd, x(act.f || today) - x(act.s) + ppd)}px"></span>` : "";
      h += `<div class="sg-row ${showAct ? "tall" : ""}"><div class="sg-lab sub"><span class="sg-nm" ${edit ? `data-a="sg-line" data-id="${l.id}" title="Edit this line"` : ""}>${esc(l.name)}</span>${dt(n.start)}${dt(n.end)}${edit ? `<span class="sg-days">${l.dur} d</span>` : ""}${showCost ? costIn(l) : ""}${showPct ? pc(schActPct(l, s), late) : ""}${canAct ? `<button class="sg-tog ${on ? "on" : ""}" data-a="sg-acttog" data-id="${l.id}" aria-pressed="${on}"><s></s>Actual</button>` : ""}${edit ? `<span class="sg-ctl"><button data-a="sg-up" data-id="${l.id}" aria-label="Move up">↑</button><button data-a="sg-dn" data-id="${l.id}" aria-label="Move down">↓</button><button data-a="sg-del" data-id="${l.id}" aria-label="Remove">✕</button></span>` : ""}</div>
        <div class="sg-track" style="${grid}">${bar}${abar}${tline}</div></div>`;
      if (canAct && on) h += `<div class="sg-row sg-actrow"><div class="sg-lab sub"><label>Started <input type="date" data-act="s" data-id="${l.id}" value="${esc(act.s || "")}"></label><label>Finished <input type="date" data-act="f" data-id="${l.id}" value="${esc(act.f || "")}"></label><label>Done <input type="number" min="0" max="100" step="5" data-act="pct" data-id="${l.id}" value="${Math.round(schActPct(l, s))}" style="width:58px"> %</label></div><div class="sg-track" style="${grid}">${tline}</div></div>`;
    });
    if (edit) h += `<div class="sg-row sg-add"><div class="sg-lab sub"><a href="#" data-a="sg-addline" data-i="${si}">+ Add line</a></div><div class="sg-track" style="${grid}"></div></div>`;
  });
  s.lines.filter(l => l.ms).forEach(l => { const n = c.n[l.id];
    h += `<div class="sg-row sg-ms"><div class="sg-lab"><span class="sg-nm" ${edit ? `data-a="sg-line" data-id="${l.id}"` : ""}>◆ ${esc(l.name)}</span>${dt(n.start, 1)}<span class="sg-dt"></span></div><div class="sg-track" style="${grid}"><span class="sg-dia" style="left:${x(n.start) + ppd / 2}px"></span><span class="sg-dl" style="left:${x(n.start)}px">${esc(l.name)} · ${schFmt(n.start)}</span>${tline}</div></div>`; });
  if (edit) h += `<div class="sg-row sg-add"><div class="sg-lab"><a href="#" data-a="sg-addstage">+ Add stage</a></div><div class="sg-track" style="${grid}"></div></div>`;
  h += `</div></div></div>`;
  h += `<div class="legend sg-legend"><span><i style="background:var(--brand)"></i>Planned</span>${client ? "" : `<span><i style="background:#0b6f6a"></i>Critical path</span>`}${showAct ? `<span><i style="background:#2b3a3a"></i>Actual, finished</span><span><i class="sg-open-i"></i>Actual, ongoing</span>` : ""}${edit ? `<span><i style="background:#fff;outline:2px dashed #111"></i>Moved by hand</span>` : `<span><i style="background:var(--red,#e0464d);width:2px"></i>Today</span>`}${showPct ? `<span><b style="color:var(--accent)">%</b> done${client ? "" : ` · <b style="color:#c0353b">%</b> behind plan`}</span>` : ""}</div>`;
  if (!o.fit) { schChart.ppd = ppd; schChart.start = schIso(start); }
  return h;
}
/* ---------- pages ---------- */
function vSchedules() {
  if (S.schedules === null) { schLoad(); return `<div class="empty">Loading…</div>`; }
  if (S.schedErr === "missing") return `<div class="head"><div><h1>Schedules</h1></div></div><div class="card"><p style="margin:0">${IS("owner") ? "Run <b>update-026.sql</b> in Supabase to switch on construction schedules." : "Schedules aren't switched on yet."}</p></div>`;
  const projs = S.projects.filter(p => ACTIVE.has(p.status) || p.status === "Ongoing" || schApproved(p.id));
  const rows = projs.map(p => ({ p, s: schApproved(p.id), open: schOpenFor(p.id) })).filter(r => r.s || r.open.length);
  const withSt = rows.filter(r => r.s).map(r => ({ ...r, st: schStatus(r.s) }));
  const cnt = k => withSt.filter(r => r.st.st === k);
  const waiting = (S.schedules || []).filter(x => x.status === (IS("owner") ? "review" : "returned"));
  const noSched = projs.filter(p => !schApproved(p.id) && !schOpenFor(p.id).length);
  const order = { behind: 0, ontrack: 1, notyet: 2, ahead: 3, done: 4 };
  return `<div class="head"><div><h1>Schedules</h1><p class="sub">Construction schedules (Gantt charts), planned against actual as of today. Behind means more than ${SCH_LATE} days late.</p></div>
    <div class="row"><button class="btn primary" data-a="sg-new">New schedule</button></div></div>
  <div class="grid-tiles">
    <div class="tile ${cnt("behind").length ? "hot" : ""}"><span class="k">Behind schedule</span><span class="v">${cnt("behind").length}</span><span class="h">${cnt("behind").map(r => esc(r.p.name)).join(", ") || "none"}</span></div>
    <div class="tile"><span class="k">On track</span><span class="v">${cnt("ontrack").length}</span><span class="h">within ${SCH_LATE} days of plan</span></div>
    <div class="tile"><span class="k">Ahead</span><span class="v">${cnt("ahead").length}</span><span class="h">${cnt("ahead").map(r => esc(r.p.name)).join(", ") || "none"}</span></div>
    <div class="tile"><span class="k">${IS("owner") ? "Waiting for your approval" : "Returned to the team"}</span><span class="v">${waiting.length}</span><span class="h">${waiting.map(w => esc(schProj(w.project_id).name)).join(", ") || "none"}</span></div>
  </div>
  <div class="card scroll"><h2>Approved schedules</h2>${withSt.length ? `<table><thead><tr><th>Project</th><th>Status</th><th class="num">Planned by today</th><th class="num">Actual</th><th>Progress vs plan</th><th class="num">Behind / ahead</th><th>Late lines</th><th>Turnover</th></tr></thead><tbody>
    ${withSt.sort((a, b) => order[a.st.st] - order[b.st.st] || b.st.days - a.st.days).map(({ p, s, st }) => `<tr class="click" data-a="sg-open" data-id="${s.id}"><td><b>${esc(p.name)}</b><div class="small muted">Rev ${s.rev} · updated ${fmtD((s.updated_at || s.created_at || "").slice(0, 10))}</div></td><td><span class="st ${SCH_ST[st.st][1]}">${SCH_ST[st.st][0]}</span></td>
      <td class="num">${Math.round(st.planned)}%</td><td class="num">${Math.round(st.actual)}%</td><td><div class="sg-mini"><i style="width:${Math.min(100, st.actual)}%"></i><b style="left:${Math.min(100, st.planned)}%"></b></div></td>
      <td class="num ${st.st === "behind" ? "neg" : st.st === "ahead" ? "blue" : ""}">${!st.started ? "–" : st.days > 0 ? `${st.days} day${st.days > 1 ? "s" : ""} behind` : st.days < 0 ? `${-st.days} day${st.days < -1 ? "s" : ""} ahead` : "on plan"}</td>
      <td class="small">${st.late.map(l => esc(l.name)).slice(0, 3).join(", ") || `<span class="muted">none</span>`}</td><td class="small">${schFmt(st.c.end, true)}${st.forecast !== st.c.end && st.started ? ` → <b class="${st.days > 0 ? "neg" : "blue"}">${schFmt(st.forecast)}</b>` : ""}</td></tr>`).join("")}
  </tbody></table><p class="small muted" style="margin:8px 0 0">The black tick is where the project should be today; the teal bar is where it is. The forecast turnover moves with the actual progress your team logs.</p>` : `<div class="empty">No approved schedules yet.</div>`}</div>
  <div class="card scroll"><h2>In preparation</h2>${(S.schedules || []).filter(x => !["approved", "superseded"].includes(x.status)).length ? `<table><thead><tr><th>Project</th><th>Revision</th><th>Status</th><th>Prepared by</th><th>Updated</th></tr></thead><tbody>
    ${(S.schedules || []).filter(x => !["approved", "superseded"].includes(x.status)).map(x => `<tr class="click" data-a="sg-open" data-id="${x.id}"><td><b>${esc(schProj(x.project_id).name)}</b></td><td>Rev ${x.rev}</td><td><span class="st ${SCH_STAT[x.status][1]}">${SCH_STAT[x.status][0]}</span></td><td class="small">${esc(nameOf(x.prepared_by))}</td><td class="small">${fmtD((x.updated_at || x.created_at || "").slice(0, 10))}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">Nothing in preparation.${noSched.length ? ` ${noSched.length} active project${noSched.length > 1 ? "s have" : " has"} no schedule yet.` : ""}</div>`}</div>`;
}

function vSchedule() {
  if (S.schedules === null) { schLoad(); return `<div class="empty">Loading…</div>`; }
  if (IS("client")) return vClientSchedule();
  if (S.schedNew) return schNewPage();
  const s0 = schOf(S.schedId); if (!s0) return `<div class="empty">Schedule not found. <a href="#schedules">Back to schedules</a></div>`;
  const p = schProj(s0.project_id), editable = schEditable(s0);
  if (editable && (!SD || SD.id !== s0.id)) { SD = JSON.parse(JSON.stringify(s0)); SD_DIRTY = false; schHistReset(); }
  const s = editable ? SD : s0, stt = SCH_STAT[s.status] || ["", "draft"];
  if (S.schedPreview === s.id) { schReadCrit(); return schClientView(s, true); }
  const c = schCPM(s), crit = s.criteria || {};
  const back = `<a href="#schedules" class="small" data-a="sg-back">← Schedules</a>`;
  const modeSeg = `<div class="seg"><button class="${S.schedMode === "week" ? "on" : ""}" data-a="sg-mode" data-m="week">Weekly</button><button class="${S.schedMode === "month" ? "on" : ""}" data-a="sg-mode" data-m="month">Monthly</button></div>`;
  const others = (S.schedules || []).filter(x => x.project_id === s.project_id && x.id !== s.id);
  const history = others.length ? `<div class="card"><h2>Other revisions</h2>${others.map(x => `<div class="row" style="justify-content:space-between;border-bottom:1px solid #f0f2f2;padding:6px 0"><a href="#" data-a="sg-open" data-id="${x.id}">Rev ${x.rev}</a><span class="st ${SCH_STAT[x.status][1]}">${SCH_STAT[x.status][0]}</span></div>`).join("")}</div>` : "";
  const notes = `${s.owner_note && ["returned", "review", "draft"].includes(s.status) ? `<div class="card sg-note"><b>Notes from Engr. Lester:</b> ${esc(s.owner_note)}</div>` : ""}${s.client_note && s.status === "changes" ? `<div class="card sg-note"><b>The client asked for changes:</b> ${esc(s.client_note)}</div>` : ""}`;
  if (editable) {
    const ap = new Set(applicable(p)), phs = schConsPhases(p);
    const inp = (id, label, v, extra) => `<label class="f" for="${id}">${label}<input id="${id}" ${extra || ""} value="${esc(v ?? "")}"></label>`;
    return `<div class="head"><div>${back}<h1>Construction Schedule · ${esc(p.name)}</h1><p class="sub">Rev ${s.rev} · <span class="st ${stt[1]}">${stt[0]}</span>${c.loops ? ` · <span class="neg">${c.loops} link${c.loops > 1 ? "s" : ""} loop back and ${c.loops > 1 ? "are" : "is"} ignored</span>` : ""}</p></div>
      <div class="row"><button class="btn" data-a="sg-preview" data-id="${s.id}">Preview as client</button><button class="btn" data-a="sg-pdf" data-id="${s.id}">Download PDF</button><button class="btn" data-a="sg-save">Save draft</button>${IS("owner") ? `<button class="btn primary" data-a="sg-approve">Approve and send to client</button>` : `<button class="btn primary" data-a="sg-send">Send to Engr. Lester for approval</button>`}${s.status !== "review" ? `<button class="btn danger" data-a="sg-delete">Delete draft</button>` : `<button class="btn" data-a="sg-return">Return with notes</button>`}</div></div>
    ${notes}
    <div class="card"><h2>Criteria · the portal builds the schedule from these</h2>
      <div class="fg sg-crit"><label class="f" for="sg-type">Project type<select id="sg-type">${Object.entries(SCH_TYPES).map(([k, t]) => `<option value="${k}" ${(crit.type || "house") === k ? "selected" : ""}>${t.name}</option>`).join("")}</select></label>${inp("sg-start", "Construction start", crit.start, 'type="date"')}${inp("sg-area", "Floor area (sqm)", crit.area, 'type="number" min="10" step="1"')}
        <label class="f" for="sg-storeys">Storeys<select id="sg-storeys">${[1, 2, 3, 4, 5].map(n => `<option ${+crit.storeys === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label class="f" for="sg-months">Target duration<select id="sg-months"><option value="0">Suggested: ${Math.max(2, Math.round(schSuggestMonthsC(crit)))} months</option>${Array.from({ length: 22 }, (_, i) => i + 3).map(n => `<option value="${n}" ${+crit.months === n ? "selected" : ""}>${n} months</option>`).join("")}</select></label>
        <label class="f" for="sg-wd">Work days<select id="sg-wd"><option value="6" ${+crit.workdays !== 5 ? "selected" : ""}>Mon to Sat</option><option value="5" ${+crit.workdays === 5 ? "selected" : ""}>Mon to Fri</option></select></label>
        <label class="f" for="sg-hol">Holidays<select id="sg-hol"><option value="regular" ${crit.holidays === "regular" ? "selected" : ""}>Skip PH regular holidays</option><option value="all" ${crit.holidays === "all" ? "selected" : ""}>Skip regular and special holidays</option><option value="none" ${crit.holidays === "none" ? "selected" : ""}>Work through holidays</option></select></label></div>
      <label class="f" for="sg-desc" style="margin-top:12px">Tell the portal about this project <span class="small muted" style="font-weight:400">optional · not shown to the client</span>
        <textarea id="sg-desc" rows="3" placeholder="e.g. 2-storey with roof deck and small pool, narrow lot with limited access, client supplies the kitchen cabinets, needs turnover before Dec 15. No Sunday work.">${esc(crit.desc || "")}</textarea></label>
      <div id="sg-und">${schUnderstoodHtml(s)}</div>
      <div class="f" style="margin-top:10px">Scope (the project's construction phases)<div class="chips">${phs.filter(ph => ap.has(ph)).map(ph => `<button type="button" class="chip ${(crit.scope || []).includes(ph) ? "on" : ""}" data-a="sg-scope" data-ph="${esc(ph)}">${esc(phaseName(p, ph))}</button>`).join("")}</div></div>
      <div class="row" style="margin-top:12px">${s.lines.length ? "" : schUndoBtns()}<button class="btn teal" data-a="sg-gen">${s.lines.length ? "Generate again" : crit.desc ? "Generate schedule from these" : "Generate schedule"}</button><span class="small muted">${s.lines.length ? "Lines you moved or changed by hand are kept. " : ""}Tasks are linked by the critical path method; works overlap where they can.</span></div></div>
    ${s.lines.length ? `<div class="sg-tool">${modeSeg}${schUndoBtns()}<span class="small muted">Drag a bar to move it, drag its right end to change the work days, or click a line's name to edit its dates and links. ↑ ↓ move · ✕ remove.</span></div>
    ${schSummary(s, c)}${schChart(s, { edit: true })}` : `<div class="card"><div class="empty">Set the criteria, then click Generate schedule.</div></div>`}${history}`;
  }
  // read-only for the team: waiting for the client, approved (with actual progress), or an old revision
  const isApp = s.status === "approved", st = isApp ? schStatus(s) : null;
  return `<div class="head"><div>${back}<h1>Construction Schedule · ${esc(p.name)}</h1><p class="sub">Rev ${s.rev} · <span class="st ${stt[1]}">${stt[0]}</span>${s.client_sig_at ? ` · signed by ${esc(s.client_name || "the client")}, ${fmtDT(s.client_sig_at)}` : ""}</p></div>
    <div class="row"><button class="btn" data-a="sg-preview" data-id="${s.id}">Preview as client</button><button class="btn" data-a="sg-pdf" data-id="${s.id}">Download PDF</button>${isApp ? `<span class="st ${SCH_ST[st.st][1]}">${SCH_ST[st.st][0]}${st.started && st.days ? ` · ${Math.abs(st.days)} day${Math.abs(st.days) > 1 ? "s" : ""}` : ""}</span><button class="btn" data-a="sg-revise">Revise schedule (Rev ${s.rev + 1})</button>` : ""}${IS("owner") && s.status === "client" ? `<button class="btn" data-a="sg-unsend">Take back from client</button>` : ""}</div></div>
  ${notes}
  ${isApp ? `<div class="grid-tiles"><div class="tile"><span class="k">Planned by today</span><span class="v">${Math.round(st.planned)}%</span><span class="h">of the whole schedule</span></div>
    <div class="tile ${st.st === "behind" ? "hot" : ""}"><span class="k">Actual accomplishment</span><span class="v">${Math.round(st.actual)}%</span><span class="h">${st.started ? (st.actual >= st.planned ? `${Math.round(st.actual - st.planned)} points ahead` : `${Math.round(st.planned - st.actual)} points behind`) : "construction hasn't started"}</span></div>
    <div class="tile"><span class="k">Lines in progress</span><span class="v">${st.inprog.length}</span><span class="h">${st.inprog.map(l => esc(l.name)).slice(0, 2).join(", ") || "none"}</span></div>
    <div class="tile"><span class="k">Turnover</span><span class="v" style="font-size:20px">${schFmt(c.end, true)}</span><span class="h">${st.started && st.forecast !== c.end ? `forecast <b class="${st.days > 0 ? "neg" : "blue"}">${schFmt(st.forecast, true)}</b> at this pace` : "as approved"}</span></div></div>${schSummary(s, c, true)}` : schSummary(s, c)}
  <div class="sg-tool">${modeSeg}${isApp ? `<span class="small muted">Turn on <b>Actual</b> on a line to enter when the work started and finished, and how much is done. It updates the project's phase progress too.</span>` : ""}</div>
  ${schChart(s, { actual: isApp, canActual: isApp, showPct: isApp })}${history}`;
}
function schSummary(s, c, costOnly) {
  const L = schWork(s), cr = L.filter(l => c.n[l.id].crit), p = S.projects.find(x => x.id === s.project_id);
  const miss = schCan() && schEditable(s) ? schMissingItems(s) : [];
  const costs = IS("owner") && p ? schCosts(p) : null, tot = costs ? L.reduce((a, l) => a + schLineCost(p, costs, l), 0) : 0, ctr = costs ? fin(p).constrC : 0;
  const money = v => "₱" + Math.round(v).toLocaleString("en-US");
  return `${miss.length ? `<div class="card sg-note" style="border-left-color:var(--brand)"><div class="row" style="justify-content:space-between"><span><b>${miss.length} checklist item${miss.length > 1 ? "s" : ""} from Projects & Phases ${miss.length > 1 ? "aren't" : "isn't"} in the schedule yet:</b> ${miss.slice(0, 4).map(m => esc(m.it.name)).join(", ")}${miss.length > 4 ? "…" : ""}</span><button class="btn sm teal" data-a="sg-addmissing">Add ${miss.length > 1 ? "them" : "it"}</button></div></div>` : ""}
  ${costs ? `<div class="sg-sum sg-costsum"><span>Costs entered <b>${money(tot)}</b>${ctr ? ` of the construction contract <b>${money(ctr)}</b>${Math.abs(ctr - tot) >= 1 ? ` · <span class="${tot > ctr ? "neg" : "muted"}">${tot > ctr ? "over by" : "still to assign"} ${money(Math.abs(ctr - tot))}</span>` : ` · <span class="pos">matches</span>`}` : ""}</span><span class="small muted">Weights in Project Progress are worked out from these costs. Only you see the amounts.</span><button class="btn sm" data-a="sg-split">Split the construction contract</button></div>` : ""}
  ${costOnly ? "" : `<div class="sg-sum"><span>Construction <b>${schFmt(c.start, true)}</b> to <b>${schFmt(c.end, true)}</b></span><span><b>${c.finish}</b> work days · about <b>${Math.max(1, Math.round((schD(c.end) - schD(c.start)) / 864e5 / 30.4))}</b> months</span><span><b>${L.length}</b> lines · <b>${cr.length}</b> on the critical path</span></div>`}`;
}
function schNewPage() {
  const projs = S.projects.filter(p => !["Proposal", "Completed", "Terminated"].includes(p.status));
  return `<div class="head"><div><a href="#schedules" class="small" data-a="sg-back">← Schedules</a><h1>New construction schedule</h1><p class="sub">Choose the project. The schedule starts at construction start, from its construction phases.</p></div></div>
  <div class="card"><label class="f" for="sg-proj" style="max-width:420px">Project<select id="sg-proj">${projs.map(p => `<option value="${p.id}">${esc(p.name)}${schApproved(p.id) ? " (has an approved schedule)" : ""}</option>`).join("")}</select></label>
  <div class="row" style="margin-top:12px"><button class="btn primary" data-a="sg-create">Create schedule</button><button class="btn" data-a="sg-back">Cancel</button></div>
  ${IS("employee") ? `<p class="small muted" style="margin:10px 0 0">You can make schedules for the projects you are assigned to.</p>` : ""}</div>`;
}

/* ---------- client ---------- */
function vClientSchedule() {
  const mine = (S.schedules || []).filter(x => ["client", "approved"].includes(x.status));
  if (!mine.length) return `<div class="head"><div><h1>Construction Schedule</h1></div></div><div class="card"><div class="empty">Your construction schedule will appear here once construction is about to start.</div></div>`;
  return schClientView((S.schedId && mine.find(x => x.id === S.schedId)) || mine.find(x => x.status === "client") || mine[0]);
}
// What the client sees. preview: the team looking at a schedule before it is sent (nothing can be signed).
function schClientView(s, preview) {
  const p = schProj(s.project_id), c = schCPM(s), pending = preview ? s.status !== "approved" : s.status === "client", mode = S.schedModeC || "month";
  const dis = preview ? "disabled" : "";
  const modeSeg = `<div class="seg"><button class="${mode === "week" ? "on" : ""}" data-a="sg-mode" data-m="week">Weekly</button><button class="${mode === "month" ? "on" : ""}" data-a="sg-mode" data-m="month">Monthly</button></div>`;
  const bar = preview ? `<div class="sg-prevbar"><span><b>Preview as client.</b> This is exactly what ${esc(p.client || "the client")} will see${s.status === "approved" ? "" : " once you send it"}. Nothing here can be signed.</span>
    <span class="row"><button class="btn sm" data-a="sg-prevoff">Back to editing</button>${schEditable(s) ? (IS("owner") ? `<button class="btn sm primary" data-a="sg-approve">Approve and send to client</button>` : `<button class="btn sm primary" data-a="sg-send">Send to Engr. Lester for approval</button>`) : ""}</span></div>` : "";
  return `${bar}<div class="head"><div><h1>Your Construction Schedule</h1><p class="sub">${esc(p.name)} · prepared by LDM Construction · Rev ${s.rev}${s.client_sig_at ? ` · approved ${fmtDT(s.client_sig_at)}` : ""}</p></div>
    <div class="row"><span class="st ${pending ? "client" : "ok"}">${pending ? "Waiting for your approval" : "Approved"}</span><button class="btn" data-a="sg-pdf" data-id="${s.id}" ${dis}>Download PDF</button></div></div>
  <div class="${pending ? "sg-two" : ""}"><div><div class="sg-tool">${modeSeg}<span class="small muted">Construction runs ${schFmt(c.start, true)} to ${schFmt(c.end, true)}.</span></div>${schChart(s, { client: true, showPct: s.status === "approved", side: pending, mode })}</div>
  ${pending ? `<div class="card sg-sign"><h2>Approve this schedule</h2><p class="small muted" style="margin-top:0">Construction runs <b style="color:#111">${schFmt(c.start, true)} to ${schFmt(c.end, true)}</b> (about ${Math.max(1, Math.round((schD(c.end) - schD(c.start)) / 864e5 / 30.4))} months).</p>
    <div class="sg-ack"><label class="checkrow"><input type="checkbox" ${preview ? "disabled" : 'id="sg-ack"'}> <span>${esc(SCH_ACK)}</span></label></div>
    <div class="f" style="margin-top:12px"><span>Your signature</span>${preview ? `<div class="sigpad sg-prevsig"><span class="sigpad-hint">Preview: the client signs here</span></div>` : `<div id="sg-sig" class="sig-inline"></div>`}</div>
    <label class="checkrow"><input type="checkbox" ${preview ? "disabled" : 'id="sg-agree"'}> I have reviewed this schedule and agree to it.</label>
    <div class="row"><button class="btn primary" ${preview ? "disabled" : 'data-a="sg-capprove"'} style="flex:1">Sign and approve</button><button class="btn" ${preview ? "disabled" : 'data-a="sg-cchanges"'}>Ask for changes</button></div>
    <div id="sg-cmsg"></div></div>` : ""}</div>`;
}

/* ---------- PDF: A4 landscape, monthly chart, signatures on the last page ---------- */
async function schPdf(s) {
  const p = schProj(s.project_id), c = schCPM(s), client = IS("client"), isApp = s.status === "approved";
  const LAB = 372, FIT = 660, PAGE_H = 794, months = Math.max(1, Math.round((schD(c.end) - schD(c.start)) / 864e5 / 30.4));
  const chart = schChart(s, { mode: "month", client, actual: isApp && !client, showPct: isApp, fit: FIT, lab: LAB, print: true });
  let host = document.getElementById("sch-print"); if (host) host.remove();
  host = document.createElement("div"); host.id = "sch-print"; document.body.appendChild(host);
  const tmp = document.createElement("div"); tmp.innerHTML = chart;
  const headRow = tmp.querySelector(".sg-head").outerHTML, legend = tmp.querySelector(".sg-legend").outerHTML;
  const rows = [...tmp.querySelectorAll(".sg-row")].filter(r => !r.classList.contains("sg-head") && !r.classList.contains("sg-add") && !r.classList.contains("sg-actrow"));
  const ownerOk = ["client", "approved", "superseded"].includes(s.status) || !!s.owner_approved_at;
  const info = `<div class="sp-info"><div><span>Project</span><b>${esc(p.name)}</b></div><div><span>Client</span><b>${esc(p.client || "")}</b></div><div><span>Location</span><b>${esc(p.location || "")}</b></div>
    <div><span>Construction period</span><b>${schFmt(c.start, true)} to ${schFmt(c.end, true)}</b></div><div><span>Duration</span><b>${c.finish} work days · about ${months} month${months > 1 ? "s" : ""}</b></div><div><span>Revision</span><b>Rev ${s.rev} · ${esc((SCH_STAT[s.status] || [""])[0])}</b></div></div>`;
  const signs = `<div class="sp-end">${legend}<p class="sp-ack">${esc(SCH_ACK)}</p>
    <div class="sp-signs"><div><span class="sp-sl"></span><b>${esc((n => n && n !== "—" ? n : "LDM Construction")(nameOf(s.prepared_by)))}</b><span>Prepared by${s.sent_at ? " · " + schFmt(s.sent_at.slice(0, 10), true) : ""}</span></div>
      <div>${ownerOk ? ownerSigImg() : ""}<span class="sp-sl"></span><b>Engr. Lester D. Miranda</b><span>Approved by · CEO / General Manager${s.owner_approved_at ? " · " + schFmt(s.owner_approved_at.slice(0, 10), true) : ""}</span></div>
      <div>${s.client_sig ? sigImg(s.client_sig) : ""}<span class="sp-sl"></span><b>${esc(s.client_name || p.client || "Client")}</b><span>Client / Owner${s.client_sig_at ? " · approved " + fmtDT(s.client_sig_at) : " · signature over printed name and date"}</span></div></div></div>`;
  const header = first => `<div class="sp-head"><img src="logo.png" alt="LDM Construction"><div><b>CONSTRUCTION SCHEDULE</b><span>${esc(p.name)} · Rev ${s.rev}</span></div></div>${first ? info : ""}`;
  const footer = `<div class="sp-foot"><span>LDM Construction OPC · 2F Mandaue Foam Bldg, Shaw Boulevard, Addition Hills, Mandaluyong City</span><span class="sp-pg"></span></div>`;
  const newPage = first => { const pg = document.createElement("div"); pg.className = "spage"; pg.innerHTML = header(first) + `<div class="sg sg-print" style="--lw:${LAB}px;--tw:${FIT}px"><div class="sg-in">${headRow}</div></div>` + footer; host.appendChild(pg); return pg; };
  const limit = PAGE_H - 46; // the footer's room
  let pg = newPage(true), body = pg.querySelector(".sg-in");
  const bottom = el => el.getBoundingClientRect().bottom - pg.getBoundingClientRect().top;
  for (const r of rows) { body.appendChild(r); if (bottom(body) > limit && body.children.length > 2) { body.removeChild(r); pg = newPage(false); body = pg.querySelector(".sg-in"); body.appendChild(r); } }
  pg.querySelector(".sg").insertAdjacentHTML("afterend", signs);
  if (bottom(pg.querySelector(".sp-end")) > limit) { const end = pg.querySelector(".sp-end"); pg = newPage(false); pg.querySelector(".sg").remove(); pg.querySelector(".sp-head").insertAdjacentElement("afterend", end); }
  const pages = [...host.querySelectorAll(".spage")]; pages.forEach((x, i) => { x.querySelector(".sp-pg").textContent = `Page ${i + 1} of ${pages.length}`; });
  await Promise.all([...host.querySelectorAll("img")].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
  const name = `LDM Construction Schedule ${p.name} Rev ${s.rev}`.replace(/[\\/:*?"<>|]+/g, "");
  const phone = matchMedia("(pointer: coarse)").matches || innerWidth <= 900;
  const done = () => { document.body.classList.remove("printing-sched"); host.remove(); };
  if (!phone || typeof PDF_LIBS === "undefined") { const t0 = document.title; document.title = name; document.body.classList.add("printing-sched"); addEventListener("afterprint", () => { document.title = t0; done(); }, { once: true }); window.print(); setTimeout(() => { if (!matchMedia("print").matches) { document.title = t0; done(); } }, 1500); return; }
  const cover = document.createElement("div"); cover.className = "pdf-busy"; cover.textContent = "Preparing your PDF…"; document.body.appendChild(cover);
  try { for (const src of PDF_LIBS) await loadScript(src);
    const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: "landscape", compress: true });
    for (let i = 0; i < pages.length; i++) { const cv = await html2canvas(pages[i], { scale: 2, backgroundColor: "#ffffff", logging: false, windowWidth: 1400 }); if (i) pdf.addPage("a4", "landscape"); pdf.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 297, 210); }
    const blob = pdf.output("blob"), file = typeof File === "function" ? new File([blob], name + ".pdf", { type: "application/pdf" }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = name + ".pdf"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { console.error(e); toast("Couldn't make the PDF here. Try on a computer."); }
  finally { cover.remove(); done(); }
}

/* ---------- costs per scope line -> weights (owner only; update-027) ---------- */
S.costDraft = S.costDraft || {};
const schCosts = p => S.costDraft[p.id] || p.scopeCosts || {};
const schCostKey = (p, l) => schItem(p, l) ? l.ph + "/" + l.it : "line:" + l.id;
const schLineCost = (p, costs, l) => +costs[schCostKey(p, l)] || 0;
const SCH_SHARE = { "Mobilization": 3, "Demolition": 3, "Structural": 30, "Roofing & Masonry": 20, "MEPF Roughing": 15, "Finishing": 25, "Punchlist": 2, "Occupancy Permit": 1, "Turnover": 1 };
// Weights from costs: an item's weight is its share of its phase's cost; a phase's weight is its share of its stage's cost.
function schCostWeights(p, costs, plan) {
  plan = plan || JSON.parse(JSON.stringify(p.phasePlan || {})); plan.items = plan.items || {};
  const tp = { ...p, phasePlan: plan }, ids = allPhaseIds(tp), phaseCost = {};
  ids.forEach(ph => { const its = plan.items[ph] || [];
    if (its.length) { const cs = its.map(it => +costs[ph + "/" + it.id] || 0), tot = cs.reduce((a, v) => a + v, 0); if (tot > 0) its.forEach((it, i) => it.w = Math.round(cs[i] / tot * 10000) / 100); phaseCost[ph] = tot; }
    else phaseCost[ph] = +costs[ph] || 0; });
  const weights = { phases: {}, stages: { ...((p.phaseWeights && p.phaseWeights.stages) || {}) } };
  ids.forEach(ph => weights.phases[ph] = wPhase(p, ph));
  planOf(tp).forEach(st => { const tot = st.ids.reduce((a, ph) => a + (phaseCost[ph] || 0), 0); if (tot > 0) st.ids.forEach(ph => weights.phases[ph] = Math.round((phaseCost[ph] || 0) / tot * 10000) / 100); });
  JOURNEY.forEach(st => { if (weights.stages[st.name] == null) weights.stages[st.name] = wStage(p, st.name); });
  plan.costWeights = Object.values(phaseCost).some(v => v > 0);
  return { plan, weights };
}
let SCH_COST_T = null;
async function schSaveCosts(pid) {
  const p = S.projects.find(x => x.id === pid); if (!p || !IS("owner")) return;
  const costs = schCosts(p), cw = schCostWeights(p, costs);
  const d = { ...p, phasePlan: cw.plan, phaseWeights: cw.weights, scopeCosts: costs, updatedAt: new Date().toISOString() }; delete d.id; Object.assign(d, derive(d));
  if (await write("projects/" + pid, d)) { delete S.costDraft[pid]; toast("Cost saved · weights updated"); }
}
function schSplitContract(s) {
  const p = S.projects.find(x => x.id === s.project_id), total = p ? fin(p).constrC : 0; if (!total) { toast("Enter the construction contract on the project first."); return; }
  const L = schWork(s), phs = [...new Set(L.map(l => l.ph))], share = {}; phs.forEach(ph => share[ph] = SCH_SHARE[ph] != null ? SCH_SHARE[ph] : 5);
  const sTot = phs.reduce((a, ph) => a + share[ph], 0) || 1, costs = { ...schCosts(p) };
  phs.forEach(ph => { const its = L.filter(l => l.ph === ph), dTot = its.reduce((a, l) => a + +l.dur, 0) || 1, pc = total * share[ph] / sTot;
    its.forEach(l => costs[schCostKey(p, l)] = Math.round(pc * +l.dur / dTot / 100) * 100); });
  const keys = L.map(l => schCostKey(p, l)), diff = total - keys.reduce((a, k) => a + (+costs[k] || 0), 0); // rounding: the biggest line takes the difference
  if (diff && keys.length) { const big = keys.reduce((m, k) => (+costs[k] || 0) > (+costs[m] || 0) ? k : m, keys[0]); costs[big] = Math.round(((+costs[big] || 0) + diff) * 100) / 100; }
  S.costDraft[p.id] = costs; return schSaveCosts(p.id);
}

/* ---------- the schedule and the project's phases share the same contents (owner) ---------- */
// New lines become checklist items, new stages become phases in the Construction Phase, renamed lines rename their item.
function schSyncContents(s) {
  const p = S.projects.find(x => x.id === s.project_id); if (!p || !IS("owner")) return null;
  const plan = JSON.parse(JSON.stringify(p.phasePlan || {})); plan.items = plan.items || {}; plan.names = plan.names || {};
  const order = plan.order ? JSON.parse(JSON.stringify(plan.order)) : Object.fromEntries(planOf(p).map(st => [st.name, st.ids.slice()]));
  const ids0 = allPhaseIds(p), d0 = derive(p), pp = p.phaseProgress ? { ...p.phaseProgress } : Object.fromEntries(ids0.map((x, i) => [x, i < ids0.indexOf(d0.phase) ? 100 : 0]));
  const costs = { ...schCosts(p) }; let changed = false, newOrder = false;
  (s.stages || []).forEach(st => {
    if (!ids0.includes(st.ph)) { (order["Construction Phase"] = order["Construction Phase"] || []).push(st.ph); plan.names[st.ph] = st.name; pp[st.ph] = 0; newOrder = changed = true; }
    else if (st.name !== phaseName(p, st.ph)) { plan.names[st.ph] = st.name; changed = true; } });
  const touched = new Set();
  schWork(s).forEach(l => {
    const its = plan.items[l.ph] = plan.items[l.ph] || [], had = (itemsOf(p, l.ph) || []).length > 0, it = l.it && its.find(x => x.id === l.it);
    if (it) { if (it.name !== l.name) { it.name = l.name; changed = true; } return; }
    const nid = "s" + schUid(); its.push({ id: nid, name: l.name, w: 0 }); touched.add(l.ph);
    pp[l.ph + "/" + nid] = had ? 0 : (+pp[l.ph] || 0); // a phase getting its first items keeps its % on them
    if (costs["line:" + l.id] != null) { costs[l.ph + "/" + nid] = costs["line:" + l.id]; delete costs["line:" + l.id]; }
    l.it = nid; changed = true; });
  (s._rm || []).forEach(k => { const [ph, iid] = k.split("/"); if (plan.items[ph]) plan.items[ph] = plan.items[ph].filter(x => x.id !== iid); delete pp[k]; delete costs[k]; touched.add(ph); changed = true; });
  delete s._rm;
  if (!changed) return null;
  touched.forEach(ph => { const its = plan.items[ph] || []; if (!its.length) { delete plan.items[ph]; return; } const n = its.length, w = Math.floor(100 / n); its.forEach((x, i) => x.w = i === n - 1 ? 100 - w * (n - 1) : w); });
  if (newOrder || plan.order) plan.order = order;
  const cw = schCostWeights({ ...p, phasePlan: plan }, costs, plan);
  const d = { ...p, phasePlan: cw.plan, phaseWeights: cw.plan.costWeights ? cw.weights : p.phaseWeights, phaseProgress: pp, scopeCosts: costs, updatedAt: new Date().toISOString() };
  ids0.concat(Object.values(order).flat()).forEach(ph => { if ((d.phasePlan.items || {})[ph] && d.phasePlan.items[ph].length) pp[ph] = phasePct(d, ph); });
  delete d.id; Object.assign(d, derive(d)); S.costDraft[p.id] = costs; return d;
}
const schMissingItems = s => { const p = S.projects.find(x => x.id === s.project_id); if (!p) return [];
  const linked = new Set(s.lines.filter(l => l.it).map(l => l.ph + "/" + l.it));
  return (s.stages || []).flatMap(st => itemsOf(p, st.ph).filter(it => !linked.has(st.ph + "/" + it.id)).map(it => ({ ph: st.ph, it }))); };

/* ---------- reading a new line's name: stage, work days and links ---------- */
const SCH_KB = [
  [/septic|poso negro|catch ?basin|drain|manhole|sewer|cistern|underground|water tank|soak ?pit/i, "underground works", "Structural", 8, [["Excavation and footings", "SS", 5]], ["Punchlist works"]],
  [/soil poison|termite|backfill|compaction|gravel bed/i, "earthworks", "Structural", 4, [["Excavation and footings", "SS", 3]], []],
  [/slab on (grade|fill)|ground slab|flooring slab|sahig/i, "slab on grade", "Structural", 6, [["Excavation and footings", "FS", 0]], ["CHB laying"]],
  [/footing|column|beam|slab|stair|buhos|concrete|rebar|formwork/i, "structural concrete", "Structural", 12, [["Excavation and footings", "SS", 8]], []],
  [/water ?proof/i, "waterproofing", "Roofing & Masonry", 6, [["Beams and slabs", "FS", 0]], ["Tile works"]],
  [/firewall|fire wall/i, "firewall", "Roofing & Masonry", 10, [["Columns", "SS", 10]], []],
  [/gutter|fascia|flashing|downspout|ridge roll|eave/i, "roof accessories", "Roofing & Masonry", 5, [["Roofing installation", "SS", 3]], ["Ceiling works"]],
  [/roof|truss|purlin|bubong|yero|sheet/i, "roofing", "Roofing & Masonry", 10, [["Roof framing", "FS", 0]], []],
  [/chb|hollow ?block|masonry|plaster|wall/i, "masonry", "Roofing & Masonry", 15, [["Columns", "SS", 12]], []],
  [/fire ?(protection|alarm)|sprinkler|fdas/i, "fire protection", "MEPF Roughing", 12, [["CHB laying", "SS", 10]], ["Ceiling works"]],
  [/conduit|rough|sleeve/i, "MEPF rough-ins", "MEPF Roughing", 15, [["CHB laying", "SS", 5]], ["Ceiling works"]],
  [/skim ?coat|putty|wall finish/i, "wall finishing", "Finishing", 10, [["Plastering", "FS", 0]], ["Painting"]],
  [/ceiling|kisame|gypsum/i, "ceiling", "Finishing", 12, [["Roofing installation", "FS", 0]], []],
  [/tile|granite|vinyl|flooring|floor finish/i, "floor and wall finishes", "Finishing", 12, [["Plastering", "FS", 0]], []],
  [/paint|pintura|coating/i, "painting", "Finishing", 12, [["Ceiling works", "SS", 8]], []],
  [/cabinet|counter ?top|kitchen|closet|wardrobe/i, "built-ins", "Finishing", 10, [["Tile works", "FS", 0]], ["Punchlist works"]],
  [/toilet|lavator|faucet|sink|shower|plumbing fixture|water closet|bidet/i, "plumbing fixtures", "Finishing", 6, [["Tile works", "FS", 0]], ["Punchlist works"]],
  [/solar|cctv|aircon|air ?con|split type|generator|pump|intercom|lighting fixture|light fixture|switch|outlet/i, "equipment and fixtures", "Finishing", 5, [["Ceiling works", "FS", 0], ["Painting", "SS", 10]], ["Punchlist works"]],
  [/rail|grill|steel works|metal works|gate|fence|bakod/i, "metal works, fence and gate", "Finishing", 10, [["Painting", "SS", 5]], ["Punchlist works"]],
  [/door|window|glass|jalousie|screen/i, "doors and windows", "Finishing", 8, [["Painting", "SS", 5]], ["Punchlist works"]],
  [/landscap|garden|hardscape|paving|driveway|garage|pathway|lawn/i, "landscape and outside works", "Finishing", 12, [["Painting", "SS", 5]], ["Punchlist works"]],
  [/test|commission|energiz|meralco|water connection/i, "testing and connections", "Punchlist", 4, [["Fixtures and accessories", "FS", 0]], ["Turnover inspection"]],
  [/clean|punch|touch ?up|repair/i, "punchlist", "Punchlist", 5, [["Painting", "FS", 0]], ["Turnover inspection"]],
  [/demoli|hauling|removal|dismantl/i, "demolition", "Demolition", 5, [["Temporary facilities", "FS", 0]], ["Excavation and footings"]],
  [/mobiliz|temporary|site prep|clearing|layout|staking|bunkhouse|fencing/i, "site preparation", "Mobilization", 4, [["Site clearing", "SS", 0]], []],
  [/turnover|as.?built|warrant|manual|keys/i, "turnover documents", "Turnover", 3, [["Punchlist works", "SS", 0]], []]];
function schFindLine(s, name, not) { const n = name.toLowerCase(); return s.lines.find(l => !l.ms && l.id !== not && l.name.toLowerCase() === n) || s.lines.find(l => !l.ms && l.id !== not && (l.name.toLowerCase().includes(n) || n.includes(l.name.toLowerCase()))); }
function schSuggest(s, name, si, forcePh) {
  const k = (s.criteria && +s.criteria.k) || 1.3, kb = SCH_KB.find(r => r[0].test(name || "")), stOf = ph => (s.stages || []).find(st => st.ph === ph);
  let ph = forcePh || (kb && stOf(kb[2]) ? kb[2] : null), deps = [], before = [];
  if (kb) { deps = kb[4].map(([n, t, lag]) => { const r = schFindLine(s, n); return r ? { id: r.id, t, lag: Math.round(lag * k) } : null; }).filter(Boolean);
    before = kb[5].map(n => schFindLine(s, n)).filter(Boolean).map(r => r.id); }
  if (!ph) ph = deps.length ? s.lines.find(l => l.id === deps[0].id).ph : ((s.stages || [])[si] || (s.stages || [])[0] || {}).ph;
  if (!deps.length) { const prev = s.lines.filter(l => l.ph === ph && !l.ms).pop() || s.lines.filter(l => !l.ms).pop(); if (prev) deps = [{ id: prev.id, t: "FS", lag: 0 }]; }
  const st = (s.criteria && +s.criteria.storeys) || 1, base = kb ? kb[3] * (kb[2] === "Structural" ? 1 + 0.35 * (st - 1) : 1) : 5 / k;
  const line = { id: schUid(), ph, it: null, name: (name || "").trim(), dur: Math.max(1, Math.round(base * k)), deps, pin: null, ms: false, edited: true, act: null };
  // what it does to the dates
  const c0 = schCPM(s), trial = { ...s, lines: s.lines.concat([line]).map(l => before.includes(l.id) ? { ...l, deps: (l.deps || []).concat([{ id: line.id, t: "FS", lag: 0 }]) } : l) }, c1 = schCPM(trial);
  return { line, before, label: kb ? kb[1] : "", matched: !!kb, start: c1.n[line.id].start, end: c1.n[line.id].end, float: c1.n[line.id].tf, shift: c1.finish - c0.finish, newEnd: c1.end };
}
function schSuggestHtml(s, sug) {
  const nm = id => esc((s.lines.find(l => l.id === id) || {}).name || ""), stName = ((s.stages || []).find(st => st.ph === sug.line.ph) || {}).name || "";
  const dep = d => `${d.lag ? `${Math.abs(d.lag)} work day${Math.abs(d.lag) > 1 ? "s" : ""} ${d.lag > 0 ? "after" : "before"}` : "right after"} ${nm(d.id)} ${d.t === "SS" ? "starts" : "finishes"}`;
  return `<b>Suggested by the portal</b><p class="small" style="margin:6px 0 8px">${sug.matched ? `Read as <b>${esc(sug.label)}</b>.` : `Not recognized, so it follows the line before it. Check the details with Adjust myself.`}</p>
    <div class="sg-kv"><span>Stage</span><b>${esc(stName)}</b><span>Work days</span><b>${sug.line.dur}${s.criteria && s.criteria.area ? ` (for ${s.criteria.area} sqm)` : ""}</b>
    <span>Starts</span><b>${sug.line.deps.map(dep).join("; ") || "at construction start"}</b>${sug.before.length ? `<span>Must finish before</span><b>${sug.before.map(nm).join(", ")}</b>` : ""}
    <span>Dates</span><b>${schFmt(sug.start, true)} to ${schFmt(sug.end, true)}</b><span>Turnover</span><b class="${sug.shift > 0 ? "neg" : ""}">${sug.shift > 0 ? `moves ${sug.shift} work day${sug.shift > 1 ? "s" : ""} later, to ${schFmt(sug.newEnd, true)}` : `no change${sug.float > 0 ? ` (${sug.float} days of float)` : ""}`}</b></div>`;
}
function schInsertLine(l, before) {
  const lastIn = SD.lines.map((x, k) => [x, k]).filter(([x]) => x.ph === l.ph && !x.ms).pop(), at = lastIn ? lastIn[1] + 1 : SD.lines.findIndex(x => x.ms);
  SD.lines.splice(at < 0 ? SD.lines.length : at, 0, l);
  (before || []).forEach(id => { const b = SD.lines.find(x => x.id === id); if (b && !b.deps.some(d => d.id === l.id)) b.deps.push({ id: l.id, t: "FS", lag: 0 }); });
}

/* ---------- editing ---------- */
function schReadCrit() {
  if (!SD) return; const g = id => (document.getElementById(id) || {}).value, c = SD.criteria = SD.criteria || {};
  if (g("sg-desc") !== undefined) c.desc = g("sg-desc");
  if (g("sg-type") !== undefined) c.type = g("sg-type");
  if (g("sg-start") !== undefined) Object.assign(c, { start: g("sg-start") || c.start, area: +g("sg-area") || 0, storeys: +g("sg-storeys") || 1, months: +g("sg-months") || 0, workdays: +g("sg-wd") || 6, holidays: g("sg-hol") || "regular" });
}
/* undo / redo: every edit to the draft is a step (up to 50) */
const SCH_LBL = { "sg-scope": "changed the scope", "sg-gen": "generated the schedule", "sg-addstage": "added a stage", "sg-rename": "renamed a stage", "sg-stup": "moved a stage", "sg-stdn": "moved a stage",
  "sg-stdel": "removed a stage", "sg-up": "moved a line", "sg-dn": "moved a line", "sg-del": "removed a line", "sg-linesave": "edited a line", "sg-linedel": "removed a line", "sg-sugadd": "added a line", "sg-addmissing": "added checklist items" };
const SCH_HIST = { undo: [], redo: [], prev: null, label: "" };
const schSnapOf = s => JSON.stringify({ criteria: s.criteria, stages: s.stages, lines: s.lines, _rm: s._rm || [] });
function schHistReset() { SCH_HIST.undo = []; SCH_HIST.redo = []; SCH_HIST.prev = SD ? schSnapOf(SD) : null; }
const schDirty = label => { SD_DIRTY = true; if (!SD) return; const now = schSnapOf(SD); if (SCH_HIST.prev && now !== SCH_HIST.prev) {
  SCH_HIST.undo.push({ snap: SCH_HIST.prev, label: label || SCH_HIST.label || "change" }); if (SCH_HIST.undo.length > 50) SCH_HIST.undo.shift(); SCH_HIST.redo = []; } SCH_HIST.prev = now; };
function schStep(dir) {
  const from = dir === "undo" ? SCH_HIST.undo : SCH_HIST.redo, to = dir === "undo" ? SCH_HIST.redo : SCH_HIST.undo; if (!SD || !from.length) return;
  const st = from.pop(); to.push({ snap: schSnapOf(SD), label: st.label });
  const v = JSON.parse(st.snap); SD.criteria = v.criteria; SD.stages = v.stages; SD.lines = v.lines; SD._rm = v._rm; SCH_HIST.prev = st.snap; SD_DIRTY = true;
  render(); toast(`${dir === "undo" ? "Undone" : "Redone"}: ${st.label}`);
}
const schUndoBtns = () => `<span class="row sg-undo"><button class="btn sm" data-a="sg-undo" ${SCH_HIST.undo.length ? `title="Undo: ${esc(SCH_HIST.undo[SCH_HIST.undo.length - 1].label)} (Ctrl+Z)"` : "disabled"}>↶ Undo</button><button class="btn sm" data-a="sg-redo" ${SCH_HIST.redo.length ? `title="Redo: ${esc(SCH_HIST.redo[SCH_HIST.redo.length - 1].label)} (Ctrl+Y)"` : "disabled"}>↷ Redo</button></span>`;
document.addEventListener("keydown", e => {
  if (!(e.ctrlKey || e.metaKey) || !SD || current() !== "schedule" || !schEditable(SD) || document.getElementById("overlay").classList.contains("on")) return;
  const t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); schStep("undo"); } else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); schStep("redo"); }
});
function schLineForm(l, si) {
  const s = SD, isNew = !l; l = l || { id: schUid(), ph: s.stages[si].ph, it: null, name: "", dur: 5, deps: [], pin: null, ms: false, edited: true, act: null };
  if (isNew) { const prev = s.lines.filter(x => x.ph === l.ph && !x.ms).pop() || s.lines.filter(x => !x.ms).pop(); if (prev) l.deps = [{ id: prev.id, t: "FS", lag: 0 }]; }
  const c = schCPM(s), others = s.lines.filter(x => x.id !== l.id && !x.ms);
  S.sgEdit = { line: JSON.parse(JSON.stringify(l)), isNew };
  const depRow = (d, i) => `<div class="row sg-dep" data-i="${i}">Starts <input type="number" step="1" data-dk="lag" value="${+d.lag || 0}" style="width:64px"> work days after <select data-dk="id">${others.map(o => `<option value="${o.id}" ${o.id === d.id ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select>
    <select data-dk="t"><option value="FS" ${d.t !== "SS" ? "selected" : ""}>finishes</option><option value="SS" ${d.t === "SS" ? "selected" : ""}>starts</option></select><button type="button" class="btn sm" data-a="sg-deprm" data-i="${i}" aria-label="Remove link">✕</button></div>`;
  S.sgEdit.si = si;
  openModal(`<h2>${isNew ? "Add line" : l.ms ? "Edit milestone" : "Edit line"}</h2>
    ${isNew ? `<label class="f" for="sl-name">Name<input id="sl-name" value="" placeholder="e.g. Septic tank, waterproofing, kitchen cabinets" autocomplete="off"></label>
    <div class="sg-sugbox" id="sl-sug"><p class="small muted" style="margin:0">Type the work. The portal suggests its stage, work days and links.</p></div>
    <div class="row end" id="sl-sugbtn"><div><button class="btn" data-a="sg-sugadj">Adjust myself</button></div><div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="sg-sugadd">Add with suggestion</button></div></div>
    <div id="sl-detail" hidden>` : ""}
    <div class="fg">${isNew ? "" : `<label class="f wide" for="sl-name">Name<input id="sl-name" value="${esc(l.name)}" placeholder="e.g. Septic tank"></label>`}
      ${l.ms ? "" : `<label class="f" for="sl-stage">Stage<select id="sl-stage">${s.stages.map(st => `<option value="${esc(st.ph)}" ${st.ph === l.ph ? "selected" : ""}>${esc(st.name)}</option>`).join("")}</select></label>
      <label class="f" for="sl-dur">Work days<input id="sl-dur" type="number" min="1" step="1" value="${+l.dur || 1}"></label>`}
      <label class="f" for="sl-pin">Start<select id="sl-pinmode"><option value="">As early as its links allow</option><option value="pin" ${l.pin ? "selected" : ""}>Not before a date</option></select><input id="sl-pin" type="date" value="${esc(l.pin || (c.n[l.id] || {}).start || "")}" ${l.pin ? "" : "hidden"}></label></div>
    <div class="sec">Links (critical path) <span class="small muted" style="font-weight:400;text-transform:none;letter-spacing:0">a negative number, or "starts", lets works overlap</span></div>
    <div id="sl-deps">${(l.deps || []).map(depRow).join("") || `<p class="small muted" style="margin:0">No links: it starts at construction start${l.pin ? " or on its date" : ""}.</p>`}</div>
    <button type="button" class="btn sm" data-a="sg-depadd" style="align-self:flex-start">+ Add link</button>
    <div class="row end"><div>${!isNew ? `<button class="btn danger" data-a="sg-linedel" data-id="${l.id}">Remove line</button>` : ""}</div><div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="sg-linesave">Save line</button></div></div>${isNew ? "</div>" : ""}`);
  schLineForm.depRow = depRow;
}
function schReadLineForm() {
  const e = S.sgEdit; if (!e) return null; const l = e.line, g = id => document.getElementById(id);
  l.name = (g("sl-name").value || "").trim() || "Untitled"; if (g("sl-stage")) l.ph = g("sl-stage").value; if (g("sl-dur")) l.dur = Math.max(1, Math.round(+g("sl-dur").value || 1));
  l.pin = g("sl-pinmode").value === "pin" && g("sl-pin").value ? g("sl-pin").value : null;
  l.deps = [...document.querySelectorAll("#sl-deps .sg-dep")].map(r => ({ id: r.querySelector('[data-dk="id"]').value, t: r.querySelector('[data-dk="t"]').value, lag: Math.round(+r.querySelector('[data-dk="lag"]').value || 0) })).filter(d => d.id && d.id !== l.id);
  return l;
}
async function schSave(status, extra) {
  schReadCrit(); const s = SD; if (!s) return null;
  if (IS("owner")) { const d = schSyncContents(s); if (d) { if (!(await write("projects/" + s.project_id, d))) throw new Error("Couldn't update the project's phases"); delete S.costDraft[s.project_id]; } }
  const body = { criteria: s.criteria, stages: s.stages, lines: s.lines, ...(status ? { status } : {}), ...(extra || {}) };
  const r = await sb.from("schedules").update(body).eq("id", s.id).select().single();
  if (r.error) throw r.error;
  const i = S.schedules.findIndex(x => x.id === s.id); if (i >= 0) S.schedules[i] = r.data; SD = JSON.parse(JSON.stringify(r.data)); SD_DIRTY = false; SCH_HIST.prev = schSnapOf(SD); return r.data;
}
// actual progress -> the project's phase progress (the item tied to the line; a phase without items from its lines)
const schActOwn = l => { const a = l.act || {}; return a.f ? 100 : Math.max(0, Math.min(100, +a.pct || 0)); };
async function schSyncProgress(s, lineId) {
  const p = S.projects.find(x => x.id === s.project_id); if (!p) return;
  const d0 = derive(p), ids = allPhaseIds(p), pp = p.phaseProgress ? { ...p.phaseProgress } : Object.fromEntries(ids.map((x, i) => [x, i < ids.indexOf(d0.phase) ? 100 : 0]));
  const l = s.lines.find(x => x.id === lineId); if (!l || !ids.includes(l.ph)) return;
  const v = Math.round(schActOwn(l));
  if (schItem(p, l)) { pp[l.ph + "/" + l.it] = v; pp[l.ph] = phasePct({ ...p, phaseProgress: pp }, l.ph); }
  else if (!itemsOf(p, l.ph).length) { const L = schWork(s).filter(x => x.ph === l.ph), tot = L.reduce((a, x) => a + +x.dur, 0) || 1; pp[l.ph] = Math.round(L.reduce((a, x) => a + +x.dur * schActOwn(x), 0) / tot); }
  else return;
  const d = { ...p, phaseProgress: pp, updatedAt: new Date().toISOString() }; delete d.id; Object.assign(d, derive(d));
  await write("projects/" + p.id, d);
}
let SCH_ACT_T = null;
async function schSaveActual(s, lineId, pctChanged) {
  const r = await sb.from("schedules").update({ lines: s.lines }).eq("id", s.id).select().single();
  if (r.error) { toast(friendly(r.error)); return; }
  const i = S.schedules.findIndex(x => x.id === s.id); if (i >= 0) S.schedules[i] = r.data;
  if (pctChanged) { try { await schSyncProgress(r.data, lineId); } catch (e) { console.warn(e); } }
  render(); toast("Actual progress saved");
}
// Project Progress page -> the approved schedule: the first time an item moves it is "started" today, at 100% "finished" today.
async function schOnProgress(pid, ph, itemId, val) {
  if (!S.schedules) return; const s = schApproved(pid); if (!s) return;
  const p = S.projects.find(x => x.id === pid);
  const l = s.lines.find(x => !x.ms && x.ph === ph && (itemId ? x.it === itemId : (!itemsOf(p, ph).length && s.lines.filter(y => y.ph === ph && !y.ms).length === 1))); if (!l) return;
  const a = l.act = { ...(l.act || {}) }, t = schIso(new Date()); let ch = false;
  if (+val > 0 && !a.s) { a.s = t; a.on = true; ch = true; }
  if (+val >= 100 && !a.f) { a.f = t; ch = true; } if (+val < 100 && a.f) { a.f = ""; ch = true; }
  if (+a.pct !== +val) { a.pct = +val; ch = true; }
  if (!ch) return;
  const r = await sb.from("schedules").update({ lines: s.lines }).eq("id", s.id).select().single();
  if (!r.error) { const i = S.schedules.findIndex(x => x.id === s.id); if (i >= 0) S.schedules[i] = r.data; }
}

/* ---------- actions ---------- */
document.addEventListener("click", async e => {
  const el = e.target.closest && e.target.closest("[data-a^=sg-]"); if (!el) return;
  e.preventDefault(); const a = el.dataset.a, id = el.dataset.id; SCH_HIST.label = SCH_LBL[a] || "";
  if (typeof PV !== "undefined" && PV && !["sg-open", "sg-back", "sg-mode", "sg-pdf", "sg-preview", "sg-prevoff"].includes(a)) { toast("This view is read only."); return; }
  try {
    if (a === "sg-undo" || a === "sg-redo") { schReadCrit(); schStep(a === "sg-undo" ? "undo" : "redo"); return; }
    if (a === "sg-preview") { schReadCrit(); if (!(SD && SD.id === id ? SD : schOf(id)).lines.length) { toast("Generate the schedule first."); return; } S.schedPreview = id; render(); window.scrollTo(0, 0); return; }
    if (a === "sg-prevoff") { S.schedPreview = ""; render(); window.scrollTo(0, 0); return; }
    if (a === "sg-pdf") { schReadCrit(); const s = SD && SD.id === id ? SD : schOf(id); if (s) { el.disabled = true; await schPdf(s); el.disabled = false; } return; }
    if (["sg-open", "sg-back", "sg-new", "sg-approve", "sg-send"].includes(a)) S.schedPreview = "";
    if (a === "sg-open") { S.schedId = id; S.schedNew = false; SD = null; location.hash = "schedule"; render(); window.scrollTo(0, 0); }
    else if (a === "sg-back") { if (SD_DIRTY && !confirm("Leave without saving your changes?")) return; S.schedNew = false; SD = null; location.hash = "schedules"; render(); }
    else if (a === "sg-mode") { if (IS("client")) S.schedModeC = el.dataset.m; else S.schedMode = el.dataset.m; schReadCrit(); render(); }
    else if (a === "sg-new") { S.schedNew = true; location.hash = "schedule"; render(); }
    else if (a === "sg-create") {
      const pid = document.getElementById("sg-proj").value, p = schProj(pid); if (!pid) return;
      const draft = schOpenFor(pid)[0]; if (draft) { S.schedNew = false; S.schedId = draft.id; SD = null; render(); toast("This project already has a schedule in preparation."); return; }
      const ap = schApproved(pid), rev = Math.max(-1, ...(S.schedules || []).filter(x => x.project_id === pid).map(x => x.rev)) + 1;
      const crit = ap ? ap.criteria : schDefaultCrit(p);
      el.disabled = true;
      const r = await sb.from("schedules").insert({ project_id: pid, rev, status: "draft", criteria: crit, stages: ap ? ap.stages : [], lines: ap ? ap.lines : [] }).select().single();
      if (r.error) throw r.error;
      S.schedules.unshift(r.data); S.schedNew = false; S.schedId = r.data.id; SD = null; render();
    }
    else if (a === "sg-scope") { schReadCrit(); const ph = el.dataset.ph, sc = SD.criteria.scope = SD.criteria.scope || []; const i = sc.indexOf(ph); if (i >= 0) sc.splice(i, 1); else { const order = schConsPhases(schProj(SD.project_id)); sc.push(ph); sc.sort((x, y) => order.indexOf(x) - order.indexOf(y)); } schDirty(); render(); }
    else if (a === "sg-gen") { schReadCrit(); if (!SD.criteria.scope || !SD.criteria.scope.length) { toast("Choose at least one phase in the scope."); return; }
      const g = schGenerate(schProj(SD.project_id), SD.criteria, SD); const extra = SD.stages.filter(st => !SD.criteria.scope.includes(st.ph) && !allPhaseIds(schProj(SD.project_id)).includes(st.ph));
      SD.stages = g.stages.concat(extra); SD.lines = g.lines.concat(SD.lines.filter(l => extra.some(st => st.ph === l.ph)));
      schDirty(); render(); toast(g.fit ? (g.fit.spare >= 0 ? `Schedule generated to finish by ${schFmt(g.fit.end, true)}, ${g.fit.spare} days before the deadline${g.fit.ratio < 0.8 ? `, with durations cut to ${Math.round(g.fit.ratio * 100)}% of usual` : ""}.` : `Too tight: even squeezed, it ends ${schFmt(g.fit.end, true)}, ${-g.fit.spare} days after the deadline.`) : "Schedule generated. Adjust anything below, then save."); }
    else if (a === "sg-save") { el.disabled = true; await schSave(); render(); toast("Draft saved"); }
    else if (a === "sg-send") { if (!SD.lines.length) { toast("Generate the schedule first."); return; } el.disabled = true; await schSave("review", { sent_at: new Date().toISOString() }); SD = null; render(); toast("Sent to Engr. Lester for approval"); }
    else if (a === "sg-approve") { if (!SD.lines.length) { toast("Generate the schedule first."); return; } el.disabled = true; await schSave("client", { owner_approved_at: new Date().toISOString(), owner_note: "" }); SD = null; render(); toast("Approved and sent to the client for their approval"); }
    else if (a === "sg-return") { const note = prompt("What should be changed?") || ""; if (!note.trim()) return; el.disabled = true; await schSave("returned", { owner_note: note.trim() }); SD = null; render(); toast("Returned with your notes"); }
    else if (a === "sg-delete") { if (!el.dataset.armed) { el.dataset.armed = 1; el.textContent = "Click again to delete"; return; } await q(sb.from("schedules").delete().eq("id", SD.id)); S.schedules = S.schedules.filter(x => x.id !== SD.id); SD = null; location.hash = "schedules"; render(); toast("Draft deleted"); }
    else if (a === "sg-unsend") { await q(sb.from("schedules").update({ status: "draft" }).eq("id", id || S.schedId)); await schLoad(); toast("Taken back. The client no longer sees it."); }
    else if (a === "sg-revise") {
      const s = schOf(S.schedId); const open = schOpenFor(s.project_id)[0]; if (open) { S.schedId = open.id; SD = null; render(); toast("A revision is already in preparation."); return; }
      el.disabled = true;
      const r = await sb.from("schedules").insert({ project_id: s.project_id, rev: s.rev + 1, status: "draft", criteria: s.criteria, stages: s.stages, lines: s.lines }).select().single();
      if (r.error) throw r.error; S.schedules.unshift(r.data); S.schedId = r.data.id; SD = null; render(); toast(`Rev ${r.data.rev} started. The approved Rev ${s.rev} stays in force until the client approves this one.`);
    }
    // stages and lines
    else if (a === "sg-addstage") { schReadCrit(); const nm = (prompt("Name of the new stage") || "").trim(); if (!nm) return; SD.stages.push({ ph: "x" + schUid(), name: nm }); schDirty(); render(); }
    else if (a === "sg-rename") { const st = SD.stages[+el.dataset.i]; const nm = (prompt("Stage name", st.name) || "").trim(); if (!nm) return; st.name = nm; schDirty(); render(); }
    else if (a === "sg-stup" || a === "sg-stdn") { const i = +el.dataset.i, j = a === "sg-stup" ? i - 1 : i + 1; if (j < 0 || j >= SD.stages.length) return; [SD.stages[i], SD.stages[j]] = [SD.stages[j], SD.stages[i]]; schDirty(); render(); }
    else if (a === "sg-stdel") { const i = +el.dataset.i, st = SD.stages[i]; if (!el.dataset.armed) { el.dataset.armed = 1; el.textContent = "Sure?"; return; }
      const gone = new Set(SD.lines.filter(l => l.ph === st.ph && !l.ms).map(l => l.id)); SD.lines = SD.lines.filter(l => !gone.has(l.id)); SD.lines.forEach(l => { l.deps = (l.deps || []).filter(d => !gone.has(d.id)); });
      SD.stages.splice(i, 1); if (SD.criteria.scope) SD.criteria.scope = SD.criteria.scope.filter(x => x !== st.ph); schDirty(); render(); }
    else if (a === "sg-up" || a === "sg-dn") { const i = SD.lines.findIndex(l => l.id === id), me = SD.lines[i];
      const same = SD.lines.map((l, k) => [l, k]).filter(([l]) => l.ph === me.ph && !l.ms).map(([, k]) => k), pos = same.indexOf(i), j = same[a === "sg-up" ? pos - 1 : pos + 1];
      if (j == null) return; [SD.lines[i], SD.lines[j]] = [SD.lines[j], SD.lines[i]]; schDirty(); render(); }
    else if (a === "sg-del") { const l = SD.lines.find(x => x.id === id); if (!el.dataset.armed) { el.dataset.armed = 1; el.textContent = "?"; el.title = "Click again to remove"; return; } SCH_HIST.label = "removed " + l.name;
      if (IS("owner") && schItem(schProj(SD.project_id), l) && confirm(`Also remove "${l.name}" from the project's checklist in Projects & Phases? Its progress will be removed too.\n\nOK = remove from both · Cancel = remove from the schedule only`)) (SD._rm = SD._rm || []).push(l.ph + "/" + l.it);
      SD.lines.forEach(x => { if (x.deps.some(d => d.id === id)) x.deps = x.deps.filter(d => d.id !== id).concat(x.deps.some(d => d.id !== id) ? [] : (l.deps || [])); });
      SD.lines = SD.lines.filter(x => x.id !== id); schDirty(); render(); }
    else if (a === "sg-sugadd" || a === "sg-sugadj") {
      const nm = (document.getElementById("sl-name").value || "").trim(); if (!nm) { toast("Type the name of the work first."); return; }
      const sug = schSuggest(SD, nm, S.sgEdit.si);
      if (a === "sg-sugadd") { SCH_HIST.label = "added " + nm; schInsertLine(sug.line, sug.before); closeModal(); S.sgEdit = null; schDirty(); render(); toast(`${nm} added: ${schFmt(sug.start)} to ${schFmt(sug.end)}`); return; }
      S.sgEdit.line = { ...sug.line }; S.sgEdit.before = sug.before;
      const g = id => document.getElementById(id); if (g("sl-stage")) g("sl-stage").value = sug.line.ph; if (g("sl-dur")) g("sl-dur").value = sug.line.dur;
      g("sl-deps").innerHTML = sug.line.deps.map(schLineForm.depRow).join("") || `<p class="small muted" style="margin:0">No links.</p>`;
      g("sl-detail").hidden = false; g("sl-sugbtn").hidden = true;
      if (sug.before.length) g("sl-detail").insertAdjacentHTML("afterbegin", `<p class="small muted" style="margin:0 0 6px">Also: ${sug.before.map(id => esc((SD.lines.find(x => x.id === id) || {}).name)).join(", ")} will start after this line.</p>`);
    }
    else if (a === "sg-addmissing") { schReadCrit(); const miss = schMissingItems(SD); miss.forEach(m => { const sug = schSuggest(SD, m.it.name, 0, m.ph); sug.line.it = m.it.id; schInsertLine(sug.line, sug.before); }); schDirty(); render(); toast(`${miss.length} item${miss.length > 1 ? "s" : ""} added to the schedule`); }
    else if (a === "sg-split") { const s = SD && SD.id === S.schedId ? SD : schOf(S.schedId); const p = schProj(s.project_id); if (Object.keys(schCosts(p)).length && !el.dataset.armed) { el.dataset.armed = 1; el.textContent = "Replace the costs? Click again"; return; } el.disabled = true; await schSplitContract(s); render(); }
    else if (a === "sg-addline") { schReadCrit(); schLineForm(null, +el.dataset.i); }
    else if (a === "sg-line") { schReadCrit(); schLineForm(SD.lines.find(l => l.id === id)); }
    else if (a === "sg-depadd") { const box = document.getElementById("sl-deps"), l = schReadLineForm(), others = SD.lines.filter(x => x.id !== l.id && !x.ms); if (!others.length) return;
      const at = SD.lines.findIndex(x => x.id === l.id), above = (at > 0 ? SD.lines.slice(0, at) : SD.lines.filter(x => x.ph === l.ph)).filter(x => !x.ms && x.id !== l.id).pop() || others[0];
      l.deps.push({ id: above.id, t: "FS", lag: 0 }); box.innerHTML = l.deps.map(schLineForm.depRow).join(""); }
    else if (a === "sg-deprm") { const l = schReadLineForm(); l.deps.splice(+el.dataset.i, 1); document.getElementById("sl-deps").innerHTML = l.deps.map(schLineForm.depRow).join("") || `<p class="small muted" style="margin:0">No links.</p>`; }
    else if (a === "sg-linesave") { const l = schReadLineForm(); l.edited = true; SCH_HIST.label = (SD.lines.some(x => x.id === l.id) ? "edited " : "added ") + l.name; const i = SD.lines.findIndex(x => x.id === l.id);
      if (i >= 0) SD.lines[i] = l; else schInsertLine(l, S.sgEdit.before);
      if (schCPM(SD).loops) toast("One of the links loops back to this line, so it is ignored. Check the links.");
      closeModal(); S.sgEdit = null; schDirty(); render(); }
    else if (a === "sg-linedel") { closeModal(); const l = SD.lines.find(x => x.id === id);
      if (IS("owner") && schItem(schProj(SD.project_id), l) && confirm(`Also remove "${l.name}" from the project's checklist in Projects & Phases?\n\nOK = remove from both · Cancel = remove from the schedule only`)) (SD._rm = SD._rm || []).push(l.ph + "/" + l.it);
      SD.lines.forEach(x => { if (x.deps.some(d => d.id === id)) x.deps = x.deps.filter(d => d.id !== id).concat(x.deps.some(d => d.id !== id) ? [] : (l.deps || [])); }); SD.lines = SD.lines.filter(x => x.id !== id); schDirty(); render(); }
    // actual progress (approved schedules)
    else if (a === "sg-acttog") { const s = schOf(S.schedId), l = s.lines.find(x => x.id === id); l.act = { ...(l.act || {}), on: !(l.act && l.act.on) }; render(); if (!l.act.on && !l.act.s && !l.act.pct) return; await schSaveActual(s, id, false); }
    // client
    else if (a === "sg-capprove" || a === "sg-cchanges") {
      const s = (S.schedules || []).find(x => x.status === "client" && (!S.schedId || x.id === S.schedId)) || (S.schedules || []).find(x => x.status === "client"); if (!s) return;
      const msg = t => { document.getElementById("sg-cmsg").innerHTML = `<div class="amsg bad">${esc(t)}</div>`; };
      if (a === "sg-cchanges") { const note = prompt("What would you like us to change in the schedule?") || ""; if (!note.trim()) return; el.disabled = true; await q(sb.rpc("respond_schedule", { sid: s.id, accept: false, note: note.trim(), sig: "", ack: false })); await schLoad(); toast("Sent. LDM will prepare a revised schedule."); return; }
      if (!document.getElementById("sg-ack").checked) return msg("Please tick the acknowledgement first.");
      const sig = SG_PAD ? await SG_PAD.get() : ""; if (!sig) return msg("Please sign in the signature box.");
      if (!document.getElementById("sg-agree").checked) return msg("Please tick that you have reviewed the schedule and agree to it.");
      el.disabled = true; await q(sb.rpc("respond_schedule", { sid: s.id, accept: true, note: "", sig, ack: true })); await schLoad(); toast("Thank you. The schedule is approved.");
    }
  } catch (err) { toast(friendly(err)); el.disabled = false; }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "sg-desc" && SD) { schReadCrit(); clearTimeout(schReadCrit.t); schReadCrit.t = setTimeout(() => { const b = document.getElementById("sg-und"); if (b) b.innerHTML = schUnderstoodHtml(SD); }, 350); return; }
  if (t.id === "sl-name" && document.getElementById("sl-sug") && SD) { const nm = t.value.trim(), box = document.getElementById("sl-sug");
    box.innerHTML = nm.length < 3 ? `<p class="small muted" style="margin:0">Type the work. The portal suggests its stage, work days and links.</p>` : schSuggestHtml(SD, schSuggest(SD, nm, S.sgEdit && S.sgEdit.si)); }
  if (t.dataset && t.dataset.cost && IS("owner")) { const s = SD && SD.id === S.schedId ? SD : schOf(S.schedId); const p = schProj(s.project_id), l = s.lines.find(x => x.id === t.dataset.cost); if (!l) return;
    const costs = S.costDraft[p.id] = { ...schCosts(p) }; const v = Math.max(0, +t.value || 0); if (v) costs[schCostKey(p, l)] = v; else delete costs[schCostKey(p, l)];
    clearTimeout(SCH_COST_T); SCH_COST_T = setTimeout(() => { if (schItem(p, l) || !schEditable(s)) schSaveCosts(p.id); }, 900); }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset && t.dataset.cost) { render(); return; }
  if (t.id === "sl-pinmode") { const pin = document.getElementById("sl-pin"); if (pin) pin.hidden = t.value !== "pin"; return; }
  if (t.dataset && t.dataset.und && SD) { schReadCrit(); const off = SD.criteria.off = (SD.criteria.off || []).filter(k => k !== t.dataset.und); if (!t.checked) off.push(t.dataset.und); schDirty("changed what the portal uses"); document.getElementById("sg-und").innerHTML = schUnderstoodHtml(SD); return; }
  if (t.id === "sg-type" && SD) { schReadCrit(); const T = SCH_TYPES[t.value] || {}, p = schProj(SD.project_id), ap = new Set(applicable(p)), order = schConsPhases(p);
    const sc = new Set(SD.criteria.scope || []); (T.on || []).forEach(ph => ap.has(ph) && sc.add(ph)); (T.off || []).forEach(ph => sc.delete(ph));
    if (t.value === "house" || t.value === "commercial" || t.value === "steel") { ["Structural", "Roofing & Masonry"].forEach(ph => ap.has(ph) && sc.add(ph)); }
    SD.criteria.scope = order.filter(ph => sc.has(ph)); schDirty("changed the project type"); render(); return; }
  if (SD && t.closest && t.closest(".sg-crit")) { schReadCrit(); schDirty("changed the criteria"); if (t.id === "sg-area" || t.id === "sg-storeys") render(); return; }
  if (t.dataset && t.dataset.act) { // actual started / finished / % done
    const s = schOf(S.schedId); if (!s) return; const l = s.lines.find(x => x.id === t.dataset.id); if (!l) return; const a = l.act = { ...(l.act || {}), on: true };
    if (t.dataset.act === "pct") { a.pct = Math.max(0, Math.min(100, Math.round(+t.value || 0))); if (a.pct >= 100 && !a.f) a.f = schIso(new Date()); if (a.pct < 100) a.f = ""; if (a.pct > 0 && !a.s) a.s = schIso(new Date()); }
    else { a[t.dataset.act] = t.value || ""; if (t.dataset.act === "f" && a.f) { a.pct = 100; if (!a.s) a.s = a.f; } if (t.dataset.act === "f" && !a.f && +a.pct >= 100) a.pct = 90; }
    const pctChanged = t.dataset.act === "pct" || t.dataset.act === "f";
    clearTimeout(SCH_ACT_T); SCH_ACT_T = setTimeout(() => schSaveActual(s, l.id, pctChanged), 150);
  }
});
// drag a bar to move it, or its right end to change the work days
let SG_DRAG = null;
document.addEventListener("pointerdown", e => {
  const b = e.target.closest && e.target.closest(".sg-bar[data-bar]"); if (!b || !SD) return;
  const r = b.getBoundingClientRect(), resize = e.clientX > r.right - 9;
  SG_DRAG = { id: b.dataset.bar, el: b, x0: e.clientX, l0: parseFloat(b.style.left), w0: parseFloat(b.style.width), resize, moved: false };
  b.setPointerCapture(e.pointerId); e.preventDefault();
});
document.addEventListener("pointermove", e => { const d = SG_DRAG; if (!d) return; const dx = e.clientX - d.x0; if (Math.abs(dx) > 3) d.moved = true;
  if (d.resize) d.el.style.width = Math.max(schChart.ppd, d.w0 + dx) + "px"; else d.el.style.left = d.l0 + dx + "px"; });
document.addEventListener("pointerup", e => {
  const d = SG_DRAG; SG_DRAG = null; if (!d || !d.moved || !SD) return;
  const l = SD.lines.find(x => x.id === d.id); if (!l) return; const c = schCPM(SD), n = c.n[l.id], ppd = schChart.ppd;
  const dd = Math.round((e.clientX - d.x0) / ppd);
  if (d.resize) { const endIso = schIso(new Date(schD(n.end).getTime() + dd * 864e5)); l.dur = Math.max(1, schIdx(c.cal, endIso) - n.es + (c.cal[schIdx(c.cal, endIso)] === endIso ? 1 : 0)); }
  else { const want = schIso(new Date(schD(n.start).getTime() + dd * 864e5)); l.pin = c.cal[schIdx(c.cal, want)];
    const c2 = schCPM(SD); if (c2.n[l.id].start > l.pin) toast(`${l.name} can't start before the lines it is linked to. Click its name to change the links so works can overlap.`); }
  l.edited = true; schDirty((d.resize ? "changed the work days of " : "moved ") + l.name); render();
});

/* ---------- wiring ---------- */
VIEWS.schedules = vSchedules; VIEWS.schedule = vSchedule;
{ const i = NAV.owner.findIndex(e => e[0] === "progress"); NAV.owner.splice(i + 1, 0, ["schedules", "Schedules"]); }
NAV.employee.splice(1, 0, ["schedules", "Schedules"]);
NAV.client.splice(1, 0, ["schedule", "Schedule"]);
{ const a0 = allowed; allowed = function () { const r = a0.apply(this, arguments); return IS("client") ? r : r.concat(["schedule"]); }; }
let SG_PAD = null;
{ const r0 = render; render = function () {
  if (S.loaded && S.schedules === null && !S.schedLoading && ROLE) schLoad();
  r0.apply(this, arguments);
  const v = current(); document.querySelectorAll("#nav a").forEach(a => { if (v === "schedule" && a.dataset.v === "schedules") a.classList.add("on"); });
  const box = document.getElementById("sg-sig"); if (box && !box.dataset.on && typeof sigMount === "function") { box.dataset.on = 1; SG_PAD = sigMount(box, {}); }
}; }
// Dashboard: projects behind schedule
{ const o0 = vOverview; vOverview = function () { const h = o0.apply(this, arguments); if (!S.schedules || !S.schedules.length) return h;
  const st = S.projects.map(p => ({ p, s: schApproved(p.id) })).filter(x => x.s).map(x => ({ ...x, st: schStatus(x.s) })), behind = st.filter(x => x.st.st === "behind");
  const rev = (S.schedules || []).filter(x => x.status === "review").length;
  if (!st.length && !rev) return h;
  const card = `<div class="card sg-dash ${behind.length ? "hot" : ""}"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:0">Schedules</h2><a href="#schedules" class="small">All schedules →</a></div>
    <p style="margin:6px 0 0">${behind.length ? `<b class="neg">${behind.length} project${behind.length > 1 ? "s" : ""} behind schedule:</b> ${behind.map(x => `<a href="#" data-a="sg-open" data-id="${x.s.id}">${esc(x.p.name)}</a> (${x.st.days} days)`).join(", ")}` : `All ${st.length} scheduled project${st.length === 1 ? " is" : "s are"} on track or ahead.`}${rev ? ` · <b>${rev}</b> waiting for your approval` : ""}</p></div>`;
  const at = h.indexOf('<div class="grid-tiles">'); return at < 0 ? card + h : h.slice(0, at) + card + h.slice(at); }; VIEWS.overview = vOverview; }
// Client: schedule waiting for approval
{ const b0 = attentionBox; attentionBox = function () { let h = b0.apply(this, arguments); const pend = (S.schedules || []).filter(x => x.status === "client"); if (!pend.length) return h;
  const li = pend.map(s => `<li><span class="ai">▤</span><div><b>Construction schedule to approve</b><span class="small muted">${esc(projName(s.project_id))} · please review and sign</span></div><a href="#schedule" class="btn sm">Review</a></li>`).join("");
  if (!h) return `<div class="card attn"><h2>Needs your attention <span class="n">${pend.length}</span></h2><ul>${li}</ul></div>`;
  return h.replace(/<span class="n">(\d+)<\/span>/, (m, n) => `<span class="n">${+n + pend.length}</span>`).replace("<ul>", "<ul>" + li); }; }
if (ROLE && S.loaded) { buildNav(); render(); }

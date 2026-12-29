/* =========================================================
 * EnviData API — shared server code (Vercel Node functions)
 * - reads the same config.js / datasets.js / engine.js as the website
 * - loads the published Google Sheet CSVs (cached in memory for a few minutes)
 * - API keys: self-service, stateless (HMAC-signed with ENVIDATA_API_SECRET)
 * - every key registration and data request is written to the download log
 * Files in api/_lib are not exposed as endpoints (leading underscore).
 * ========================================================= */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const EN = require("../../assets/engine.js");

const ROOT = path.join(__dirname, "..", "..");
const VERSION = "1.0";
const CACHE_MS = 5 * 60 * 1000;          // reuse a downloaded sheet for 5 minutes
const MAX_ROWS = 100000;                 // largest table one request may return
const MAX_DAYS = 3700;                   // ~10 years per request

/* ---------------- website metadata (config.js / datasets.js are browser scripts) ---------------- */
function loadBrowserScript(file) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "assets", file), "utf8"), sandbox, { filename: file });
  return sandbox.window;
}
const CONFIG = loadBrowserScript("config.js").CONFIG || {};
const D = loadBrowserScript("datasets.js").DATASETS || {};
const DS_KEYS = Object.keys(D);

/* ---------------- CSV ---------------- */
function parseCSV(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const out = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.length > 1 || row[0] !== "") out.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); if (row.length > 1 || row[0] !== "") out.push(row); }
  if (!out.length) return [];
  const head = out[0].map((h) => h.trim());
  return out.slice(1).map((r) => { const o = {}; head.forEach((h, i) => { o[h] = r[i] === undefined ? "" : r[i]; }); return o; });
}
const csvCell = (v) => { if (v == null) return ""; const s = String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCSV = (head, rows) => [head.map(csvCell).join(",")].concat(rows.map((r) => r.map(csvCell).join(","))).join("\r\n");

/* ---------------- data loading with cache ---------------- */
const cache = new Map();                 // ds → { at, rows, promise }
async function fetchText(url, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { redirect: "follow" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const t = await r.text();
      if (!t.trim()) throw new Error("ไฟล์ว่าง");
      return t;
    } catch (e) { err = e; await new Promise((s) => setTimeout(s, 700 * (i + 1))); }
  }
  throw err;
}
async function getRows(ds) {
  const c = cache.get(ds);
  if (c && c.rows && Date.now() - c.at < CACHE_MS) return c.rows;
  if (c && c.promise) return c.promise;
  const url = CONFIG.sources && CONFIG.sources[ds];
  if (!url) throw httpError(503, "source_not_configured", `ยังไม่ได้ตั้งค่าแหล่งข้อมูลของชุด ${ds}`);
  const promise = fetchText(url).then((text) => {
    const rows = EN.prepare(ds, parseCSV(text), D[ds].dateField, CONFIG.dateOrder);
    cache.set(ds, { at: Date.now(), rows });
    return rows;
  }).catch((e) => {
    cache.delete(ds);
    if (c && c.rows) return c.rows;      // serve the previous copy if Google Sheets is briefly unavailable
    throw httpError(502, "source_unavailable", `โหลดข้อมูลจาก Google Sheet ไม่สำเร็จ (${e.message})`);
  });
  cache.set(ds, Object.assign({}, c, { promise }));
  return promise;
}

/* ---------------- HTTP helpers ---------------- */
function httpError(status, code, message, extra) { const e = new Error(message); e.status = status; e.code = code; e.extra = extra; return e; }
function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-API-Key");
  res.setHeader("Access-Control-Expose-Headers", "X-EnviData-Rows, X-EnviData-Auth");
}
function send(res, status, body, { type = "application/json; charset=utf-8", cache = "no-store", filename } = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", cache);
  if (filename) res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.end(typeof body === "string" ? body : JSON.stringify(body, null, 2));
}
const sendError = (res, e) => {
  const status = e.status || 500;
  if (status >= 500 && !e.code) console.error(e);
  send(res, status, Object.assign({ ok: false, error: { code: e.code || "server_error", message: e.code ? e.message : "เกิดข้อผิดพลาดในระบบ" } }, e.extra || {}));
};
const getParams = (req) => Object.fromEntries(new URL(req.url, "http://localhost").searchParams);
async function readBody(req) {
  if (req.body !== undefined && req.body !== null) return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body;
  const chunks = []; for await (const ch of req) chunks.push(ch);
  const s = Buffer.concat(chunks).toString("utf8");
  return s ? JSON.parse(s) : {};
}
const baseUrl = (req) => {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
  const proto = req.headers["x-forwarded-proto"] || (/^localhost|^127\./.test(host) ? "http" : "https");
  return `${proto}://${host}`;
};
/* wrap an endpoint: CORS, OPTIONS, allowed methods, errors */
const handler = (methods, fn) => async (req, res) => {
  cors(res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (!methods.includes(req.method)) return sendError(res, httpError(405, "method_not_allowed", `ใช้ได้เฉพาะ ${methods.join(", ")}`));
  try { await fn(req, res); } catch (e) { sendError(res, e); }
};

/* ---------------- API keys ---------------- */
const SECRET = process.env.ENVIDATA_API_SECRET || "";
const REVOKED = new Set(String(process.env.ENVIDATA_REVOKED || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
const b64u = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
const sign = (p) => b64u(crypto.createHmac("sha256", SECRET).update("envidata-key:" + p).digest()).slice(0, 32);
function issueKey(u) {
  const p = b64u(JSON.stringify({ e: u.email, o: u.organization, t: u.organization_type, p: u.purpose, i: new Date().toISOString().slice(0, 10) }));
  return `ed1.${p}.${sign(p)}`;
}
function verifyKey(key) {
  const m = /^ed1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{32})$/.exec(String(key || "").trim());
  if (!m || !SECRET) return null;
  const a = Buffer.from(sign(m[1])), b = Buffer.from(m[2]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const u = JSON.parse(fromB64u(m[1]));
    if (REVOKED.has(String(u.e).toLowerCase()) || REVOKED.has(m[2].toLowerCase())) return { revoked: true };
    return { email: u.e, organization: u.o, organization_type: u.t, purpose: u.p, issued: u.i };
  } catch (_) { return null; }
}
/* data endpoints need a key; with no secret configured the API runs in "open" mode (for testing) */
function authenticate(req) {
  const key = req.headers["x-api-key"] || getParams(req).key || "";
  if (!SECRET) return { mode: "open", user: { email: "", organization: "(open mode)", organization_type: "", purpose: "" } };
  if (!key) throw httpError(401, "key_required", "ต้องใช้ API key · ขอได้ที่หน้า “เชื่อมต่อ API” ของเว็บไซต์ แล้วส่งใน header X-API-Key หรือพารามิเตอร์ key");
  const u = verifyKey(key);
  if (!u) throw httpError(401, "invalid_key", "API key ไม่ถูกต้อง");
  if (u.revoked) throw httpError(403, "key_revoked", "API key นี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ");
  return { mode: "key", user: u };
}

/* ---------------- download log (same Google Sheet as website downloads) ---------------- */
async function log(entry) {
  if (!CONFIG.logEndpoint || process.env.ENVIDATA_NO_LOG === "1") return;   // NO_LOG: local testing only
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
  try {
    await fetch(CONFIG.logEndpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ timestamp: new Date().toISOString() }, entry)), signal: ctl.signal });
  } catch (e) { console.warn("log failed:", e.message); } finally { clearTimeout(t); }
}

/* ---------------- request → engine query ---------------- */
const list = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function dataset(ds) {
  if (!ds) throw httpError(400, "missing_ds", "ต้องระบุชุดข้อมูล ds", { valid: DS_KEYS });
  if (!D[ds]) throw httpError(400, "invalid_ds", `ไม่รู้จักชุดข้อมูล “${ds}”`, { valid: DS_KEYS });
  return D[ds];
}
/* params may be plain query parameters, or q=<the JSON of a table-builder share link> */
function buildQuery(params, rows) {
  let p = Object.assign({}, params);
  if (p.q) {
    let s; try { s = JSON.parse(p.q); } catch (_) { throw httpError(400, "invalid_q", "พารามิเตอร์ q ต้องเป็น JSON ของลิงก์คำขอจากหน้าสร้างตารางข้อมูล"); }
    p = Object.assign({}, p, { ds: s.ds, from: s.from, to: s.to, grain: s.grain, group: s.group, combine: s.combine,
      regions: (s.regions || []).join(","), stations: (s.stations || []).join(","),
      vars: Object.entries(s.vars || {}).filter(([, a]) => a.length).map(([k, a]) => [k].concat(a).join(":")).join(",") });
  }
  const ds = p.ds; dataset(ds);
  const vars = EN.VARS[ds], warnings = [];
  const grain = p.grain || "day", group = p.group || "station", combine = p.combine || "mean";
  if (!EN.GRAIN[grain]) throw httpError(400, "invalid_grain", `grain ต้องเป็น ${Object.keys(EN.GRAIN).join(" / ")}`);
  if (!EN.GROUP[group]) throw httpError(400, "invalid_group", `group ต้องเป็น ${Object.keys(EN.GROUP).join(" / ")}`);
  if (!EN.COMBINE.some((c) => c[0] === combine)) throw httpError(400, "invalid_combine", `combine ต้องเป็น ${EN.COMBINE.map((c) => c[0]).join(" / ")}`);

  // variables:  vars=MaxTemperature:mean:max,MinTemperature   (stats default to `stats`, else mean)
  const statKeys = EN.STATS.map((s) => s[0]), defStats = p.stats ? list(p.stats) : ["mean"];
  const vq = {};
  const vlist = p.vars ? list(p.vars) : [vars[0].k];
  vlist.forEach((item) => {
    const [k, ...st] = item.split(":").map((x) => x.trim()).filter(Boolean);
    if (!vars.some((v) => v.k === k)) throw httpError(400, "invalid_var", `ไม่รู้จักตัวแปร “${k}” ในชุด ${ds}`, { valid: vars.map((v) => v.k) });
    const use = st.length ? st : defStats;
    use.forEach((s) => { if (!statKeys.includes(s)) throw httpError(400, "invalid_stat", `ไม่รู้จักค่าสถิติ “${s}”`, { valid: statKeys }); });
    vq[k] = [...new Set((vq[k] || []).concat(use))];
  });
  if (grain === "day" && Object.values(vq).some((a) => a.some((s) => s !== "mean")))
    warnings.push("ข้อมูลรายวันมี 1 ค่าต่อวันต่อสถานี จึงส่งเฉพาะค่าของวันนั้น (ค่าสถิติอื่นใช้ได้เมื่อ grain = week / month / year)");
  if (grain === "day") Object.keys(vq).forEach((k) => { vq[k] = ["mean"]; });

  // dates (default: last 30 days that the dataset has)
  const [h0, h1] = EN.dayRange(rows);
  const to = p.to || h1, from = p.from || (h1 ? EN.shiftDay(to, -29) : "");
  if (!ISO.test(from) || !ISO.test(to)) throw httpError(400, "invalid_date", "from / to ต้องอยู่ในรูปแบบ YYYY-MM-DD (ค.ศ.)");
  if (from > to) throw httpError(400, "invalid_range", "from ต้องไม่อยู่หลัง to");
  if ((EN.keyDate(to) - EN.keyDate(from)) / 864e5 > MAX_DAYS) throw httpError(400, "range_too_long", `ขอได้ไม่เกิน ${MAX_DAYS} วันต่อครั้ง`);
  if (to < h0 || from > h1) warnings.push(`ไม่มีข้อมูลในช่วงที่ขอ · ชุดนี้มีข้อมูล ${h0} ถึง ${h1}`);
  else if (from < h0 || to > h1) warnings.push(`มีข้อมูลเพียงบางส่วนของช่วงที่ขอ · ชุดนี้มีข้อมูล ${h0} ถึง ${h1}`);

  // stations: stations=… | provinces=… | regions=… | (all)
  const all = EN.stationList(rows);
  let chosen = all;
  if (p.stations) {
    const names = list(p.stations), known = new Set(all.map((s) => s.name));
    const unknown = names.filter((n) => !known.has(n));
    if (unknown.length) throw httpError(400, "unknown_station", `ไม่พบสถานี: ${unknown.slice(0, 10).join(", ")}${unknown.length > 10 ? " …" : ""}`, { hint: `ดูรายชื่อที่ /api/v1/stations?ds=${ds}` });
    chosen = all.filter((s) => names.includes(s.name));
  } else {
    if (p.regions) { const r = list(p.regions).map(EN.normRegion); chosen = chosen.filter((s) => r.includes(s.reg)); }
    if (p.provinces) { const r = list(p.provinces).map(EN.normProv); chosen = chosen.filter((s) => r.includes(s.prov)); }
    if ((p.regions || p.provinces) && !chosen.length) throw httpError(400, "no_station", "ไม่มีสถานีในพื้นที่ที่ระบุ", { hint: `ดูรายชื่อภาค/จังหวัดที่ /api/v1/stations?ds=${ds}` });
  }
  if (group === "province") warnings.push("ข้อมูลรายจังหวัดมาจากเฉพาะจังหวัดที่มีสถานีตรวจวัด จึงอาจไม่ครบทุกจังหวัด และเป็นค่าจากจุดที่ตั้งสถานี ไม่ใช่ค่าตัวแทนของทั้งจังหวัด");
  else if (group !== "station") warnings.push(`ค่า${EN.GROUP[group].replace("รวม", "")}คำนวณจากเฉพาะสถานีที่เลือกและมีข้อมูลในช่วงนั้น ไม่ใช่ค่าตัวแทนของทั้งพื้นที่`);

  const q = { ds, stations: chosen.map((s) => s.name), from, to, grain, group, combine, vars: vq };
  return { q, all, warnings, coverage: { from: h0, to: h1 } };
}

const citation = (info, desc) => `${info.title}. ${info.agency}. ประมวลผลผ่าน EnviData API: ${desc}. เข้าถึงเมื่อ ${EN.outDate(new Date())}.`;

module.exports = {
  EN, CONFIG, D, DS_KEYS, VERSION, MAX_ROWS, SECRET,
  parseCSV, toCSV, getRows, httpError, send, sendError, getParams, readBody, baseUrl, handler,
  issueKey, verifyKey, authenticate, log, dataset, buildQuery, citation, list
};

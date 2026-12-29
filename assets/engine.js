/* =========================================================
 * EnviData — shared data engine
 * Used by BOTH the website (browser: window.ENGINE) and the API (Node: require).
 * Keep all parsing, station/variable definitions and the table computation here,
 * so a table from "สร้างตารางข้อมูล" and from /api/v1/data are always identical.
 * ========================================================= */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ENGINE = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------------- utils ---------------- */
  const num = (v) => { if (v === "" || v == null) return null; const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const keyDate = (k) => { const [y, m, d] = k.split("-"); return new Date(+y, +m - 1, +d); };
  const outDate = (d, withTime) => d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}${withTime ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}` : ""}` : "";
  const shiftDay = (iso, days) => { const d = keyDate(iso); d.setDate(d.getDate() + days); return dayKey(d); };
  const uniq = (a) => [...new Set(a)].filter(Boolean);

  /* Dates: Google Sheets "Publish to web" writes dates in the sheet's locale
   * (US locale → M/D/YYYY H:mm:ss). Detect day/month order per dataset. */
  const SLASH_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/;
  const ISO_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/;
  function detectDateOrder(values, forced) {
    if (forced === "dmy" || forced === "mdy") return forced;
    let firstBig = false, secondBig = false;
    for (const v of values) {
      const m = String(v || "").trim().match(SLASH_RE);
      if (!m) continue;
      if (+m[1] > 12) firstBig = true;
      if (+m[2] > 12) secondBig = true;
      if (firstBig || secondBig) break;
    }
    return secondBig ? "mdy" : firstBig ? "dmy" : "mdy";
  }
  function parseDate(s, order = "dmy") {
    s = String(s || "").trim();
    let m = s.match(ISO_RE);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    m = s.match(SLASH_RE);
    if (!m) return null;
    const [d, mo] = order === "mdy" ? [+m[2], +m[1]] : [+m[1], +m[2]];
    let y = +m[3]; if (y > 2400) y -= 543;               // พ.ศ. → ค.ศ.
    const dt = new Date(y, mo - 1, d, +(m[4] || 0), +(m[5] || 0));
    return isNaN(dt) || dt.getMonth() !== mo - 1 ? null : dt;
  }

  /* ---------------- parameters ---------------- */
  const A_PARAMS = {
    AQI: ["ดัชนีคุณภาพอากาศ (AQI)", "", 0], PM25: ["PM2.5", "µg/m³", 1], PM10: ["PM10", "µg/m³", 0],
    O3: ["โอโซน (O₃)", "ppb", 0], CO: ["คาร์บอนมอนอกไซด์ (CO)", "ppm", 2], NO2: ["ไนโตรเจนไดออกไซด์ (NO₂)", "ppb", 0], SO2: ["ซัลเฟอร์ไดออกไซด์ (SO₂)", "ppb", 0]
  };
  const R_PARAMS = {
    do: ["ออกซิเจนละลายน้ำ (DO)", "mg/L", 2], ph: ["pH", "", 2], ec: ["ค่าการนำไฟฟ้า (EC)", "µS/cm", 0],
    temp: ["อุณหภูมิน้ำ", "°C", 1], salinity: ["ความเค็ม", "ppt", 2], tur: ["ความขุ่น", "NTU", 1],
    bod: ["BOD", "mg/L", 2], cod: ["COD", "mg/L", 1], nh4n: ["แอมโมเนีย-ไนโตรเจน", "mg/L", 2]
  };
  const T_PARAMS = {
    free_chlorine_mgL: ["คลอรีนอิสระคงเหลือ", "mg/L", 2], turbidity_NTU: ["ความขุ่น", "NTU", 3], pH: ["pH", "", 2],
    conductivity_uScm: ["ค่าการนำไฟฟ้า", "µS/cm", 1], salinity_gL: ["ความเค็ม", "g/L", 3], chloride_mgL: ["คลอไรด์", "mg/L", 1]
  };

  /* ---------------- geography: province → region ---------------- */
  const REGIONS = ["ภาคเหนือ", "ภาคตะวันออกเฉียงเหนือ", "ภาคกลาง", "ภาคตะวันออก", "ภาคตะวันตก", "ภาคใต้"];
  const REGION_OF = {};
  [
    ["ภาคเหนือ", "เชียงราย เชียงใหม่ น่าน พะเยา แพร่ แม่ฮ่องสอน ลำปาง ลำพูน อุตรดิตถ์"],
    ["ภาคตะวันออกเฉียงเหนือ", "กาฬสินธุ์ ขอนแก่น ชัยภูมิ นครพนม นครราชสีมา บึงกาฬ บุรีรัมย์ มหาสารคาม มุกดาหาร ยโสธร ร้อยเอ็ด เลย ศรีสะเกษ สกลนคร สุรินทร์ หนองคาย หนองบัวลำภู อำนาจเจริญ อุดรธานี อุบลราชธานี"],
    ["ภาคกลาง", "กรุงเทพมหานคร กำแพงเพชร ชัยนาท นครนายก นครปฐม นครสวรรค์ นนทบุรี ปทุมธานี พระนครศรีอยุธยา พิจิตร พิษณุโลก เพชรบูรณ์ ลพบุรี สมุทรปราการ สมุทรสงคราม สมุทรสาคร สิงห์บุรี สุโขทัย สุพรรณบุรี สระบุรี อ่างทอง อุทัยธานี"],
    ["ภาคตะวันออก", "จันทบุรี ฉะเชิงเทรา ชลบุรี ตราด ปราจีนบุรี ระยอง สระแก้ว"],
    ["ภาคตะวันตก", "กาญจนบุรี ตาก ประจวบคีรีขันธ์ เพชรบุรี ราชบุรี"],
    ["ภาคใต้", "กระบี่ ชุมพร ตรัง นครศรีธรรมราช นราธิวาส ปัตตานี พังงา พัทลุง ภูเก็ต ยะลา ระนอง สงขลา สตูล สุราษฎร์ธานี"]
  ].forEach(([reg, list]) => list.split(" ").forEach((p) => { REGION_OF[p] = reg; }));
  const NO_REGION = "ไม่ระบุภาค";
  const normProv = (s) => {
    s = String(s || "").trim().replace(/^จ\.\s*/, "").replace(/^จังหวัด\s*/, "");
    if (/^(กรุงเทพ|กทม)/.test(s)) return "กรุงเทพมหานคร";
    if (s === "อยุธยา") return "พระนครศรีอยุธยา";
    return s;
  };
  const normRegion = (s) => { s = String(s || "").trim(); if (!s) return ""; return s.startsWith("ภาค") ? s : "ภาค" + s; };
  const airProv = (r) => String(r.areaTH || "").split(",").pop().trim().replace(/^จ\.\s*/, "");
  // one common shape for every dataset: name / province / region / lat / lng
  function stationInfo(key, r) {
    if (key === "tmd") { const p = normProv(r.Province); return { name: r.StationNameThai, prov: p, reg: REGION_OF[p] || NO_REGION, lat: num(r.Latitude), lng: num(r.Longitude) }; }
    if (key === "air") { const p = normProv(airProv(r)); return { name: r.nameTH, prov: p, reg: REGION_OF[p] || NO_REGION, lat: num(r.lat), lng: num(r.long) }; }
    if (key === "pcd") { const p = normProv(r.province_name); return { name: r.station_name, prov: p, reg: REGION_OF[p] || normRegion(r.region_name) || NO_REGION, lat: num(r.lat), lng: num(r.lng) }; }
    return { name: r.stationName || r.stationCode, prov: "เขตบริการ กปน.", reg: "ภาคกลาง", lat: num(r.latitude), lng: num(r.longitude) };
  }

  /* ---------------- variables (overview, table builder, API) ---------------- */
  const VARS = {
    tmd: [
      { k: "MaxTemperature", l: "อุณหภูมิสูงสุด", u: "°C", d: 1, std: "MaxTemperature", worst: "hi" },
      { k: "MinTemperature", l: "อุณหภูมิต่ำสุด", u: "°C", d: 1, std: "MinTemperature", worst: "lo" },
      { k: "TempAvg", l: "อุณหภูมิเฉลี่ย", u: "°C", d: 1, worst: "hi", note: "คำนวณจาก (สูงสุด + ต่ำสุด) / 2",
        f: (r) => { const a = num(r.MaxTemperature), b = num(r.MinTemperature); return a == null || b == null ? null : (a + b) / 2; } },
      { k: "Temperature", l: "อุณหภูมิ 07:00 น.", u: "°C", d: 1, worst: "hi" },
      { k: "Rainfall", l: "ปริมาณฝน 24 ชม.", u: "มม.", d: 1, std: "Rainfall", worst: "hi", bar: true },
      { k: "RelativeHumidity", l: "ความชื้นสัมพัทธ์", u: "%", d: 0, worst: "hi" },
      { k: "WindSpeed", l: "ความเร็วลม", u: "กม./ชม.", d: 1, worst: "hi" },
      { k: "MeanSeaLevelPressure", l: "ความกดอากาศ", u: "hPa", d: 1, worst: "hi" }
    ],
    air: Object.entries(A_PARAMS).map(([k, v]) => ({ k, l: v[0], u: v[1], d: v[2], std: k, worst: "hi" })),
    pcd: Object.entries(R_PARAMS).map(([k, v]) => ({ k, field: `avg_${k}_value`, l: v[0], u: v[1], d: v[2], std: k, worst: k === "do" ? "lo" : "hi" })),
    mwa: Object.entries(T_PARAMS).map(([k, v]) => ({ k, l: v[0], u: v[1], d: v[2], std: k, worst: k === "free_chlorine_mgL" ? "lo" : "hi" }))
  };
  const val = (r, v) => v.f ? v.f(r) : num(r[v.field || v.k]);

  /* ---------------- normalise raw CSV rows ---------------- */
  // adds _date, _day, _name, _prov, _reg, _lat, _lng; drops rows whose date cannot be read
  function prepare(key, rows, dateField, forcedOrder) {
    const order = detectDateOrder(rows.map((r) => r[dateField]), forcedOrder);
    return rows.map((raw) => {
      const r = {};
      for (const k in raw) r[k.trim()] = typeof raw[k] === "string" ? raw[k].trim() : raw[k];
      const d = parseDate(r[dateField], order);
      r._date = d; r._day = d ? dayKey(d) : "";
      const si = stationInfo(key, r);
      // ignore missing / placeholder coordinates (e.g. 0,0) so maps stay on Thailand
      const geoOK = si.lat != null && si.lng != null && si.lat > 4 && si.lat < 22 && si.lng > 96 && si.lng < 107;
      r._name = si.name; r._prov = si.prov; r._reg = si.reg; r._lat = geoOK ? si.lat : null; r._lng = geoOK ? si.lng : null;
      return r;
    }).filter((r) => r._date);
  }

  /* =========================================================
   * Table query (สร้างตารางข้อมูล / API /data)
   * query = { ds, stations:[names], from, to (YYYY-MM-DD), grain, group, combine, vars:{varKey:[stats]} }
   * ========================================================= */
  const STATS = [["mean", "เฉลี่ย"], ["max", "สูงสุด"], ["min", "ต่ำสุด"], ["sum", "รวม"], ["n", "จำนวนวันที่มีข้อมูล"]];
  const COMBINE = [["mean", "ค่าเฉลี่ย"], ["median", "ค่ามัธยฐาน"], ["min", "ค่าต่ำสุด"], ["max", "ค่าสูงสุด"]];
  const GRAIN = { day: "วัน", week: "สัปดาห์", month: "เดือน", year: "ปี" };
  const GROUP = { station: "รายสถานี", province: "รวมรายจังหวัด", region: "รวมรายภาค", all: "รวมทั้งหมด" };
  const ALL_GROUP = "ทุกสถานีที่เลือก";
  const statName = (s) => (STATS.find((x) => x[0] === s) || [s, s])[1];
  const combName = (c) => (COMBINE.find((x) => x[0] === c) || [c, c])[1];

  const agg = {
    mean: (a) => a.reduce((s, x) => s + x, 0) / a.length,
    max: (a) => Math.max(...a), min: (a) => Math.min(...a),
    sum: (a) => a.reduce((s, x) => s + x, 0), n: (a) => a.length,
    median: (a) => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  };

  function stationList(rows) {
    const m = new Map();
    rows.forEach((r) => {
      if (!r._name) return;
      const s = m.get(r._name);
      if (!s) m.set(r._name, { name: r._name, prov: r._prov, reg: r._reg, lat: r._lat, lng: r._lng, first: r._day, last: r._day });
      else { if (s.lat == null && r._lat != null) { s.lat = r._lat; s.lng = r._lng; } if (r._day < s.first) s.first = r._day; if (r._day > s.last) s.last = r._day; }
    });
    const ri = (g) => { const i = REGIONS.indexOf(g); return i < 0 ? 99 : i; };
    return [...m.values()].sort((a, b) => ri(a.reg) - ri(b.reg) || a.prov.localeCompare(b.prov, "th") || a.name.localeCompare(b.name, "th"));
  }
  function dayRange(rows) {
    let a = "", b = "";
    rows.forEach((r) => { if (r._day && (!a || r._day < a)) a = r._day; if (r._day > b) b = r._day; });
    return [a, b];
  }
  function periodOf(day, grain) {
    if (grain === "day") return day;
    if (grain === "week") { const d = keyDate(day), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return dayKey(d); }   // Monday
    if (grain === "month") return day.slice(0, 7);
    return day.slice(0, 4);
  }
  // first and last calendar day of a period (ISO)
  function periodBounds(p, grain) {
    if (grain === "day") return [p, p];
    if (grain === "week") return [p, shiftDay(p, 6)];
    if (grain === "month") { const [y, m] = p.split("-").map(Number); return [`${p}-01`, dayKey(new Date(y, m, 0))]; }
    return [`${p}-01-01`, `${p}-12-31`];
  }
  function periodLabel(p, grain) {
    if (grain === "day") return outDate(keyDate(p));
    if (grain === "week") { const [a, b] = periodBounds(p, grain); return `${outDate(keyDate(a))}–${outDate(keyDate(b))}`; }
    if (grain === "month") return `${p.slice(5, 7)}/${p.slice(0, 4)}`;
    return p;
  }
  function expectedPeriods(from, to, grain) {
    if (!from || !to || from > to) return 0;
    const s = new Set(); let d = from, guard = 0;
    while (d <= to && guard++ < 40000) { s.add(periodOf(d, grain)); d = shiftDay(d, 1); }
    return s.size;
  }
  // [[var, stat], ...] in variable order; daily tables have one value per day → only "mean" (shown as "ค่า")
  function columns(vars, q) {
    const c = [];
    vars.forEach((v) => (q.vars[v.k] || []).forEach((s) => { if (q.grain !== "day" || s === "mean") c.push([v, s]); }));
    return c;
  }
  const colName = (v, s, grain) => `${grain === "day" ? "" : statName(s) + " "}${v.l}${v.u && s !== "n" ? ` (${v.u})` : ""}`;
  const colKey = (v, s, grain) => grain === "day" ? v.k : `${v.k}_${s}`;

  /* rows = prepared rows of one dataset; vars = VARS[ds] */
  function compute(rows, vars, q) {
    const cols = columns(vars, q), sel = new Set(q.stations), grain = q.grain;
    const info = new Map(stationList(rows).map((s) => [s.name, s]));
    const use = rows.filter((r) => sel.has(r._name) && r._day >= q.from && r._day <= q.to);
    // 1) one value per station per day (average if a station reports several times a day)
    const perDay = new Map();               // name|day → {v.k: [values]}
    use.forEach((r) => {
      const key = r._name + "|" + r._day;
      const o = perDay.get(key) || {};
      vars.forEach((v) => { const x = val(r, v); if (x != null) (o[v.k] = o[v.k] || []).push(x); });
      perDay.set(key, o);
    });
    // 2) station × period → list of daily values per variable
    const sp = new Map();                   // name|period → {v.k: [daily values]}
    perDay.forEach((o, key) => {
      const [name, day] = key.split("|"), k2 = name + "|" + periodOf(day, grain);
      const t = sp.get(k2) || {};
      Object.entries(o).forEach(([vk, a]) => (t[vk] = t[vk] || []).push(agg.mean(a)));
      sp.set(k2, t);
    });
    // 3) station-level statistics
    const stationRows = [];
    sp.forEach((t, k2) => {
      const [name, period] = k2.split("|"), s = info.get(name) || { prov: "", reg: "" };
      const values = cols.map(([v, st]) => t[v.k] && t[v.k].length ? agg[st](t[v.k]) : null);
      stationRows.push({ period, name, prov: s.prov, reg: s.reg, lat: s.lat, lng: s.lng, n: 1, values });
    });
    let out;
    if (q.group === "station") {
      out = stationRows.sort((a, b) => a.period.localeCompare(b.period) || a.prov.localeCompare(b.prov, "th") || a.name.localeCompare(b.name, "th"));
    } else {
      // 4) combine stations inside each group with the chosen method
      const gk = (r) => q.group === "province" ? r.prov : q.group === "region" ? r.reg : ALL_GROUP;
      const g = new Map();
      stationRows.forEach((r) => { const k = gk(r) + "|" + r.period; (g.get(k) || g.set(k, []).get(k)).push(r); });
      out = [...g.entries()].map(([k, list]) => {
        const [name, period] = k.split("|");
        const values = cols.map((_, i) => { const a = list.map((r) => r.values[i]).filter((x) => x != null); return a.length ? agg[q.combine](a) : null; });
        return { period, name, n: list.length, reg: q.group === "province" ? list[0].reg : "", values };
      }).sort((a, b) => a.period.localeCompare(b.period) || a.name.localeCompare(b.name, "th"));
    }
    const decs = cols.map(([v, s]) => s === "n" ? 0 : v.d);
    out.forEach((r) => { r.values = r.values.map((x, i) => x == null ? null : +x.toFixed(decs[i])); });
    return { q, cols, decs, rows: out };
  }

  // Thai display table — what the website preview & CSV download use
  function displayTable(res) {
    const { q, cols } = res, st = q.group === "station";
    const head = [q.grain === "day" ? "วันที่" : "ช่วงเวลา"].concat(
      st ? ["สถานี", "จังหวัด"] : [q.group === "province" ? "จังหวัด" : q.group === "region" ? "ภาค" : "กลุ่ม", "จำนวนสถานี"],
      cols.map(([v, s]) => colName(v, s, q.grain)));
    const rows = res.rows.map((r) => [periodLabel(r.period, q.grain), r.name, st ? r.prov : r.n, ...r.values]);
    return { head, rows, cols, fixed: head.length - cols.length, decs: res.decs };
  }

  // machine-readable records — what the API returns
  function apiTable(res) {
    const { q, cols } = res, st = q.group === "station";
    const fields = [
      { key: "period", label: q.grain === "day" ? "วันที่" : "ช่วงเวลา", type: "string" },
      { key: "period_start", label: "วันเริ่มต้นของช่วง", type: "date" },
      { key: "period_end", label: "วันสิ้นสุดของช่วง", type: "date" }
    ].concat(st ? [
      { key: "station", label: "สถานี", type: "string" }, { key: "province", label: "จังหวัด", type: "string" },
      { key: "region", label: "ภาค", type: "string" }, { key: "lat", label: "ละติจูด", type: "number" }, { key: "lng", label: "ลองจิจูด", type: "number" }
    ] : [
      { key: q.group === "all" ? "group" : q.group, label: q.group === "province" ? "จังหวัด" : q.group === "region" ? "ภาค" : "กลุ่ม", type: "string" }
    ].concat(q.group === "province" ? [{ key: "region", label: "ภาค", type: "string" }] : [], [{ key: "n_stations", label: "จำนวนสถานี", type: "integer" }]),
    cols.map(([v, s]) => ({ key: colKey(v, s, q.grain), label: colName(v, s, q.grain), type: "number", variable: v.k, stat: q.grain === "day" ? "value" : s, unit: s === "n" ? "วัน" : v.u, decimals: s === "n" ? 0 : v.d })));
    const gKey = q.group === "all" ? "group" : q.group;
    const records = res.rows.map((r) => {
      const [a, b] = periodBounds(r.period, q.grain);
      const o = { period: r.period, period_start: a, period_end: b };
      if (st) Object.assign(o, { station: r.name, province: r.prov, region: r.reg, lat: r.lat, lng: r.lng });
      else { o[gKey] = r.name; if (q.group === "province") o.region = r.reg; o.n_stations = r.n; }
      cols.forEach(([v, s], i) => { o[colKey(v, s, q.grain)] = r.values[i]; });
      return o;
    });
    return { fields, records };
  }

  // one-line Thai summary of a request (used for logs & citation)
  function describe(q, allStations, cols) {
    const regsAll = uniq(allStations.map((s) => s.reg));
    const chosen = allStations.filter((s) => q.stations.includes(s.name));
    const regs = uniq(chosen.map((s) => s.reg));
    const where = regs.length === regsAll.length ? "ทุกภาค" : regs.join(", ");
    return `${where} ${q.stations.length} สถานี · ${outDate(keyDate(q.from))}–${outDate(keyDate(q.to))} · ราย${GRAIN[q.grain]} · ${GROUP[q.group]}` +
      (q.group !== "station" ? ` (รวมด้วย${combName(q.combine)})` : "") + ` · ${cols.map(([v, s]) => colName(v, s, q.grain)).join(", ")}`;
  }

  return {
    num, pad, dayKey, keyDate, outDate, shiftDay, uniq, detectDateOrder, parseDate,
    A_PARAMS, R_PARAMS, T_PARAMS, REGIONS, REGION_OF, NO_REGION, normProv, normRegion, airProv, stationInfo,
    VARS, val, prepare,
    STATS, COMBINE, GRAIN, GROUP, ALL_GROUP, statName, combName, agg,
    stationList, dayRange, periodOf, periodBounds, periodLabel, expectedPeriods, columns, colName, colKey,
    compute, displayTable, apiTable, describe
  };
});

/* =========================================================
 * EnviData — application logic
 * ========================================================= */
(function () {
  "use strict";

  /* ---------------- utils ---------------- */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => { if (v === "" || v == null) return null; const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayLabel = (k) => { const [, m, d] = k.split("-"); return `${+d} ${TH_M[+m - 1]}`; };
  const thDate = (d) => d ? d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" }) : "–";
  /* Dates: Google Sheets "Publish to web" writes dates in the sheet's locale
   * (US locale → M/D/YYYY H:mm:ss). Detect day/month order per dataset. */
  const SLASH_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/;
  const ISO_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/;
  function detectDateOrder(values) {
    const forced = window.CONFIG && CONFIG.dateOrder;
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
  const keyDate = (k) => { const [y, m, d] = k.split("-"); return new Date(+y, +m - 1, +d); };
  const outDate = (d, withTime) => d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}${withTime ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}` : ""}` : "";
  const fmt = (v, d = 1) => v == null ? "–" : v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const hero = (v, d = 1, unit = "") => {
    if (v == null) return `–`;
    const [i, f] = fmt(v, d).split(".");
    return `${i}${f ? `<span class="dec">.${f}</span>` : ""}${unit ? `<span class="unit">${unit}</span>` : ""}`;
  };
  const mean = (a) => { const b = a.filter((x) => x != null); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null; };
  const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const uniq = (a) => [...new Set(a)].filter(Boolean);

  /* ---------------- state ---------------- */
  const D = window.DATASETS;
  const state = { data: {}, live: {}, tab: "overview", charts: {}, maps: {} };
  const SRC_COLOR = { tmd: "--s1", air: "--s5", pcd: "--s3", mwa: "--s2" };

  /* ---------- Air (AQI) ---------- */
  const AQI_LEVELS = [
    { max: 25, label: "ดีมาก", color: "--aqi1" },
    { max: 50, label: "ดี", color: "--aqi2" },
    { max: 100, label: "ปานกลาง", color: "--aqi3" },
    { max: 200, label: "เริ่มมีผลกระทบต่อสุขภาพ", color: "--aqi4" },
    { max: Infinity, label: "มีผลกระทบต่อสุขภาพ", color: "--aqi5" }
  ];
  const AQI_NODATA = { label: "ไม่มีข้อมูล", color: "--nodata" };
  const aqiLevel = (v) => v == null ? AQI_NODATA : AQI_LEVELS.find((l) => v <= l.max);
  const aqiBadge = (v, compact) => { const l = aqiLevel(v); return `<span class="badge" style="--c:var(${l.color})" title="${l.label}">${v == null ? "" : `<b>${v}</b>&nbsp;`}${compact && v != null ? "" : l.label}</span>`; };
  const airProv = (r) => String(r.areaTH || "").split(",").pop().trim().replace(/^จ\.\s*/, "");
  const A_PARAMS = {
    AQI: ["ดัชนีคุณภาพอากาศ (AQI)", "", 0], PM25: ["PM2.5", "µg/m³", 1], PM10: ["PM10", "µg/m³", 0],
    O3: ["โอโซน (O₃)", "ppb", 0], CO: ["คาร์บอนมอนอกไซด์ (CO)", "ppm", 2], NO2: ["ไนโตรเจนไดออกไซด์ (NO₂)", "ppb", 0], SO2: ["ซัลเฟอร์ไดออกไซด์ (SO₂)", "ppb", 0]
  };

  /* ---------- Standards ---------- */
  const STD = window.STANDARDS || {}, REFS = window.REFS || {};
  const getStd = (ds, f) => (STD[ds] || {})[f] || null;
  const sevColor = (s) => s === "critical" ? css("--critical") : s === "warning" ? "#d9822b" : css("--muted");
  const refLink = (k) => REFS[k] ? `<a href="${esc(REFS[k].url)}" target="_blank" rel="noopener" title="${esc(REFS[k].title)}">${esc(REFS[k].short)}</a>` : "";
  function stdNote(id, std) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle("none", !std || !std.lines.length);
    if (!std) { el.innerHTML = "ไม่มีเกณฑ์มาตรฐานที่ใช้เทียบสำหรับพารามิเตอร์นี้"; return; }
    const src = `<div class="ref">ที่มา: ${refLink(std.ref)}${std.ref2 ? " · " + refLink(std.ref2) : ""}${std.verify ? '<span class="verify">ควรตรวจสอบกับเอกสารฉบับจริง</span>' : ""} · <a href="#dictionary/standards">ดูเกณฑ์ทั้งหมด</a></div>`;
    if (!std.lines.length) { el.innerHTML = `<div>${esc(std.note)}</div>${src}`; return; }
    el.innerHTML = `<div class="std-lines"><b>เกณฑ์อ้างอิง${std.period ? ` (${esc(std.period)})` : ""}:</b>${std.lines.map((l) => `<span><i style="--c:${sevColor(l.sev)}"></i>${esc(l.label)}</span>`).join("")}</div>
      ${std.note ? `<div>${esc(std.note)}</div>` : ""}${src}`;
  }

  const STATUS = [
    { key: "ดี", label: "ดี", color: "--good" },
    { key: "พอใช้", label: "พอใช้", color: "--warning" },
    { key: "เสื่อมโทรม", label: "เสื่อมโทรม", color: "--serious" },
    { key: "เสื่อมโทรมมาก", label: "เสื่อมโทรมมาก", color: "--critical" },
    { key: "No Data", label: "ไม่มีข้อมูล", color: "--nodata" }
  ];
  const statusOf = (k) => STATUS.find((s) => s.key === k) || STATUS[4];
  const badge = (k) => { const s = statusOf(k); return `<span class="badge" style="--c:var(${s.color})">${s.label}</span>`; };

  const W_METRICS = {
    Temperature: ["อุณหภูมิขณะตรวจวัด", "°C", 1],
    MaxTemperature: ["อุณหภูมิสูงสุด", "°C", 1],
    MinTemperature: ["อุณหภูมิต่ำสุด", "°C", 1],
    RelativeHumidity: ["ความชื้นสัมพัทธ์", "%", 0],
    Rainfall: ["ปริมาณฝน 24 ชม.", "มม.", 1],
    MeanSeaLevelPressure: ["ความกดอากาศ", "hPa", 1],
    WindSpeed: ["ความเร็วลม", "กม./ชม.", 1]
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

  /* ---------------- data loading ---------------- */
  const parseOnce = (url) => new Promise((res, rej) => {
    Papa.parse(url, { download: true, header: true, skipEmptyLines: true, complete: (r) => res(r.data), error: (e) => rej(e) });
  });
  async function loadCSV(url, tries = 3) {
    for (let i = 0; i < tries; i++) {
      try {
        const rows = await parseOnce(url);
        if (!rows.length) throw new Error("ไฟล์ว่าง");
        return rows;
      } catch (e) {
        if (i === tries - 1) throw e;
        await new Promise((r) => setTimeout(r, 1000 * (i + 1)));   // retry: 1s, 2s
      }
    }
  }
  const DASH_DAYS = (window.CONFIG && CONFIG.dashboardDays) || 90;

  async function loadAll() {
    state.full = {};
    await Promise.all(Object.keys(D).map(async (key) => {
      const url = (window.CONFIG && CONFIG.sources[key]) || "";
      let rows = null;
      if (url) {
        try { rows = await loadCSV(url); state.live[key] = true; }
        catch (e) { console.warn("โหลด", key, "ไม่สำเร็จหลังลอง 3 ครั้ง ใช้ข้อมูลตัวอย่างแทน", e); }
      }
      if (!rows) { rows = window.SAMPLE_DATA[key]; state.live[key] = false; }
      const df = D[key].dateField;
      const order = detectDateOrder(rows.map((r) => r[df]));
      const all = rows.map((raw) => {
        const r = {};
        for (const k in raw) r[k.trim()] = typeof raw[k] === "string" ? raw[k].trim() : raw[k];
        const d = parseDate(r[df], order);
        r._date = d; r._day = d ? dayKey(d) : "";
        return r;
      }).filter((r) => r._date);
      const bad = rows.length - all.length;
      if (bad) console.warn(`${key}: ข้ามแถวที่อ่านวันที่ไม่ได้ ${bad} แถว`);
      state.full[key] = all;
      // dashboard shows only the most recent DASH_DAYS days of each dataset
      const last = all.reduce((m, r) => r._date > m ? r._date : m, new Date(0));
      const from = new Date(last); from.setDate(from.getDate() - (DASH_DAYS - 1)); from.setHours(0, 0, 0, 0);
      state.data[key] = all.filter((r) => r._date >= from);
    }));
    $("#ov-days").textContent = `ย้อนหลัง ${DASH_DAYS} วัน`;
    const live = Object.values(state.live).filter(Boolean).length, total = Object.keys(D).length;
    const el = $("#data-mode");
    el.textContent = live === total ? "เชื่อมต่อ Google Sheet แล้ว" : live ? `ข้อมูลจริง ${live}/${total} ชุด · ที่เหลือเป็นตัวอย่าง` : "ข้อมูลตัวอย่าง (ยังไม่เชื่อมต่อ)";
    el.classList.toggle("live", live === total);
    const last = Object.values(state.data).flat().reduce((m, r) => r._date > m ? r._date : m, new Date(0));
    $("#updated").textContent = "ข้อมูลล่าสุด " + thDate(last);
  }

  const daysOf = (rows) => uniq(rows.map((r) => r._day)).sort();
  /* "Latest" = most recent day where `field` is reported by at least half as many
   * stations as the best-covered day (skips today's not-yet-summarised rows). */
  function latestDay(rows, field, share = 0.5) {
    if (!field) return daysOf(rows).pop();
    const cnt = new Map();
    rows.forEach((r) => { if (num(r[field]) != null) cnt.set(r._day, (cnt.get(r._day) || 0) + 1); });
    if (!cnt.size) return daysOf(rows).pop();
    const max = Math.max(...cnt.values());
    return [...cnt.entries()].filter(([, n]) => n >= max * share).map(([d]) => d).sort().pop();
  }
  const dailyMean = (rows, field) => {
    const m = new Map();
    rows.forEach((r) => { const v = num(r[field]); if (v == null) return; const a = m.get(r._day) || []; a.push(v); m.set(r._day, a); });
    return [...m.keys()].sort().map((k) => ({ day: k, v: mean(m.get(k)) }));
  };

  /* ---------------- charts ---------------- */
  const crosshair = {
    id: "crosshair",
    afterDatasetsDraw(c) {
      const a = c.tooltip && c.tooltip.getActiveElements();
      if (!a || !a.length) return;
      const x = a[0].element.x, { top, bottom } = c.chartArea, ctx = c.ctx;
      ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = css("--accent"); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
    }
  };

  const thresholdPlugin = {
    id: "thresholds",
    afterDatasetsDraw(c, _a, opts) {
      const lines = (opts && opts.lines) || [];
      if (!lines.length) return;
      const y = c.scales.y, { left, right, top, bottom } = c.chartArea, ctx = c.ctx;
      ctx.save();
      ctx.font = `500 11px ${css("--font")}`; ctx.textAlign = "right";
      let offTop = 0, offBot = 0;
      lines.forEach((l) => {
        const col = sevColor(l.sev), py = y.getPixelForValue(l.value);
        if (py < top - 1 || py > bottom + 1) {           // outside plotted range → edge indicator
          const above = py < top, txt = `${above ? "▲" : "▼"} ${l.label} (อยู่นอกช่วงกราฟ)`;
          const ty = above ? top + 12 + offTop : bottom - 6 - offBot;
          if (above) offTop += 14; else offBot += 14;
          ctx.textAlign = "left"; ctx.fillStyle = css("--ink-2"); ctx.fillText(txt, left + 6, ty); ctx.textAlign = "right";
          return;
        }
        ctx.setLineDash([6, 4]); ctx.strokeStyle = col; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke(); ctx.setLineDash([]);
        const w = ctx.measureText(l.label).width, ty = py - 5 < top + 10 ? py + 14 : py - 5;
        ctx.fillStyle = "rgba(255,255,255,.88)"; ctx.fillRect(right - w - 8, ty - 11, w + 6, 14);
        ctx.fillStyle = css("--ink-2"); ctx.fillText(l.label, right - 4, ty);
      });
      ctx.restore();
    }
  };

  function areaGradient(color) {
    return (ctx) => {
      const { chart } = ctx, ca = chart.chartArea;
      if (!ca) return "transparent";
      const g = chart.ctx.createLinearGradient(0, ca.top, 0, ca.bottom);
      g.addColorStop(0, hexA(color, 0.22)); g.addColorStop(1, hexA(color, 0));
      return g;
    };
  }

  function lineChart(id, days, series, { unit = "", dec = 1, bar = false, spark = false, std = null } = {}) {
    if (state.charts[id]) state.charts[id].destroy();
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const single = series.length === 1;
    // extend the y-range to include thresholds that sit reasonably near the data
    const lines = (std && std.lines) || [];
    const vals = series.flatMap((s) => s.data).filter((v) => v != null);
    const dmin = vals.length ? Math.min(...vals) : 0, dmax = vals.length ? Math.max(...vals) : 1;
    const near = lines.map((l) => l.value).filter((v) => v <= Math.max(dmax * 2.5, dmax + 1e-9) && v >= dmin / 2.5);
    const yMin = near.length ? Math.min(dmin, ...near) : undefined, yMax = near.length ? Math.max(dmax, ...near) : undefined;
    const pad = yMax != null ? (yMax - yMin || 1) * 0.08 : 0;
    const ink2 = css("--ink-2"), muted = css("--muted"), grid = css("--grid");
    state.charts[id] = new Chart(canvas, {
      type: bar ? "bar" : "line",
      data: {
        labels: days.map(dayLabel),
        datasets: series.map((s) => ({
          label: s.label, data: s.data, borderColor: s.color,
          backgroundColor: bar ? s.color : (single ? areaGradient(s.color) : "transparent"),
          fill: !bar && single, borderWidth: 2, tension: 0.35, spanGaps: true,
          pointRadius: 0, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: "#fff", pointHoverBackgroundColor: s.color,
          borderRadius: bar ? 4 : 0, maxBarThickness: 14
        }))
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
        interaction: { mode: "index", intersect: false },
        layout: { padding: spark ? 2 : { top: 6, right: 6 } },
        plugins: {
          legend: { display: false },
          thresholds: { lines: spark ? [] : lines },
          tooltip: spark ? { enabled: false } : {
            backgroundColor: css("--dark"), titleColor: css("--accent-light"), bodyColor: "#fff", padding: 10, cornerRadius: 8,
            titleFont: { family: css("--font"), weight: "500" }, bodyFont: { family: css("--font"), size: 13 },
            boxPadding: 4, usePointStyle: true,
            callbacks: { label: (c) => ` ${c.dataset.label}: ${fmt(c.parsed.y, dec)} ${unit}` }
          }
        },
        scales: spark ? { x: { display: false }, y: { display: false } } : {
          x: { grid: { color: grid, drawTicks: false }, border: { display: false }, ticks: { color: muted, maxTicksLimit: 8, padding: 8, font: { family: css("--font"), size: 11 } } },
          y: {
            grid: { color: grid, drawTicks: false }, border: { display: false }, beginAtZero: bar,
            suggestedMin: yMin != null ? (bar ? 0 : yMin - pad) : undefined, suggestedMax: yMax != null ? yMax + pad : undefined,
            ticks: { color: muted, padding: 8, maxTicksLimit: 6, font: { family: css("--font"), size: 11 } }
          }
        }
      },
      plugins: spark ? [] : [crosshair, thresholdPlugin]
    });
  }

  const legendHTML = (items) => items.map((i) => `<span><i style="background:${i.color}"></i>${esc(i.label)}</span>`).join("");

  /* ---------------- maps ---------------- */
  function getMap(id) {
    if (state.maps[id]) { setTimeout(() => state.maps[id].map.invalidateSize(), 0); return state.maps[id]; }
    const map = L.map(id, { scrollWheelZoom: false, zoomControl: true }).fitBounds([[5.6, 97.3], [20.5, 105.7]]);
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors", maxZoom: 16
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    state.maps[id] = { map, layer };
    setTimeout(() => map.invalidateSize(), 0);
    return state.maps[id];
  }
  function plot(id, points, fit = true) {
    const { map, layer } = getMap(id);
    layer.clearLayers();
    const ll = [];
    points.forEach((p) => {
      if (p.lat == null || p.lng == null) return;
      const m = p.square
        ? L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "", html: `<div class="sq-marker" style="background:${p.color}"></div>`, iconSize: [13, 13], iconAnchor: [6.5, 6.5] }) })
        : L.circleMarker([p.lat, p.lng], { radius: p.r || 7, color: "#fff", weight: 2, fillColor: p.color, fillOpacity: 0.95 });
      m.bindPopup(p.popup).addTo(layer);
      ll.push([p.lat, p.lng]);
    });
    const doFit = () => { map.invalidateSize(); map.fitBounds(ll, { padding: [30, 30], maxZoom: 11 }); };
    if (fit && ll.length) { setTimeout(doFit, 0); setTimeout(doFit, 250); }
  }
  const popTable = (title, sub, rows) =>
    `<b>${esc(title)}</b><div class="muted">${esc(sub)}</div><table class="pop-table">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("")}</table>`;

  const RAMP = ["#86b6ef", "#6da7ec", "#5598e7", "#3987e5", "#2a78d6", "#256abf", "#1c5cab", "#184f95", "#104281", "#0d366b"];
  const rampColor = (v, lo, hi) => v == null ? css("--nodata") : RAMP[Math.max(0, Math.min(RAMP.length - 1, Math.round(((v - lo) / ((hi - lo) || 1)) * (RAMP.length - 1))))];

  /* ---------------- tables ---------------- */
  function table(el, cols, rows) {
    el.innerHTML = `<thead><tr>${cols.map((c) => `<th class="${c.num ? "num" : ""}">${esc(c.h)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${cols.map((c) => { const v = c.f(r); return `<td class="${c.num ? "num" : ""}">${v == null || v === "–" ? '<span class="na">–</span>' : v}</td>`; }).join("")}</tr>`).join("")}</tbody>`;
  }
  const nv = (r, f, d) => { const v = num(r[f]); return v == null ? null : fmt(v, d); };

  /* =========================================================
   * OVERVIEW
   * ========================================================= */
  function renderOverview() {
    const tmd = state.data.tmd, pcd = state.data.pcd, mwa = state.data.mwa;
    const tDay = latestDay(tmd, "Temperature"), pDay = latestDay(pcd, "avg_do_value"), mDay = latestDay(mwa, "free_chlorine_mgL");
    const tLast = tmd.filter((r) => r._day === tDay), pLast = pcd.filter((r) => r._day === pDay), mLast = mwa.filter((r) => r._day === mDay);
    const avgT = mean(tLast.map((r) => num(r.Temperature)));
    const good = pLast.filter((r) => r.avg_do_level === "ดี" || r.avg_do_level === "พอใช้").length;
    const doN = pLast.filter((r) => r.avg_do_level && r.avg_do_level !== "No Data").length;
    const cl = mean(mLast.map((r) => num(r.free_chlorine_mgL)));
    const air = state.data.air, aDay = latestDay(air, "PM25"), aLast = air.filter((r) => r._day === aDay);
    const pm = mean(aLast.map((r) => num(r.PM25)));
    const pmOver = aLast.filter((r) => num(r.PM25) > 37.5).length;

    $("#ov-kpis").innerHTML = [
      { c: css("--s1"), l: "อุณหภูมิเฉลี่ย 07:00 น.", v: hero(avgT, 1, "°C"), n: `${tLast.length} สถานี · ${thDate(tLast[0]?._date)}` },
      { c: css("--s5"), l: "PM2.5 เฉลี่ย", v: hero(pm, 1, "µg/m³"), n: `${aLast.length} สถานี · เกินมาตรฐาน 37.5 จำนวน ${pmOver} สถานี` },
      { c: css("--s3"), l: "แหล่งน้ำ DO ผ่านเกณฑ์", v: `${good}<span class="dec"> / ${doN}</span><span class="unit">สถานี</span>`, n: "ระดับ ดี หรือ พอใช้ · กรมควบคุมมลพิษ" },
      { c: css("--s2"), l: "คลอรีนอิสระ น้ำประปา", v: hero(cl, 2, "mg/L"), n: `เฉลี่ย ${mLast.length} สถานี · การประปานครหลวง` }
    ].map((k) => `<div class="kpi"><div class="label">${k.l}<span class="dot" style="background:${k.c}"></span></div><div class="value">${k.v}</div><div class="note">${esc(k.n)}</div></div>`).join("");

    const mx = dailyMean(tmd, "MaxTemperature"), mn = dailyMean(tmd, "MinTemperature");
    const days = uniq([...mx.map((d) => d.day), ...mn.map((d) => d.day)]).sort();
    const pick = (arr) => { const m = new Map(arr.map((d) => [d.day, d.v])); return days.map((k) => m.get(k) ?? null); };
    const S = [{ label: "อุณหภูมิสูงสุดเฉลี่ย", color: css("--s2"), data: pick(mx) }, { label: "อุณหภูมิต่ำสุดเฉลี่ย", color: css("--s1"), data: pick(mn) }];
    $("#ov-legend").innerHTML = legendHTML(S);
    const sMax = getStd("tmd", "MaxTemperature"), sMin = getStd("tmd", "MinTemperature");
    const ovStd = sMax && sMin ? { ref: "tmd_terms", period: "", verify: true, lines: [sMax.lines[0], sMin.lines[1]],
      note: "เส้นบนใช้เทียบกับอุณหภูมิสูงสุดเฉลี่ย เส้นล่างใช้เทียบกับอุณหภูมิต่ำสุดเฉลี่ย (เป็นเกณฑ์จำแนก ไม่ใช่ค่ามาตรฐานตามกฎหมาย)" } : null;
    lineChart("ov-chart", days, S, { unit: "°C", dec: 1, std: ovStd });
    stdNote("ov-std", ovStd);

    // source cards
    const icons = {
      tmd: '<path d="M6.5 19a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.6 1.5A3.75 3.75 0 0 1 17.25 19z"/>',
      pcd: '<path d="M2 15c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5V17c-2 0-2 1.5-4 1.5S16 17 14 17s-2 1.5-4 1.5S8 17 6 17s-2 1.5-4 1.5zm0-5c2 0 2-1.5 4-1.5S8 10 10 10s2-1.5 4-1.5S16 10 18 10s2-1.5 4-1.5V12c-2 0-2 1.5-4 1.5S16 12 14 12s-2 1.5-4 1.5S8 12 6 12s-2 1.5-4 1.5z"/>',
      mwa: '<path d="M12 2c3.5 4.2 6 7.6 6 11a6 6 0 1 1-12 0c0-3.4 2.5-6.8 6-11z"/>',
      air: '<path d="M3 7h10.5a2.5 2.5 0 1 0-2.4-3.2l1.9.6A.5.5 0 1 1 13.5 5H3zm0 4h15.5a2.5 2.5 0 1 1-2.4 3.2l1.9-.6a.5.5 0 1 0 .5-.6H3zm0 4h8a2.5 2.5 0 1 1-2.4 3.2l1.9-.6a.5.5 0 1 0 .5-.6H3z"/>'
    };
    const sparkField = { tmd: ["Temperature", "อุณหภูมิเฉลี่ย"], air: ["PM25", "PM2.5 เฉลี่ย"], pcd: ["avg_do_value", "DO เฉลี่ย"], mwa: ["free_chlorine_mgL", "คลอรีนอิสระเฉลี่ย"] };
    const tabOf = { tmd: "weather", air: "air", pcd: "river", mwa: "tap" };
    $("#ov-sources").innerHTML = Object.values(D).map((ds) => {
      const rows = state.data[ds.key];
      const st = uniq(rows.map((r) => r[ds.stationField])).length;
      return `<div class="card src-card">
        <div class="src-top"><div class="src-icon"><svg viewBox="0 0 24 24">${icons[ds.key]}</svg></div>
          <div><div class="card-title">${esc(ds.title)}</div><div class="card-sub">${esc(ds.agency)}</div></div></div>
        <div class="card-sub">${esc(sparkField[ds.key][1])} รายวัน</div>
        <div class="spark"><canvas id="spark-${ds.key}"></canvas></div>
        <div class="src-meta"><div>สถานี<b>${st}</b></div><div>ล่าสุด<b>${dayLabel(latestDay(rows))}</b></div><div>จำนวนแถว<b>${state.full[ds.key].length.toLocaleString()}</b></div></div>
        <div class="src-actions"><a class="btn btn-ghost" href="#dashboard/${tabOf[ds.key]}">ดูแดชบอร์ด</a><a class="btn btn-ghost" href="#dictionary/${ds.key}">คำอธิบายข้อมูล</a></div>
      </div>`;
    }).join("");
    Object.values(D).forEach((ds) => {
      const s = dailyMean(state.data[ds.key], sparkField[ds.key][0]);
      lineChart("spark-" + ds.key, s.map((d) => d.day), [{ label: sparkField[ds.key][1], color: css(SRC_COLOR[ds.key]), data: s.map((d) => d.v) }], { spark: true });
    });

    // combined map
    const pts = [];
    tLast.forEach((r) => pts.push({ lat: num(r.Latitude), lng: num(r.Longitude), color: css("--s1"), r: 6,
      popup: popTable(r.StationNameThai, "สถานีตรวจอากาศ · " + r.Province, [["อุณหภูมิ", fmt(num(r.Temperature), 1) + " °C"], ["ความชื้น", fmt(num(r.RelativeHumidity), 0) + " %"], ["ฝน", fmt(num(r.Rainfall), 1) + " มม."]]) }));
    pLast.forEach((r) => pts.push({ lat: num(r.lat), lng: num(r.lng), color: css("--s3"), r: 6,
      popup: popTable(r.station_name, "คุณภาพน้ำ · " + r.water_source_name, [["DO", fmt(num(r.avg_do_value), 2) + " mg/L"], ["ระดับ", badge(r.avg_do_level)]]) }));
    mLast.forEach((r) => pts.push({ lat: num(r.latitude), lng: num(r.longitude), color: css("--s2"), r: 6,
      popup: popTable(r.stationName, "น้ำประปา · " + r.stationCode, [["คลอรีนอิสระ", fmt(num(r.free_chlorine_mgL), 2) + " mg/L"], ["ความขุ่น", fmt(num(r.turbidity_NTU), 3) + " NTU"]]) }));
    aLast.forEach((r) => pts.push({ lat: num(r.lat), lng: num(r.long), color: css("--s5"), square: true,
      popup: popTable(r.nameTH, "คุณภาพอากาศ · " + airProv(r), [["AQI", aqiBadge(num(r.AQI))], ["PM2.5", fmt(num(r.PM25), 1) + " µg/m³"]]) }));
    $("#ov-map-legend").innerHTML = [["สถานีตรวจอากาศ (TMD)", "--s1"], ["คุณภาพอากาศ (Air4Thai) ■", "--s5", 1], ["คุณภาพน้ำแหล่งน้ำ (PCD)", "--s3"], ["น้ำประปา (MWA)", "--s2"]]
      .map(([l, c, sq]) => `<span><i class="dot" style="background:var(${c})${sq ? ";border-radius:2px" : ""}"></i>${l.replace(" ■", "")}</span>`).join("");
    plot("ov-map", pts);
  }

  /* =========================================================
   * WEATHER
   * ========================================================= */
  function initWeather() {
    const provs = uniq(state.data.tmd.map((r) => r.Province)).sort((a, b) => a.localeCompare(b, "th"));
    $("#w-province").innerHTML = `<option value="">ทุกจังหวัด</option>` + provs.map((p) => `<option>${esc(p)}</option>`).join("");
    $("#w-metric").innerHTML = Object.entries(W_METRICS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("");
    $("#w-province").onchange = $("#w-metric").onchange = renderWeather;
  }
  function renderWeather() {
    const prov = $("#w-province").value, metric = $("#w-metric").value;
    const [mLabel, unit, dec] = W_METRICS[metric];
    const rows = state.data.tmd.filter((r) => !prov || r.Province === prov);
    const day = latestDay(rows, "Temperature"), last = rows.filter((r) => r._day === day);
    const maxBy = (f, dir = 1) => last.reduce((b, r) => { const v = num(r[f]); return v != null && (b == null || dir * v > dir * num(b[f])) ? r : b; }, null);
    const hot = maxBy("MaxTemperature"), cold = maxBy("MinTemperature", -1), wet = maxBy("Rainfall");
    const tile = (label, v, d, u, note) => `<div class="tile"><div class="label">${label}</div><div class="value">${hero(v, d, u)}</div><div class="note">${esc(note)}</div></div>`;
    $("#w-kpis").innerHTML =
      tile("สถานีที่รายงาน", last.length, 0, "สถานี", thDate(last[0]?._date)) +
      tile("อุณหภูมิสูงสุด", hot && num(hot.MaxTemperature), 1, "°C", hot ? hot.StationNameThai : "–") +
      tile("อุณหภูมิต่ำสุด", cold && num(cold.MinTemperature), 1, "°C", cold ? cold.StationNameThai : "–") +
      tile("ฝนสูงสุด 24 ชม.", wet && num(wet.Rainfall), 1, "มม.", wet && num(wet.Rainfall) > 0 ? wet.StationNameThai : "ไม่มีฝน") +
      tile("ความชื้นเฉลี่ย", mean(last.map((r) => num(r.RelativeHumidity))), 0, "%", "ทุกสถานีที่เลือก");

    const s = dailyMean(rows, metric);
    $("#w-chart-title").textContent = `${mLabel} (${unit})`;
    $("#w-legend").innerHTML = "";
    let wStd = getStd("tmd", metric);
    if (metric === "Temperature" && getStd("tmd", "MinTemperature")) wStd = { ...getStd("tmd", "MinTemperature"), period: "อุณหภูมิช่วงเช้า ใกล้เคียงอุณหภูมิต่ำสุด" };
    lineChart("w-chart", s.map((d) => d.day), [{ label: mLabel, color: css("--s1"), data: s.map((d) => d.v) }], { unit, dec, bar: metric === "Rainfall", std: wStd });
    stdNote("w-std", wStd);

    const vals = last.map((r) => num(r[metric])).filter((v) => v != null);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    $("#w-map-sub").textContent = `${mLabel} · ${thDate(last[0]?._date)}`;
    $("#w-ramp").innerHTML = vals.length ? `<span>${fmt(lo, dec)}</span><div class="bar" style="background:linear-gradient(90deg,${RAMP.join(",")})"></div><span>${fmt(hi, dec)} ${unit}</span>` : "";
    plot("w-map", last.map((r) => ({
      lat: num(r.Latitude), lng: num(r.Longitude), color: rampColor(num(r[metric]), lo, hi), r: 8,
      popup: popTable(r.StationNameThai, r.Province, [[mLabel, `${fmt(num(r[metric]), dec)} ${unit}`], ["สูงสุด/ต่ำสุด", `${fmt(num(r.MaxTemperature), 1)} / ${fmt(num(r.MinTemperature), 1)} °C`]])
    })));

    const lt = last[0]?._date;
    $("#w-table-sub").textContent = thDate(lt) + (lt ? ` เวลา ${pad(lt.getHours())}:${pad(lt.getMinutes())} น.` : "");
    table($("#w-table"), [
      { h: "สถานี", f: (r) => `<b>${esc(r.StationNameThai)}</b>` },
      { h: "จังหวัด", f: (r) => esc(r.Province) },
      { h: "อุณหภูมิ °C", num: 1, f: (r) => nv(r, "Temperature", 1) },
      { h: "สูงสุด °C", num: 1, f: (r) => nv(r, "MaxTemperature", 1) },
      { h: "ต่ำสุด °C", num: 1, f: (r) => nv(r, "MinTemperature", 1) },
      { h: "ความชื้น %", num: 1, f: (r) => nv(r, "RelativeHumidity", 0) },
      { h: "ลม กม./ชม.", num: 1, f: (r) => nv(r, "WindSpeed", 1) },
      { h: "ฝน มม.", num: 1, f: (r) => nv(r, "Rainfall", 1) },
      { h: "ความกด hPa", num: 1, f: (r) => nv(r, "MeanSeaLevelPressure", 1) }
    ], last.sort((a, b) => (num(b.Temperature) ?? -99) - (num(a.Temperature) ?? -99)));
  }

  /* =========================================================
   * AIR QUALITY (Air4Thai)
   * ========================================================= */
  function initAir() {
    const provs = uniq(state.data.air.map(airProv)).sort((a, b) => a.localeCompare(b, "th"));
    $("#a-province").innerHTML = `<option value="">ทุกจังหวัด</option>` + provs.map((p) => `<option>${esc(p)}</option>`).join("");
    $("#a-param").innerHTML = Object.entries(A_PARAMS).map(([k, v]) => `<option value="${k}" ${k === "PM25" ? "selected" : ""}>${v[0]}</option>`).join("");
    $("#a-province").onchange = $("#a-param").onchange = () => { fillAirStations(); renderAir(); };
    $("#a-station").onchange = renderAir;
    fillAirStations();
  }
  function fillAirStations() {
    const prov = $("#a-province").value, p = $("#a-param").value, cur = $("#a-station").value;
    const st = uniq(state.data.air.filter((r) => (!prov || airProv(r) === prov) && num(r[p]) != null).map((r) => r.nameTH));
    $("#a-station").innerHTML = `<option value="">ค่าเฉลี่ยทุกสถานี (${st.length})</option>` + st.map((s) => `<option ${s === cur ? "selected" : ""}>${esc(s)}</option>`).join("");
  }
  function renderAir() {
    const prov = $("#a-province").value, p = $("#a-param").value, stn = $("#a-station").value;
    const [pLabel, unit, dec] = A_PARAMS[p];
    const rows = state.data.air.filter((r) => !prov || airProv(r) === prov);
    const day = latestDay(rows, "AQI"), last = rows.filter((r) => r._day === day);

    // AQI status
    const lv = (r) => aqiLevel(num(r.AQI));
    const counts = [...AQI_LEVELS, AQI_NODATA].map((l) => ({ ...l, n: last.filter((r) => lv(r) === l).length }));
    const ok = counts.slice(0, 3).reduce((s, c) => s + c.n, 0), measured = last.length - counts[5].n;
    const worst = last.reduce((b, r) => (num(r.PM25) ?? -1) > (b ? num(b.PM25) ?? -1 : -1) ? r : b, null);
    $("#a-status-sub").textContent = `${last.length} สถานี · ${dayLabel(day)}`;
    $("#a-status").innerHTML = `
      <div><div class="status-big">${ok}<span class="dec"> / ${measured} สถานี</span></div>
      <div class="card-sub">ระดับดีมาก–ปานกลาง (AQI ≤ 100 · ไม่เกินค่ามาตรฐาน)</div></div>
      <div class="stack" role="img" aria-label="สัดส่วนระดับ AQI">${counts.filter((c) => c.n).map((c) => `<div style="flex:${c.n};background:var(${c.color})" title="${c.label}: ${c.n}"></div>`).join("")}</div>
      <div class="status-list">${counts.map((c) => `<div class="row"><span class="badge" style="--c:var(${c.color})">${c.label}</span><b>${c.n}</b></div>`).join("")}</div>
      ${worst ? `<div class="card-sub">PM2.5 สูงสุด <b style="color:var(--ink)">${fmt(num(worst.PM25), 1)} µg/m³</b> · ${esc(worst.nameTH)}</div>` : ""}`;

    // chart
    const chartRows = stn ? rows.filter((r) => r.nameTH === stn) : rows;
    const s = dailyMean(chartRows, p);
    const aStd = getStd("air", p);
    $("#a-chart-title").textContent = `${pLabel}${unit ? ` (${unit})` : ""}`;
    $("#a-chart-sub").textContent = stn ? stn : "ค่าเฉลี่ยรายวันของทุกสถานีที่มีข้อมูล";
    stdNote("a-std", aStd);
    if (s.length) lineChart("a-chart", s.map((d) => d.day), [{ label: pLabel, color: css("--s5"), data: s.map((d) => d.v) }], { unit, dec, std: aStd });
    else { state.charts["a-chart"]?.destroy(); $("#a-chart-sub").textContent = "ไม่มีสถานีที่วัดพารามิเตอร์นี้ในพื้นที่ที่เลือก"; }

    // map
    plot("a-map", last.map((r) => ({
      lat: num(r.lat), lng: num(r.long), color: css(lv(r).color), r: 8,
      popup: popTable(r.nameTH, r.areaTH, [["AQI", aqiBadge(num(r.AQI))]].concat(
        Object.entries(A_PARAMS).filter(([k]) => k !== "AQI" && num(r[k]) != null).map(([k, v]) => [v[0], `${fmt(num(r[k]), v[2])} ${v[1]}`])))
    })));

    $("#a-table-sub").textContent = "ข้อมูลวันที่ " + dayLabel(day);
    table($("#a-table"), [
      { h: "สถานี", f: (r) => `<b>${esc(r.nameTH)}</b><div class="card-sub">${esc(r.areaTH)}</div>` },
      { h: "AQI", f: (r) => aqiBadge(num(r.AQI), true) },
      { h: "PM2.5", num: 1, f: (r) => nv(r, "PM25", 1) },
      { h: "PM10", num: 1, f: (r) => nv(r, "PM10", 0) },
      { h: "O₃ ppb", num: 1, f: (r) => nv(r, "O3", 0) },
      { h: "CO ppm", num: 1, f: (r) => nv(r, "CO", 2) },
      { h: "NO₂ ppb", num: 1, f: (r) => nv(r, "NO2", 0) },
      { h: "SO₂ ppb", num: 1, f: (r) => nv(r, "SO2", 0) }
    ], last.sort((a, b) => (num(b.AQI) ?? -1) - (num(a.AQI) ?? -1)));
  }

  /* =========================================================
   * RIVER (PCD)
   * ========================================================= */
  function initRiver() {
    const regions = uniq(state.data.pcd.map((r) => r.region_name)).sort((a, b) => a.localeCompare(b, "th"));
    $("#r-region").innerHTML = `<option value="">ทุกภาค</option>` + regions.map((p) => `<option>${esc(p)}</option>`).join("");
    $("#r-param").innerHTML = Object.entries(R_PARAMS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("");
    $("#r-region").onchange = () => { fillRiverStations(); renderRiver(); };
    $("#r-param").onchange = () => { fillRiverStations(); renderRiver(); };
    $("#r-station").onchange = renderRiver;
    fillRiverStations();
  }
  function fillRiverStations() {
    const reg = $("#r-region").value, p = $("#r-param").value, cur = $("#r-station").value;
    const st = uniq(state.data.pcd.filter((r) => (!reg || r.region_name === reg) && num(r[`avg_${p}_value`]) != null).map((r) => r.station_name));
    $("#r-station").innerHTML = `<option value="">ค่าเฉลี่ยทุกสถานี (${st.length})</option>` + st.map((s) => `<option ${s === cur ? "selected" : ""}>${esc(s)}</option>`).join("");
  }
  function renderRiver() {
    const reg = $("#r-region").value, p = $("#r-param").value, stn = $("#r-station").value;
    const [pLabel, unit, dec] = R_PARAMS[p];
    const rows = state.data.pcd.filter((r) => !reg || r.region_name === reg);
    const day = latestDay(rows, `avg_${p}_value`), last = rows.filter((r) => r._day === day);

    // status
    const counts = STATUS.map((s) => ({ ...s, n: last.filter((r) => (r.avg_do_level || "No Data") === s.key).length }));
    const okN = counts[0].n + counts[1].n, measured = last.length - counts[4].n;
    $("#r-status-sub").textContent = `${last.length} สถานี · ${day ? thDate(keyDate(day)) : "–"}`;
    $("#r-status").innerHTML = `
      <div><div class="status-big">${okN}<span class="dec"> / ${measured} สถานี</span></div>
      <div class="card-sub">มีคุณภาพ ดี หรือ พอใช้ (จากสถานีที่วัด DO)</div></div>
      <div class="stack" role="img" aria-label="สัดส่วนสถานะ">${counts.filter((c) => c.n).map((c) => `<div style="flex:${c.n};background:var(${c.color})" title="${c.label}: ${c.n}"></div>`).join("")}</div>
      <div class="status-list">${counts.map((c) => `<div class="row">${badge(c.key)}<b>${c.n}</b></div>`).join("")}</div>`;

    // chart
    const chartRows = stn ? rows.filter((r) => r.station_name === stn) : rows;
    const s = dailyMean(chartRows, `avg_${p}_value`);
    $("#r-chart-title").textContent = `${pLabel}${unit ? ` (${unit})` : ""}`;
    $("#r-chart-sub").textContent = stn ? stn : "ค่าเฉลี่ยรายวันของทุกสถานีที่มีข้อมูล";
    const rStd = getStd("pcd", p);
    stdNote("r-std", rStd);
    if (s.length) lineChart("r-chart", s.map((d) => d.day), [{ label: pLabel, color: css("--s3"), data: s.map((d) => d.v) }], { unit, dec, std: rStd });
    else { state.charts["r-chart"]?.destroy(); const c = $("#r-chart"); c.getContext("2d").clearRect(0, 0, c.width, c.height); $("#r-chart-sub").textContent = "ไม่มีสถานีที่วัดพารามิเตอร์นี้ในพื้นที่ที่เลือก"; }

    // map
    plot("r-map", last.map((r) => ({
      lat: num(r.lat), lng: num(r.lng), color: css(statusOf(r.avg_do_level).color), r: 8,
      popup: popTable(r.station_name, `${r.water_source_name} · ${r.province_name}`,
        Object.entries(R_PARAMS).filter(([k]) => num(r[`avg_${k}_value`]) != null).map(([k, v]) => [v[0], `${fmt(num(r[`avg_${k}_value`]), v[2])} ${v[1]}`])
          .concat([["ระดับ DO", badge(r.avg_do_level)]]))
    })));

    $("#r-table-sub").textContent = "สรุปวันที่ " + dayLabel(day);
    table($("#r-table"), [
      { h: "สถานี", f: (r) => `<b>${esc(r.station_name)}</b><div class="card-sub">${esc(r.water_source_name)} · ${esc(r.province_name)}</div>` },
      { h: "DO mg/L", num: 1, f: (r) => nv(r, "avg_do_value", 2) },
      { h: "ระดับ DO", f: (r) => badge(r.avg_do_level) },
      { h: "pH", num: 1, f: (r) => nv(r, "avg_ph_value", 2) },
      { h: "EC µS/cm", num: 1, f: (r) => nv(r, "avg_ec_value", 0) },
      { h: "อุณหภูมิ °C", num: 1, f: (r) => nv(r, "avg_temp_value", 1) },
      { h: "ความขุ่น NTU", num: 1, f: (r) => nv(r, "avg_tur_value", 1) }
    ], last.sort((a, b) => STATUS.findIndex((s) => s.key === a.avg_do_level) - STATUS.findIndex((s) => s.key === b.avg_do_level)));
  }

  /* =========================================================
   * TAP WATER (MWA)
   * ========================================================= */
  // Up to 3 stations compared at once; each comparison slot keeps a fixed color.
  const TAP_COLORS = ["--s1", "--s2", "--s3"];
  let tapStations = [];
  const tapName = (c) => state.data.mwa.find((r) => r.stationCode === c)?.stationName || c;
  function initTap() {
    tapStations = uniq(state.data.mwa.map((r) => r.stationCode)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    $("#t-param").innerHTML = Object.entries(T_PARAMS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("");
    $("#t-param").onchange = renderTap;
    $("#t-stations").innerHTML = TAP_COLORS.map((c, i) => `<label class="field-inline"><span class="sw" style="width:10px;height:10px;border-radius:3px;background:var(${c})"></span>
      <select data-slot="${i}"><option value="">— ไม่เลือก —</option>${tapStations.map((s) => `<option value="${esc(s)}">${esc(s)} · ${esc(tapName(s))}</option>`).join("")}</select></label>`).join("");
    $$("#t-stations select").forEach((s, i) => { s.value = tapStations[i] || ""; s.onchange = renderTap; });
  }
  function renderTap() {
    const p = $("#t-param").value, [pLabel, unit, dec] = T_PARAMS[p];
    const rows = state.data.mwa;
    const days = daysOf(rows);
    const lastDay = latestDay(rows, p);
    const picked = $$("#t-stations select").map((s, i) => ({ code: s.value, color: TAP_COLORS[i] })).filter((x) => x.code);
    const tiles = picked.map(({ code, color }) => {
      const r = rows.find((x) => x.stationCode === code && x._day === lastDay);
      const avg = mean(rows.filter((x) => x.stationCode === code).map((x) => num(x[p])));
      return `<div class="tile"><div class="label"><span class="sw" style="width:9px;height:9px;border-radius:3px;background:var(${color})"></span>${esc(code)} · ${esc(tapName(code))}</div>
        <div class="value">${hero(r ? num(r[p]) : null, dec, unit)}</div><div class="note">เฉลี่ย ${days.length} วันล่าสุด ${fmt(avg, dec)} ${unit}</div></div>`;
    }).join("");
    const lastRows = rows.filter((r) => r._day === lastDay);
    $("#t-kpis").innerHTML = tiles + `<div class="tile"><div class="label">ค่าเฉลี่ยทุกสถานี</div><div class="value">${hero(mean(lastRows.map((r) => num(r[p]))), dec, unit)}</div><div class="note">${lastRows.length} สถานี · ${dayLabel(lastDay)}</div></div>`;

    const series = picked.map(({ code, color }) => {
      const m = new Map(rows.filter((r) => r.stationCode === code).map((r) => [r._day, num(r[p])]));
      return { label: code, color: css(color), data: days.map((d) => m.get(d) ?? null) };
    });
    $("#t-chart-title").textContent = `${pLabel}${unit ? ` (${unit})` : ""}`;
    $("#t-legend").innerHTML = legendHTML(series);
    const tStd = getStd("mwa", p);
    lineChart("t-chart", days, series, { unit, dec, std: tStd });
    stdNote("t-std", tStd);

    $("#t-table-sub").textContent = `ทุกสถานี · ข้อมูลวันที่ ${dayLabel(lastDay)}`;
    table($("#t-table"), [
      { h: "สถานี", f: (r) => `<b>${esc(r.stationCode)}</b> ${esc(r.stationName)}` },
      { h: "คลอรีนอิสระ mg/L", num: 1, f: (r) => nv(r, "free_chlorine_mgL", 2) },
      { h: "ความขุ่น NTU", num: 1, f: (r) => nv(r, "turbidity_NTU", 3) },
      { h: "pH", num: 1, f: (r) => nv(r, "pH", 2) },
      { h: "EC µS/cm", num: 1, f: (r) => nv(r, "conductivity_uScm", 1) },
      { h: "ความเค็ม g/L", num: 1, f: (r) => nv(r, "salinity_gL", 3) },
      { h: "คลอไรด์ mg/L", num: 1, f: (r) => nv(r, "chloride_mgL", 0) },
      { h: "ชม.ข้อมูล", num: 1, f: (r) => nv(r, "n_hours_est", 0) }
    ], lastRows.sort((a, b) => a.stationCode.localeCompare(b.stationCode, undefined, { numeric: true })));
  }

  /* =========================================================
   * DICTIONARY
   * ========================================================= */
  let dictKey = "tmd";
  const PARAM_LABEL = {
    tmd: Object.fromEntries(Object.entries(W_METRICS).map(([k, v]) => [k, v[0]])),
    air: Object.fromEntries(Object.entries(A_PARAMS).map(([k, v]) => [k, v[0] + (v[1] ? ` (${v[1]})` : "")])),
    pcd: Object.fromEntries(Object.entries(R_PARAMS).map(([k, v]) => [k, v[0] + (v[1] ? ` (${v[1]})` : "")])),
    mwa: Object.fromEntries(Object.entries(T_PARAMS).map(([k, v]) => [k, v[0] + (v[1] ? ` (${v[1]})` : "")]))
  };
  function renderStandards() {
    const rows = [];
    Object.entries(STD).forEach(([ds, params]) => Object.entries(params).forEach(([k, s]) => rows.push({ ds, k, s })));
    const used = uniq(rows.flatMap((r) => [r.s.ref, r.s.ref2]));
    $("#dict-body").innerHTML = `<div class="card dict">
      <div class="card-head"><div><h2>เกณฑ์มาตรฐานอ้างอิง <span class="muted" style="font-weight:400">· Reference standards</span></h2>
        <div class="card-sub">ค่าที่แสดงเป็นเส้นประบนกราฟ ใช้เพื่อการอ้างอิงและเปรียบเทียบเบื้องต้นเท่านั้น ไม่ใช่การประเมินตามกฎหมาย</div></div></div>
      <ul class="notes">
        <li>ค่าบนแดชบอร์ดเป็นค่าเฉลี่ยรายวัน — มาตรฐานบางรายการกำหนดช่วงเวลาเฉลี่ยต่างออกไป (เช่น 1 หรือ 8 ชั่วโมง) จึงเทียบได้เพียงคร่าว ๆ</li>
        <li>รายการที่มีป้าย <span class="verify">ควรตรวจสอบกับเอกสารฉบับจริง</span> ยังไม่ได้ยืนยันกับประกาศฉบับเต็ม ผู้ดูแลระบบควรตรวจสอบก่อนเผยแพร่ (แก้ไขได้ที่ assets/standards.js)</li>
      </ul>
      <div class="table-wrap" style="max-height:none"><table class="table">
        <thead><tr><th>ชุดข้อมูล</th><th>พารามิเตอร์</th><th>เกณฑ์</th><th>ช่วงเวลา / เงื่อนไข</th><th>หมายเหตุ</th><th>เอกสารอ้างอิง</th></tr></thead>
        <tbody>${rows.map(({ ds, k, s }) => `<tr>
          <td>${esc(D[ds] ? D[ds].title : ds)}</td>
          <td><b>${esc((PARAM_LABEL[ds] || {})[k] || k)}</b><div class="type"><span class="code">${esc(k)}</span></div></td>
          <td>${s.lines.length ? s.lines.map((l) => `<div><i style="display:inline-block;width:14px;border-top:2px dashed ${sevColor(l.sev)};vertical-align:middle;margin-right:6px"></i>${esc(l.label)}</div>`).join("") : '<span class="muted">–</span>'}</td>
          <td>${esc(s.period || "–")}</td>
          <td class="muted" style="max-width:280px">${esc(s.note || "")}</td>
          <td>${refLink(s.ref)}${s.ref2 ? "<br>" + refLink(s.ref2) : ""}${s.verify ? '<br><span class="verify">ควรตรวจสอบกับเอกสารฉบับจริง</span>' : ""}</td></tr>`).join("")}</tbody>
      </table></div>
      <div class="card-title mt">รายการเอกสารอ้างอิง</div>
      <ol class="small" style="color:var(--ink-2);padding-left:20px">${used.map((k) => `<li>${esc(REFS[k].title)} — <a href="${esc(REFS[k].url)}" target="_blank" rel="noopener">${esc(REFS[k].url)}</a></li>`).join("")}</ol>
    </div>`;
  }

  function renderDictionary() {
    const tabs = Object.values(D).map((ds) => ({ key: ds.key, top: ds.agency, title: ds.title }))
      .concat([{ key: "standards", top: "ทุกชุดข้อมูล", title: "เกณฑ์มาตรฐานอ้างอิง" }]);
    $("#dict-tabs").innerHTML = tabs.map((t) =>
      `<button class="dict-tab ${t.key === dictKey ? "active" : ""}" data-k="${t.key}"><small>${esc(t.top)}</small><b>${esc(t.title)}</b></button>`).join("");
    $$("#dict-tabs .dict-tab").forEach((b) => b.onclick = () => { location.hash = "dictionary/" + b.dataset.k; });
    if (dictKey === "standards") return renderStandards();
    const ds = D[dictKey], rows = state.full[dictKey], days = daysOf(rows);
    $("#dict-body").innerHTML = `<div class="card dict">
      <div class="card-head"><div><h2>${esc(ds.title)} <span class="muted" style="font-weight:400">· ${esc(ds.titleEn)}</span></h2>
        <div class="card-sub">${esc(ds.description)}</div></div>
        <button class="btn btn-dark" data-open-download="${ds.key}">ดาวน์โหลดชุดข้อมูลนี้</button></div>
      <div class="meta-grid">
        <div>หน่วยงานเจ้าของข้อมูล<b>${esc(ds.agency)}</b></div>
        <div>แหล่งที่มา<b><a href="${esc(ds.url)}" target="_blank" rel="noopener">${esc(ds.url)}</a></b></div>
        <div>ระบบต้นทาง<b>${esc(ds.api)}</b></div>
        <div>ความถี่ในการปรับปรุง<b>${esc(ds.frequency)}</b></div>
        <div>ขอบเขต<b>${esc(ds.coverage)}</b></div>
        <div>ชื่อชุดข้อมูล (Google Sheet)<b><span class="code">${esc(ds.file)}</span></b></div>
        <div>ช่วงข้อมูลปัจจุบัน<b>${days.length ? dayLabel(days[0]) + " – " + thDate(keyDate(days[days.length - 1])) : "–"}</b></div>
        <div>จำนวนแถว / สถานี<b>${rows.length.toLocaleString()} แถว · ${uniq(rows.map((r) => r[ds.stationField])).length} สถานี</b></div>
      </div>
      <ul class="notes">${ds.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
      <div class="table-wrap" style="max-height:none"><table class="table">
        <thead><tr><th>คอลัมน์</th><th>คำอธิบาย</th><th>หน่วย</th><th>ชนิดข้อมูล</th><th>ตัวอย่าง</th></tr></thead>
        <tbody>${ds.fields.map((f) => `<tr><td><span class="code">${esc(f[0])}</span></td><td>${esc(f[1])}</td><td>${esc(f[2])}</td><td class="type">${esc(f[3])}</td><td class="muted">${esc(f[4])}</td></tr>`).join("")}</tbody>
      </table></div></div>`;
  }

  /* =========================================================
   * DOWNLOAD
   * ========================================================= */
  const dl = { sel: new Set(["tmd"]) };
  const toISO = (d) => dayKey(d);
  function initDownload() {
    const all = Object.values(state.full).flat().map((r) => r._day).sort();
    $("#dl-from").value = all[0]; $("#dl-to").value = all[all.length - 1];
    $("#dl-from").onchange = $("#dl-to").onchange = renderDownload;
    $("#dl-request").onclick = () => openModal([...dl.sel]);
  }
  const rangeRows = (key, from, to) => state.full[key].filter((r) => (!from || r._day >= from) && (!to || r._day <= to));
  function renderDownload() {
    const from = $("#dl-from").value, to = $("#dl-to").value;
    $("#dl-pick").innerHTML = Object.values(D).map((ds) => {
      const n = rangeRows(ds.key, from, to).length, on = dl.sel.has(ds.key);
      return `<label class="ds-opt ${on ? "on" : ""}"><input type="checkbox" data-k="${ds.key}" ${on ? "checked" : ""}>
        <div><div class="t">${esc(ds.title)}</div><div class="d">${esc(ds.agency)} · ${esc(ds.frequency)}</div>
        <div class="d"><a href="#dictionary/${ds.key}">อ่านคำอธิบายข้อมูล →</a></div></div>
        <span class="rows">${n.toLocaleString()} แถว</span></label>`;
    }).join("");
    $$("#dl-pick input").forEach((i) => i.onchange = () => { i.checked ? dl.sel.add(i.dataset.k) : dl.sel.delete(i.dataset.k); renderDownload(); });
    const sel = [...dl.sel];
    $("#dl-summary").innerHTML = sel.length ? sel.map((k) => `<div class="r"><span>${esc(D[k].title)}</span><span>${rangeRows(k, from, to).length.toLocaleString()}</span></div>`).join("")
      + `<div class="r"><span>ช่วงวันที่</span><span>${from ? dayLabel(from) : "–"} – ${to ? dayLabel(to) : "–"}</span></div>`
      : `<div class="empty">ยังไม่ได้เลือกชุดข้อมูล</div>`;
    $("#dl-total").textContent = sel.reduce((s, k) => s + rangeRows(k, from, to).length, 0).toLocaleString();
    $("#dl-request").disabled = !sel.length || (from && to && from > to);
  }

  /* ---------- modal ---------- */
  let modalSets = [];
  function openModal(keys) {
    modalSets = keys.length ? keys : ["tmd"];
    $("#m-datasets").textContent = modalSets.map((k) => D[k].title).join(", ");
    $("#dl-form").hidden = false; $("#dl-done").hidden = true;
    $("#modal").classList.add("open"); $("#modal").setAttribute("aria-hidden", "false");
    setTimeout(() => $("#f-email").focus(), 50);
    validate(false);
  }
  function closeModal() { $("#modal").classList.remove("open"); $("#modal").setAttribute("aria-hidden", "true"); }

  const F = () => ({
    email: $("#f-email").value.trim(), org: $("#f-org").value.trim(), orgtype: $("#f-orgtype").value,
    purpose: $("#f-purpose").value, detail: $("#f-detail").value.trim(), c1: $("#f-c1").checked, c2: $("#f-c2").checked
  });
  const touched = new Set();
  function validate(show = true) {
    const f = F();
    const ok = {
      email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email), org: f.org.length >= 2, orgtype: !!f.orgtype,
      purpose: !!f.purpose, detail: f.detail.length >= 10
    };
    Object.entries(ok).forEach(([k, v]) => {
      const field = $(`[data-err="${k}"]`).closest(".field");
      field.classList.toggle("invalid", show && touched.has(k) && !v);
    });
    const all = Object.values(ok).every(Boolean) && f.c1 && f.c2;
    $("#f-submit").disabled = !all;
    return all;
  }
  function initModal() {
    const map = { "f-email": "email", "f-org": "org", "f-orgtype": "orgtype", "f-purpose": "purpose", "f-detail": "detail" };
    Object.entries(map).forEach(([id, k]) => {
      const el = document.getElementById(id);
      el.addEventListener("blur", () => { touched.add(k); validate(); });
      el.addEventListener("input", () => validate());
      el.addEventListener("change", () => { touched.add(k); validate(); });
    });
    ["f-c1", "f-c2"].forEach((id) => document.getElementById(id).addEventListener("change", () => validate()));
    $$("[data-close]").forEach((b) => b.addEventListener("click", closeModal));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-open-download]");
      if (!b) return;
      const k = b.getAttribute("data-open-download");
      if (k) { e.preventDefault(); openModal([k]); } else { location.hash = "download"; }
    });
    $("#dl-form").addEventListener("submit", (e) => {
      e.preventDefault();
      Object.values(map).forEach((k) => touched.add(k));
      if (!validate()) return;
      submitRequest();
    });
    $("#copy-cite").onclick = () => { navigator.clipboard?.writeText($("#cite-text").textContent); $("#copy-cite").textContent = "คัดลอกแล้ว"; };
  }

  function submitRequest() {
    const f = F();
    const onDlPage = $("#view-download").classList.contains("active");
    const from = onDlPage ? $("#dl-from").value : "", to = onDlPage ? $("#dl-to").value : "";
    const record = {
      timestamp: new Date().toISOString(), email: f.email, organization: f.org, organization_type: f.orgtype,
      purpose: f.purpose, purpose_detail: f.detail, datasets: modalSets.map((k) => D[k].file).join(", "),
      date_from: from, date_to: to, accepted_dictionary: f.c1, accepted_source: f.c2
    };
    // log
    try { const log = JSON.parse(localStorage.getItem("envidata_download_log") || "[]"); log.push(record); localStorage.setItem("envidata_download_log", JSON.stringify(log)); } catch (_) {}
    if (window.CONFIG && CONFIG.logEndpoint) {
      fetch(CONFIG.logEndpoint, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(record) }).catch(() => {});
    }
    // files
    $("#dl-files").innerHTML = modalSets.map((k) => {
      const n = rangeRows(k, from, to).length;
      return `<div class="file"><div><div class="n">${esc(D[k].file)}.csv</div><div class="s">${n.toLocaleString()} แถว · ${esc(D[k].agency)}</div></div>
        <button class="btn btn-dark sm" data-get="${k}">ดาวน์โหลด</button></div>`;
    }).join("");
    $$("#dl-files [data-get]").forEach((b) => b.onclick = () => { downloadCSV(b.dataset.get, from, to); b.textContent = "ดาวน์โหลดอีกครั้ง"; });
    const today = thDate(new Date());
    $("#cite-text").textContent = modalSets.map((k) => `${D[k].agency}. ${D[k].title} (${D[k].api}) [ชุดข้อมูล]. สืบค้นเมื่อ ${today}, จาก ${D[k].url}`).join("\n");
    $("#copy-cite").textContent = "คัดลอก";
    $("#dl-form").hidden = true; $("#dl-done").hidden = false;
  }

  function downloadCSV(key, from, to) {
    const rows = rangeRows(key, from, to);
    const cols = Object.keys(rows[0] || {}).filter((c) => !c.startsWith("_"));
    // write the date column in one unambiguous format: dd/mm/yyyy (+ HH:mm for weather)
    const df = D[key].dateField, withTime = key === "tmd";
    const csv = "﻿" + Papa.unparse({ fields: cols, data: rows.map((r) => cols.map((c) => c === df ? outDate(r._date, withTime) : r[c])) });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${D[key].file}${from ? "_" + from : ""}${to ? "_" + to : ""}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* =========================================================
   * ROUTER
   * ========================================================= */
  const TITLES = {
    overview: ["แดชบอร์ด", "ภาพรวมข้อมูลสิ่งแวดล้อม"],
    weather: ["แดชบอร์ด / กรมอุตุนิยมวิทยา", "สภาพอากาศรายวัน"],
    air: ["แดชบอร์ด / กรมควบคุมมลพิษ (Air4Thai)", "คุณภาพอากาศ"],
    river: ["แดชบอร์ด / กรมควบคุมมลพิษ", "คุณภาพน้ำแหล่งน้ำผิวดิน"],
    tap: ["แดชบอร์ด / การประปานครหลวง", "คุณภาพน้ำประปา"],
    dictionary: ["ข้อมูล", "คำอธิบายข้อมูล (Data dictionary)"],
    download: ["ข้อมูล", "ดาวน์โหลดข้อมูล"]
  };
  const RENDER = { overview: renderOverview, weather: renderWeather, air: renderAir, river: renderRiver, tap: renderTap };

  function route() {
    const [view, sub] = (location.hash.slice(1) || "dashboard/overview").split("/");
    const v = ["dashboard", "dictionary", "download"].includes(view) ? view : "dashboard";
    $$(".view").forEach((el) => el.classList.toggle("active", el.id === "view-" + v));
    $$(".nav-item").forEach((a) => a.classList.toggle("active", a.dataset.route === v));
    let t = v;
    if (v === "dashboard") {
      state.tab = RENDER[sub] ? sub : state.tab;
      t = state.tab;
      $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === t));
      $$(".panel").forEach((p) => p.classList.toggle("active", p.dataset.panel === t));
      RENDER[t]();
    } else if (v === "dictionary") {
      if (D[sub] || sub === "standards") dictKey = sub;
      renderDictionary();
    } else renderDownload();
    $$(".nav-sub a").forEach((a) => a.classList.toggle("active", v === "dashboard" && a.dataset.tab === t));
    $("#crumb").textContent = TITLES[t][0];
    $("#page-title").textContent = TITLES[t][1];
    window.scrollTo(0, 0);
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    Chart.defaults.font.family = css("--font");
    await loadAll();
    initWeather(); initAir(); initRiver(); initTap(); initDownload(); initModal();
    $$(".tab").forEach((b) => b.onclick = () => { location.hash = "dashboard/" + b.dataset.tab; });
    window.addEventListener("hashchange", route);
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    route();
  }
  boot();
})();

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
  // shared with the API: parsing, stations, variables, table engine (assets/engine.js)
  const EN = window.ENGINE;
  const { num, pad, dayKey, keyDate, outDate, parseDate, A_PARAMS, R_PARAMS, T_PARAMS, REGIONS, REGION_OF, normProv, normRegion, airProv, stationInfo, VARS, val } = EN;
  const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const dayLabel = (k) => { const [, m, d] = k.split("-"); return `${+d} ${TH_M[+m - 1]}`; };
  const thDate = (d) => d ? d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" }) : "–";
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
  // R_PARAMS / T_PARAMS / REGIONS / stationInfo / VARS / val now come from assets/engine.js
  const ID_COLOR = { tmd: "#eb6834", air: "#e87ba4", pcd: "#2a78d6", mwa: "#1baf7a" };

  // status classes per variable: [label, colour, test(v)] — first match wins
  const band = (labels, colors, cuts) => labels.map((l, i) => [l, colors[i], (v) => i === cuts.length || v <= cuts[i]]);
  const AQI5 = ["--aqi1", "--aqi2", "--aqi3", "--aqi4", "--aqi5"];
  const aqiBand = (cuts, u) => band(["ดีมาก", "ดี", "ปานกลาง", "เริ่มมีผลกระทบ", "มีผลกระทบ"].map((l, i) => {
    const r = i === 0 ? `0–${cuts[0]}` : i < cuts.length ? `${cuts[i - 1]}–${cuts[i]}` : `> ${cuts[cuts.length - 1]}`;
    return `${l} (${r}${u ? " " + u : ""})`;
  }), AQI5, cuts);
  const LEVELS = {
    tmd: {
      MaxTemperature: band(["ปกติ (< 35 °C)", "ร้อน (35–39.9 °C)", "ร้อนจัด (≥ 40 °C)"], ["--good", "--serious", "--critical"], [34.99, 39.99]),
      TempAvg: band(["< 35 °C", "≥ 35 °C"], ["--good", "--serious"], [34.99]),
      MinTemperature: [["หนาวจัด (< 8 °C)", "#0d366b", (v) => v < 8], ["หนาว (8–15.9 °C)", "#1c5cab", (v) => v < 16], ["เย็น (16–22.9 °C)", "#5598e7", (v) => v < 23], ["ปกติ (≥ 23 °C)", "--good", () => true]],
      Rainfall: [["ไม่มีฝน/เล็กน้อย (< 10 มม.)", "#9ec5f4", (v) => v < 10], ["ปานกลาง (10–35 มม.)", "#3987e5", (v) => v <= 35], ["หนัก (35.1–90 มม.)", "#1c5cab", (v) => v <= 90], ["หนักมาก (> 90 มม.)", "#0d366b", () => true]]
    },
    air: {
      AQI: aqiBand([25, 50, 100, 200], ""), PM25: aqiBand([15, 25, 37.5, 75], "µg/m³"), PM10: aqiBand([50, 80, 120, 180], "µg/m³"),
      O3: aqiBand([35, 50, 70, 120], "ppb"), CO: aqiBand([4.4, 6.4, 9, 30], "ppm"), NO2: aqiBand([60, 106, 170, 340], "ppb"), SO2: aqiBand([100, 200, 300, 400], "ppb")
    },
    pcd: {
      do: [["ดี (≥ 6)", "--good", (v) => v >= 6], ["พอใช้ (4–6)", "--warning", (v) => v >= 4], ["เสื่อมโทรม (2–4)", "--serious", (v) => v >= 2], ["เสื่อมโทรมมาก (< 2)", "--critical", () => true]],
      bod: band(["ดี (≤ 1.5)", "พอใช้ (≤ 2)", "เสื่อมโทรม (≤ 4)", "เสื่อมโทรมมาก (> 4)"], ["--good", "--warning", "--serious", "--critical"], [1.5, 2, 4]),
      nh4n: band(["ผ่านเกณฑ์ (≤ 0.5)", "เกินเกณฑ์ (> 0.5)"], ["--good", "--critical"], [0.5]),
      ph: [["อยู่ในช่วง 5–9", "--good", (v) => v >= 5 && v <= 9], ["นอกช่วง 5–9", "--critical", () => true]]
    },
    mwa: {
      free_chlorine_mgL: [["≥ 0.5 mg/L", "--good", (v) => v >= 0.5], ["0.2–0.5 mg/L", "--warning", (v) => v >= 0.2], ["ต่ำกว่า 0.2 mg/L", "--critical", () => true]],
      turbidity_NTU: band(["≤ 1 NTU", "1–4 NTU", "> 4 NTU"], ["--good", "--warning", "--critical"], [1, 4]),
      pH: [["อยู่ในช่วง 6.5–8.5", "--good", (v) => v >= 6.5 && v <= 8.5], ["นอกช่วง", "--critical", () => true]],
      chloride_mgL: band(["ผ่านเกณฑ์ (≤ 250)", "เกินเกณฑ์ (> 250)"], ["--good", "--critical"], [250])
    }
  };
  const colorOf = (c) => c && c.startsWith("--") ? css(c) : c;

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
      const all = EN.prepare(key, rows, D[key].dateField, window.CONFIG && CONFIG.dateOrder);
      const bad = rows.length - all.length;
      if (bad) console.warn(`${key}: ข้ามแถวที่อ่านวันที่ไม่ได้ ${bad} แถว`);
      state.full[key] = all;
      // dashboard shows only the most recent DASH_DAYS days of each dataset
      const last = all.reduce((m, r) => r._date > m ? r._date : m, new Date(0));
      const from = new Date(last); from.setDate(from.getDate() - (DASH_DAYS - 1)); from.setHours(0, 0, 0, 0);
      state.data[key] = all.filter((r) => r._date >= from);
    }));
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

  // vertical marker for the selected day (options.plugins.dayMark = { i, label })
  const dayMarkPlugin = {
    id: "dayMark",
    afterDatasetsDraw(chart, _a, o) {
      if (!o || o.i == null || o.i < 0) return;
      const { ctx, chartArea: { top, bottom } } = chart, x = chart.scales.x.getPixelForValue(o.i);
      ctx.save(); ctx.strokeStyle = css("--ink"); ctx.globalAlpha = .55; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.font = `600 11px ${css("--font")}`; const w = ctx.measureText(o.label).width;
      const tx = Math.min(Math.max(x - w / 2 - 6, chart.chartArea.left), chart.chartArea.right - w - 12);
      const ty = bottom - 22;
      ctx.fillStyle = css("--ink"); ctx.beginPath(); ctx.roundRect(tx, ty, w + 12, 18, 9); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillText(o.label, tx + 6, ty + 9.5);
      ctx.restore();
    }
  };

  // gaps:true → days without data stay empty (no line bridging them); a lone day with data gets a dot
  const loneDot = (c) => { const d = c.dataset.data, i = c.dataIndex; return d[i] != null && d[i - 1] == null && d[i + 1] == null ? 2.5 : 0; };
  function lineChart(id, days, series, { unit = "", dec = 1, bar = false, spark = false, std = null, mark = null, gaps = false, onPick = null } = {}) {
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
          fill: !bar && single, borderWidth: 2, tension: 0.35, spanGaps: !gaps,
          pointRadius: gaps && !bar ? loneDot : 0, pointBackgroundColor: s.color, pointBorderWidth: 0, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: "#fff", pointHoverBackgroundColor: s.color,
          borderRadius: bar ? 4 : 0, maxBarThickness: 14
        }))
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
        // onPick(i): clicking the chart selects that day (used by the overview timeline)
        onClick: onPick ? (e, _els, c) => { const i = Math.round(c.scales.x.getValueForPixel(e.x)); if (i >= 0 && i < days.length) onPick(i); } : undefined,
        onHover: onPick ? (_e, _els, c) => { c.canvas.style.cursor = "pointer"; } : undefined,
        interaction: { mode: "index", intersect: false },
        layout: { padding: spark ? 2 : { top: 6, right: 6 } },
        plugins: {
          legend: { display: false },
          thresholds: { lines: spark ? [] : lines },
          dayMark: mark || {},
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
      plugins: spark ? [] : [crosshair, thresholdPlugin, dayMarkPlugin]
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
  const ov = { ds: "tmd", v: { tmd: "MaxTemperature", air: "PM25", pcd: "do", mwa: "free_chlorine_mgL" }, area: "", day: null, days: [] };
  const shortDate = (d) => d ? d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "–";
  const spanOf = (rows) => rows.reduce((a, r) => { if (r._date < a[0]) a[0] = r._date; if (r._date > a[1]) a[1] = r._date; return a; }, [new Date(8.64e15), new Date(-8.64e15)]);
  const TAB_OF = { tmd: "weather", air: "air", pcd: "river", mwa: "tap" };
  function latestDayV(rows, v, share = 0.5) {
    const cnt = new Map();
    rows.forEach((r) => { if (val(r, v) != null) cnt.set(r._day, (cnt.get(r._day) || 0) + 1); });
    if (!cnt.size) return daysOf(rows).pop();
    const max = Math.max(...cnt.values());
    return [...cnt.entries()].filter(([, n]) => n >= max * share).map(([d]) => d).sort().pop();
  }
  function dailyMeanV(rows, v) {
    const m = new Map();
    rows.forEach((r) => { const x = val(r, v); if (x == null) return; const a = m.get(r._day) || []; a.push(x); m.set(r._day, a); });
    return [...m.keys()].sort().map((k) => ({ day: k, v: mean(m.get(k)) }));
  }
  function initOverview() {
    const qds = new URLSearchParams(location.search).get("ds");   // e.g. ?ds=air opens that dataset first
    if (D[qds]) ov.ds = qds;
    $$(".scene").forEach((b) => b.onclick = () => { if (ov.ds !== b.dataset.ds) { ov.day = null; play.from = null; } ov.ds = b.dataset.ds; ov.area = ""; renderOverview(); });
    $("#ov-area").onchange = (e) => { ov.area = e.target.value; renderOverview(); };
    // slider: update the label instantly, redraw on the next frame · any manual use stops auto-play
    let raf = 0;
    const cur = () => ov.days.indexOf(ov.day || ov.latest);
    const go = (i) => { const d = ov.days[Math.max(0, Math.min(ov.days.length - 1, i))]; if (d && d !== ov.day) { ov.day = d; cancelAnimationFrame(raf); raf = requestAnimationFrame(renderOverview); } };
    const sl = $("#ov-day");
    sl.oninput = (e) => { setPlay(false); const i = +e.target.value; $("#ov-day-label").textContent = thDate(keyDate(ov.days[i])); e.target.style.setProperty("--p", sliderPct(i)); go(i); };
    sl.addEventListener("pointerdown", () => setPlay(false));
    sl.addEventListener("keydown", () => setPlay(false));
    $("#ov-prev").onclick = () => { setPlay(false); go(cur() - 1); };
    $("#ov-next").onclick = () => { setPlay(false); go(cur() + 1); };
    $("#ov-latest").onclick = () => { setPlay(false); ov.day = null; renderOverview(); };
    $("#ov-play").onclick = () => setPlay(!play.on, 350, true);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && play.on) schedule(PLAY_MS); });
    setPlay(play.on, PLAY_HOLD);
    Object.keys(D).forEach((k) => {
      const el = $(`[data-sub="${k}"]`), full = state.full[k];
      if (el) el.textContent = `${D[k].agency.replace(/\s*\(.*\)\s*/, "")} · ${uniq(full.map((r) => r._name)).length} สถานี`;
      const rg = $(`[data-range="${k}"]`);
      if (rg) { if (full.length) { const [a, b] = spanOf(full); rg.textContent = `มีข้อมูล ${shortDate(a)} – ${shortDate(b)}`; } else rg.textContent = "ยังไม่มีข้อมูล"; }
    });
  }
  const sliderPct = (i) => ov.days.length > 1 ? (i / (ov.days.length - 1) * 100) + "%" : "100%";

  /* auto-play: steps through the last PLAY_DAYS days (~2 months), holds on the latest day, then loops.
     Starts on load (unless the user prefers reduced motion). Dragging the slider / clicking the chart / ‹ › / วันล่าสุด
     stops it; ▶ then plays on from the chosen day (and loops back to that day). */
  const PLAY_DAYS = 60, PLAY_MS = 700, PLAY_HOLD = 2500;
  const play = { on: !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches), t: 0, from: null };
  const playStart = () => { const L = ov.days.length, i = play.from ? ov.days.indexOf(play.from) : -1; return i >= 0 && i < L - 1 ? i : Math.max(0, L - PLAY_DAYS); };
  const ovVisible = () => !document.hidden && $("#ov-panel") && $("#ov-panel").offsetParent !== null;
  function schedule(ms) { clearTimeout(play.t); if (play.on) play.t = setTimeout(tick, ms); }
  function tick() {
    if (!play.on) return;
    const L = ov.days.length;
    if (!ovVisible() || L < 2) return schedule(PLAY_MS);   // paused while the overview is off-screen
    const i = ov.days.indexOf(ov.day || ov.latest);
    const n = i < 0 || i >= L - 1 ? playStart() : i + 1;
    ov.day = ov.days[n]; renderOverview();
    schedule(n === L - 1 ? PLAY_HOLD : PLAY_MS);
  }
  function setPlay(on, delay = PLAY_MS, user = false) {
    // pressing ▶ on a day other than the latest = "play from here"
    if (on && user) { const d = ov.day || ov.latest; play.from = d && d !== ov.latest ? d : null; }
    const was = play.on;
    play.on = on; clearTimeout(play.t);
    if (was !== on && ov.days.length) renderOverview();   // refresh the play hint under the slider
    const b = $("#ov-play");
    if (b) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", on ? "หยุดเล่นอัตโนมัติ" : "เล่นอัตโนมัติ"); b.title = on ? "หยุดเล่นอัตโนมัติ" : `เล่นอัตโนมัติ ${PLAY_DAYS} วันล่าสุด`; }
    if (on) schedule(delay);
  }
  function renderOverview() {
    const ds = ov.ds, info = D[ds], vars = VARS[ds];
    const v = vars.find((x) => x.k === ov.v[ds]) || vars[0];
    const color = ID_COLOR[ds];
    $$(".scene").forEach((b) => { const on = b.dataset.ds === ds; b.classList.toggle("active", on); b.setAttribute("aria-selected", on); });
    const P = $("#ov-panel");
    P.className = "ds-section ds-" + ds;

    // rows in the selected area (all dates)
    const full = state.full[ds];
    const [firstAll, lastAll] = full.length ? spanOf(full) : [null, null];
    let rows = full;
    const regs = REGIONS.filter((g) => full.some((r) => r._reg === g)), provs = uniq(full.map((r) => r._prov)).sort((a, b) => a.localeCompare(b, "th"));
    $("#ov-area-wrap").style.display = ds === "mwa" ? "none" : "";
    $("#ov-area").innerHTML = `<option value="">ทุกพื้นที่</option><optgroup label="ภาค">${regs.map((g) => `<option value="r:${esc(g)}">${esc(g)}</option>`).join("")}</optgroup>
      <optgroup label="จังหวัด">${provs.map((p) => `<option value="p:${esc(p)}">${esc(p)}</option>`).join("")}</optgroup>`;
    $("#ov-area").value = ov.area;
    if (ov.area) { const [t, n] = [ov.area.slice(0, 1), ov.area.slice(2)]; rows = rows.filter((r) => (t === "r" ? r._reg : r._prov) === n); }

    // header
    const nSt = uniq(full.map((r) => r._name)).length;
    $("#ov-title").textContent = info.title;
    $("#ov-sheet").textContent = info.file;
    $("#ov-meta").innerHTML = [info.agency, `${nSt} สถานี`, full.length ? `มีข้อมูล ${thDate(firstAll)} – ${thDate(lastAll)}` : "ยังไม่มีข้อมูล", info.frequency].map((m) => `<span>${esc(m)}</span>`).join("");
    $("#ov-actions").innerHTML = `<a class="btn btn-ghost" href="#dictionary/${ds}">คำอธิบายข้อมูล</a>
      <button class="btn btn-ghost" data-open-download="${ds}">ดาวน์โหลด</button>
      <a class="btn btn-dark" href="#dashboard/${TAB_OF[ds]}">ดูแดชบอร์ดเต็ม →</a>`;
    $("#ov-vars").innerHTML = vars.map((x) => `<button class="var-pill ${x.k === v.k ? "on" : ""}" data-v="${x.k}">${esc(x.l)}${x.u ? ` <span class="u">(${esc(x.u)})</span>` : ""}</button>`).join("");
    $$("#ov-vars .var-pill").forEach((b) => b.onclick = () => { ov.v[ds] = b.dataset.v; renderOverview(); });

    // days that have this variable (in this area); the slider covers EVERY calendar day from the first to the last one
    const dataDays = uniq(rows.filter((r) => val(r, v) != null).map((r) => r._day)).sort();
    ov.days = [];
    if (dataDays.length) for (let d = dataDays[0]; d <= dataDays.at(-1); d = EN.shiftDay(d, 1)) ov.days.push(d);
    ov.latest = dataDays.at(-1) || null;
    if (ov.day && ov.days.length && !ov.days.includes(ov.day)) ov.day = ov.day < ov.days[0] ? ov.days[0] : ov.days.at(-1);
    if (!ov.days.length) ov.day = null;
    // stations reporting per day → flag a latest day that is clearly incomplete (< 70% of the usual count)
    const stDay = new Map();
    rows.forEach((r) => { if (val(r, v) != null) { const s = stDay.get(r._day) || new Set(); s.add(r._name); stDay.set(r._day, s); } });
    const nOn = (d) => (stDay.get(d) || new Set()).size;
    const maxOn = Math.max(0, ...[...stDay.values()].map((s) => s.size));
    const latest = ov.latest, fullDay = dataDays.filter((d) => nOn(d) >= maxOn * 0.7).pop() || latest;
    const day = ov.day || latest;
    const di = ov.days.indexOf(day), sl = $("#ov-day");
    sl.max = Math.max(0, ov.days.length - 1); sl.value = Math.max(0, di); sl.disabled = ov.days.length < 2;
    sl.style.setProperty("--p", sliderPct(Math.max(0, di)));
    $("#ov-day-label").textContent = day ? thDate(keyDate(day)) : "–";
    $("#ov-day-first").textContent = ov.days.length ? thDate(keyDate(ov.days[0])) : "";
    $("#ov-day-last").textContent = ov.days.length ? thDate(keyDate(ov.days.at(-1))) : "";
    $("#ov-prev").disabled = di <= 0; $("#ov-next").disabled = di < 0 || di >= ov.days.length - 1;
    $("#ov-latest").disabled = day === latest;
    const gaps = ov.days.length - dataDays.length;
    const nAll = uniq(rows.map((r) => r._name)).length;
    const fromTxt = ov.days.length ? shortDate(keyDate(ov.days[playStart()])) : "";
    $("#ov-cover").innerHTML = (ov.days.length > 1 ? (play.on
        ? `<span class="playing">▶ กำลังเล่นอัตโนมัติ ${play.from ? "ตั้งแต่ " + fromTxt : `2 เดือนล่าสุด (ตั้งแต่ ${fromTxt})`} ถึงวันล่าสุด · ลากแถบเวลาเพื่อหยุดและเลือกวันเอง</span>`
        : `<span class="playing">หยุดเล่นอยู่ · ลากแถบเวลาหรือคลิกกราฟเพื่อเลือกวัน แล้วกด ▶ เพื่อเล่นต่อจากวันนั้น</span>`) : "")
      + (ov.days.length
      ? `<span>ข้อมูล<b>${esc(v.l)}</b>${ov.area ? " ใน" + esc(ov.area.slice(2)) : ""} มีตั้งแต่ <b>${thDate(keyDate(ov.days[0]))}</b> ถึง <b>${thDate(keyDate(ov.days.at(-1)))}</b> · ${dataDays.length.toLocaleString()} จาก ${ov.days.length.toLocaleString()} วันมีข้อมูล</span>`
        + (gaps > 0 ? `<span class="warn">ไม่มีข้อมูล ${gaps.toLocaleString()} วันในช่วงนี้ (วันนั้นจุดบนแผนที่เป็นสีเทา และกราฟเว้นว่าง)</span>` : "")
        + (day ? (nOn(day) ? `<span>วันที่เลือกมีข้อมูล <b>${nOn(day)}</b> จาก ${nAll} สถานี</span>` : `<span class="warn">วันที่เลือกไม่มีข้อมูล${esc(v.l)}</span>`) : "")
        + (fullDay && day > fullDay ? `<span class="warn">ข้อมูลวันนี้อาจยังส่งมาไม่ครบ · วันล่าสุดที่มีข้อมูลเกือบครบคือ <a href="#" id="ov-fullday">${thDate(keyDate(fullDay))}</a></span>` : "")
      : `<span class="warn">ไม่มีข้อมูล${esc(v.l)}ในพื้นที่ที่เลือก</span>`);
    const fd = $("#ov-fullday"); if (fd) fd.onclick = (e) => { e.preventDefault(); ov.day = fullDay; renderOverview(); };

    // selected day, one value per station
    // every station in the area appears on the map; one without a value that day is grey
    const byStation = new Map();
    rows.filter((r) => r._day === day).forEach((r) => { if (val(r, v) != null || !byStation.has(r._name)) byStation.set(r._name, r); });
    if (day) rows.forEach((r) => { if (!byStation.has(r._name) && r._lat != null)
      byStation.set(r._name, { _name: r._name, _prov: r._prov, _reg: r._reg, _lat: r._lat, _lng: r._lng, _date: keyDate(day), _day: day }); });
    const last = [...byStation.values()];
    const withV = last.filter((r) => val(r, v) != null);
    const u = v.u ? `<span class="unit">${esc(v.u)}</span>` : "";
    const pick = (dir) => withV.reduce((b, r) => b == null || dir * val(r, v) > dir * val(b, v) ? r : b, null);
    const hi = pick(1), lo = pick(-1), avg = mean(withV.map((r) => val(r, v)));
    const lv = LEVELS[ds][v.k];
    const classOf = (x) => x == null ? null : lv ? lv.find((l) => l[2](x)) : null;
    const pass = lv ? withV.filter((r) => classOf(val(r, v)) === lv[0]).length : null;
    $("#ov-stat-title").textContent = `${v.l} · ${day ? thDate(keyDate(day)) : "–"}`;
    $("#ov-stats").innerHTML = !withV.length ? `<div class="muted small">ไม่มีข้อมูล${esc(v.l)}ในพื้นที่และช่วงเวลาที่เลือก</div>` :
      `<div class="stat"><div class="v">${fmt(avg, v.d)}${u}</div><div class="l">ค่าเฉลี่ย ${withV.length} สถานี</div><div class="n">${lv ? `อยู่ในระดับ “${esc(lv[0][0].replace(/\s*\(.*/, ""))}” ${pass} สถานี` : "ไม่มีเกณฑ์จำแนก"}</div></div>
       <div class="stat"><div class="v">${fmt(val(hi, v), v.d)}${u}</div><div class="l">ค่าสูงสุด</div><div class="n">${esc(hi._name)} · ${esc(hi._prov)}</div></div>
       <div class="stat"><div class="v">${fmt(val(lo, v), v.d)}${u}</div><div class="l">ค่าต่ำสุด</div><div class="n">${esc(lo._name)} · ${esc(lo._prov)}</div></div>`;

    // status distribution
    const groups = (lv || [["มีข้อมูล", color, () => true]]).map((l) => ({ l: l[0], c: colorOf(l[1]), n: withV.filter((r) => (lv ? classOf(val(r, v)) : true) === (lv ? l : true)).length }));
    const noData = last.length - withV.length;
    if (noData) groups.push({ l: "ไม่มีข้อมูล", c: css("--nodata"), n: noData });
    $("#ov-stack").innerHTML = groups.filter((g) => g.n).map((g) => `<div style="flex:${g.n};background:${g.c}" title="${esc(g.l)}: ${g.n}"></div>`).join("");
    $("#ov-lvl").innerHTML = (lv ? "" : `<div class="row muted">ตัวแปรนี้ไม่มีเกณฑ์จำแนก</div>`) +
      groups.map((g) => `<div class="row"><span class="sw" style="background:${g.c}"></span>${esc(g.l)}<b>${g.n}</b></div>`).join("");

    // map (latest values)
    const vals = withV.map((r) => val(r, v)), vlo = Math.min(...vals), vhi = Math.max(...vals);
    // badge on the map: what (variable + unit) / when (date + weekday) / where (area · stations · agency)
    $("#ov-mb-var").textContent = `${v.l}${v.u ? ` (${v.u})` : ""} · ค่ารายสถานี`;
    $("#ov-mb-date").innerHTML = day ? `${esc(thDate(keyDate(day)))}<small>${esc(keyDate(day).toLocaleDateString("th-TH", { weekday: "long" }))}${day === latest ? " · วันล่าสุดที่มีข้อมูล" : ""}</small>` : "–";
    $("#ov-mb-where").innerHTML = `<b>${esc(ov.area ? ov.area.slice(2) : (ds === "mwa" ? "กรุงเทพฯ และปริมณฑล" : "ทั่วประเทศ"))}</b> · มีข้อมูล ${withV.length} จาก ${last.length} สถานี<br>${esc(info.agency)}`
      + (day && !withV.length ? `<br><span class="mb-none">ไม่มีข้อมูลในวันนี้</span>` : "");
    const fitKey = ds + "|" + ov.area, refit = ov.fitKey !== fitKey;   // re-fit only when dataset/area changes, so play/drag keeps the user's zoom
    ov.fitKey = fitKey;
    plot("ov-map", last.map((r) => {
      const x = val(r, v), cl = classOf(x);
      return { lat: r._lat, lng: r._lng, r: 7, color: x == null ? css("--nodata") : cl ? colorOf(cl[1]) : rampColor(x, vlo, vhi),
        popup: popTable(r._name, `${r._prov} · ${thDate(r._date)}`, [[v.l, x == null ? "ไม่มีข้อมูล" : `${fmt(x, v.d)} ${v.u}`]].concat(cl ? [["ระดับ", esc(cl[0])]] : [])) };
    }), refit);
    if (!ov.popHook && state.maps["ov-map"]) { state.maps["ov-map"].map.on("popupopen", () => setPlay(false)); ov.popHook = true; }   // reading a station stops auto-play
    $("#ov-map-legend").innerHTML = lv
      ? groups.map((g) => `<span><i style="background:${g.c}"></i>${esc(g.l)}</span>`).join("")
      : vals.length ? `<span>${fmt(vlo, v.d)}</span><span class="ramp" style="background:linear-gradient(90deg,${RAMP.join(",")})"></span><span>${fmt(vhi, v.d)} ${esc(v.u)}</span>` : "";

    // timeline
    // timeline over every calendar day (days without data left empty); while playing/dragging only the marker moves
    const std = v.std ? getStd(ds, v.std) : null;
    const mark = { i: ov.days.indexOf(day), label: day ? shortDate(keyDate(day)) : "" };
    const chartKey = [ds, v.k, ov.area, ov.days[0], ov.days.at(-1), dataDays.length].join("|"), ch = state.charts["ov-chart"];
    if (ch && ov.chartKey === chartKey) { ch.options.plugins.dayMark = mark; ch.update("none"); }
    else {
      const m = new Map(dailyMeanV(rows, v).map((d) => [d.day, d.v]));
      $("#ov-chart-title").textContent = `${v.l} เฉลี่ยรายวันของทุกสถานี${ov.area ? " ใน" + ov.area.slice(2) : ""} · ทุกวันในช่วงข้อมูล (ช่องว่าง = ไม่มีข้อมูล · เส้นประ = วันที่เลือก · คลิกกราฟเพื่อเลือกวัน)`;
      lineChart("ov-chart", ov.days, [{ label: v.l, color, data: ov.days.map((d) => m.has(d) ? m.get(d) : null) }],
        { unit: v.u, dec: v.d, bar: !!v.bar, std, mark, gaps: true,
          onPick: (i) => { setPlay(false); ov.day = ov.days[i]; renderOverview(); } });
      ov.chartKey = chartKey;
      stdNote("ov-std", std);
    }

    // ranking
    const dir = v.worst === "lo" ? -1 : 1;
    const top = [...withV].sort((a, b) => dir * (val(b, v) - val(a, v))).slice(0, 5);
    const maxAbs = Math.max(...withV.map((r) => Math.abs(val(r, v))), 1e-9);
    $("#ov-rank-title").textContent = `5 สถานีที่ค่า${dir > 0 ? "สูง" : "ต่ำ"}ที่สุด · ${day ? shortDate(keyDate(day)) : "–"}`;
    $("#ov-rank").innerHTML = top.map((r) => `<div class="r"><span>${esc(r._name)}<small> · ${esc(r._prov)}</small></span><b>${fmt(val(r, v), v.d)} ${esc(v.u)}</b>
      <div class="bar"><i style="width:${Math.max(3, Math.abs(val(r, v)) / maxAbs * 100)}%"></i></div></div>`).join("") || `<div class="muted small">ไม่มีข้อมูล</div>`;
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
  let modalSets = [], modalCustom = null;
  function openModal(keys, custom = null) {
    modalSets = keys.length ? keys : ["tmd"];
    modalCustom = custom;
    $("#m-datasets").textContent = custom ? `${D[modalSets[0]].title} · ตารางที่กำหนดเอง (${custom.rows.length.toLocaleString()} แถว)` : modalSets.map((k) => D[k].title).join(", ");
    // plain downloads: only the 2 consent boxes (no personal details — those are for API keys only)
    $("#f-c1").checked = $("#f-c2").checked = false; consentOk();
    $("#dl-form").hidden = false; $("#dl-done").hidden = true;
    $("#modal").classList.add("open"); $("#modal").setAttribute("aria-hidden", "false");
  }
  function closeModal() { $("#modal").classList.remove("open"); $("#modal").setAttribute("aria-hidden", "true"); }
  const consentOk = () => { const ok = $("#f-c1").checked && $("#f-c2").checked; $("#f-submit").disabled = !ok; return ok; };

  function initModal() {
    ["f-c1", "f-c2"].forEach((id) => document.getElementById(id).addEventListener("change", consentOk));
    $("#dl-form").addEventListener("submit", (e) => {
      e.preventDefault();
      if (!consentOk()) return;
      showFiles();
      $("#dl-form").hidden = true; $("#dl-done").hidden = false;
    });
    $$("[data-close]").forEach((b) => b.addEventListener("click", closeModal));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-open-download]");
      if (!b) return;
      const k = b.getAttribute("data-open-download");
      if (k) { e.preventDefault(); openModal([k]); } else { location.hash = "download"; }
    });
    $("#copy-cite").onclick = () => { navigator.clipboard?.writeText($("#cite-text").textContent); $("#copy-cite").textContent = "คัดลอกแล้ว"; };
  }

  function showFiles() {
    const onDlPage = $("#view-download").classList.contains("active");
    const C = modalCustom;
    const from = C ? C.from : onDlPage ? $("#dl-from").value : "", to = C ? C.to : onDlPage ? $("#dl-to").value : "";
    if (C) {
      $("#dl-files").innerHTML = `<div class="file"><div><div class="n">${esc(C.filename)}</div><div class="s">${C.rows.length.toLocaleString()} แถว · ${esc(D[modalSets[0]].agency)}</div></div>
        <button class="btn btn-dark sm" data-get-custom>ดาวน์โหลด</button></div>`;
      $("[data-get-custom]").onclick = (e) => {
        const csv = "﻿" + Papa.unparse({ fields: C.fields, data: C.rows });
        saveBlob(csv, C.filename); e.target.textContent = "ดาวน์โหลดอีกครั้ง";
      };
    } else
    $("#dl-files").innerHTML = modalSets.map((k) => {
      const n = rangeRows(k, from, to).length;
      return `<div class="file"><div><div class="n">${esc(D[k].file)}.csv</div><div class="s">${n.toLocaleString()} แถว · ${esc(D[k].agency)}</div></div>
        <button class="btn btn-dark sm" data-get="${k}">ดาวน์โหลด</button></div>`;
    }).join("");
    $$("#dl-files [data-get]").forEach((b) => b.onclick = () => { downloadCSV(b.dataset.get, from, to); b.textContent = "ดาวน์โหลดอีกครั้ง"; });
    const today = thDate(new Date());
    $("#cite-text").textContent = modalSets.map((k) => `${D[k].agency}. ${D[k].title} (${D[k].api}) [ชุดข้อมูล]. สืบค้นเมื่อ ${today}, จาก ${D[k].url}`).join("\n")
      + (C ? `\nประมวลผลผ่าน EnviData: ${C.desc}` : "");
    $("#copy-cite").textContent = "คัดลอก";
  }

  function downloadCSV(key, from, to) {
    const rows = rangeRows(key, from, to);
    const cols = Object.keys(rows[0] || {}).filter((c) => !c.startsWith("_"));
    // write the date column in one unambiguous format: dd/mm/yyyy (+ HH:mm for weather)
    const df = D[key].dateField, withTime = key === "tmd";
    const csv = "﻿" + Papa.unparse({ fields: cols, data: rows.map((r) => cols.map((c) => c === df ? outDate(r._date, withTime) : r[c])) });
    saveBlob(csv, `${D[key].file}${from ? "_" + from : ""}${to ? "_" + to : ""}.csv`);
  }
  function saveBlob(text, filename) {
    const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* shared with builder.js */
  window.ENVI = { state, D, VARS, REGIONS, val, num, esc, fmt, uniq, thDate, keyDate, dayKey, pad, outDate, openModal: (k, c) => openModal(k, c) };

  /* =========================================================
   * ROUTER
   * ========================================================= */
  const TITLES = {
    overview: ["แดชบอร์ด", "ภาพรวมข้อมูลสิ่งแวดล้อม"],
    weather: ["แดชบอร์ด / กรมอุตุนิยมวิทยา", "สภาพอากาศรายวัน"],
    air: ["แดชบอร์ด / กรมควบคุมมลพิษ (Air4Thai)", "คุณภาพอากาศ"],
    river: ["แดชบอร์ด / กรมควบคุมมลพิษ", "คุณภาพน้ำแหล่งน้ำผิวดิน"],
    tap: ["แดชบอร์ด / การประปานครหลวง", "คุณภาพน้ำประปา"],
    builder: ["เครื่องมือ", "สร้างตารางข้อมูล"],
    api: ["เครื่องมือ", "เชื่อมต่อข้อมูลผ่าน API"],
    dictionary: ["ข้อมูล", "คำอธิบายข้อมูล (Data dictionary)"],
    download: ["ข้อมูล", "ดาวน์โหลดข้อมูล"]
  };
  const RENDER = { overview: renderOverview, weather: renderWeather, air: renderAir, river: renderRiver, tap: renderTap };

  function route() {
    const [view, sub] = (location.hash.slice(1) || "dashboard/overview").split("/");
    const v = ["dashboard", "builder", "api", "dictionary", "download"].includes(view) ? view : "dashboard";
    $$(".view").forEach((el) => el.classList.toggle("active", el.id === "view-" + v));
    $$(".nav-item").forEach((a) => a.classList.toggle("active", a.dataset.route === v));
    let t = v;
    if (v === "dashboard") {
      state.tab = RENDER[sub] ? sub : state.tab;
      t = state.tab;
      $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === t));
      $$(".panel").forEach((p) => p.classList.toggle("active", p.dataset.panel === t));
      RENDER[t]();
    } else if (v === "builder") {
      if (window.BUILDER) window.BUILDER.render(sub);
    } else if (v === "api") {
      if (window.APIUI) window.APIUI.render();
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
    initOverview(); initWeather(); initAir(); initRiver(); initTap(); initDownload(); initModal();
    if (window.BUILDER) window.BUILDER.init();
    if (window.APIUI) window.APIUI.init();
    $$(".tab").forEach((b) => b.onclick = () => { location.hash = "dashboard/" + b.dataset.tab; });
    window.addEventListener("hashchange", route);
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    route();
  }
  boot();
})();

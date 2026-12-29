/* =========================================================
 * EnviData — Table builder (สร้างตารางข้อมูล)
 * Users pick dataset → stations → period & resolution → grouping → variables/stats,
 * see a live preview, then download through the same request form as other downloads.
 * ========================================================= */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  // definitions & the table computation live in assets/engine.js (shared with the API)
  const EN = window.ENGINE;
  const { STATS, COMBINE, GRAIN, GROUP } = EN;
  const TPL_KEY = "envidata_templates";
  const PREVIEW_ROWS = 50;

  let E, B;   // E = shared app API, B = builder state
  const statName = EN.statName;
  const combName = () => EN.combName(B.combine);
  const vars = () => E.VARS[B.ds];
  const daily = () => B.grain === "day";

  /* ---------------- helpers ---------------- */
  const range = (ds) => EN.dayRange(E.state.full[ds]);
  const shift = EN.shiftDay;
  const stCache = new Map();
  const stationList = (ds) => { const rows = E.state.full[ds]; let c = stCache.get(ds); if (!c || c.rows !== rows) { c = { rows, list: EN.stationList(rows) }; stCache.set(ds, c); } return c.list; };
  const inRegions = () => stationList(B.ds).filter((s) => B.regions.includes(s.reg));
  const expectedPeriods = () => EN.expectedPeriods(B.from, B.to, B.grain);
  const query = () => ({ ds: B.ds, stations: B.stations, from: B.from, to: B.to, grain: B.grain, group: B.group, combine: B.combine, vars: B.vars });

  /* ---------------- core computation (same engine as /api/v1/data) ---------------- */
  const compute = () => EN.displayTable(EN.compute(E.state.full[B.ds], vars(), query()));

  /* ---------------- the same request as /api/v1/data parameters ---------------- */
  function apiParams() {
    const p = { ds: B.ds, from: B.from, to: B.to, grain: B.grain };
    if (B.group !== "station") { p.group = B.group; p.combine = B.combine; }
    const allRegs = EN.uniq(stationList(B.ds).map((s) => s.reg)), inReg = inRegions();
    if (B.stations.length !== inReg.length) p.stations = B.stations.join(",");        // a hand-picked subset
    else if (B.regions.length < allRegs.length) p.regions = B.regions.join(",");      // whole regions
    p.vars = vars().filter((v) => (B.vars[v.k] || []).some((s) => !daily() || s === "mean"))
      .map((v) => daily() ? v.k : [v.k, ...B.vars[v.k]].join(":")).join(",");
    return p;
  }
  let apiOpen = false;
  function renderApi() {
    const card = $("#b-api"); if (!card) return;
    card.hidden = !apiOpen;
    if (!apiOpen || !window.APIUI) return;
    const p = apiParams();
    window.APIUI.codeBox($("#b-api-code"), p, p.stations && B.stations.length > 40 ? "เลือกสถานีจำนวนมาก ลิงก์จะยาว · ถ้าต้องการทั้งภาค ให้เลือกด้วยปุ่มภาคแทน" : "");
  }
  const describe = (cols) => EN.describe(query(), stationList(B.ds), cols);

  /* ---------------- render: builder controls ---------------- */
  function renderBuilder() {
    const D = E.D;
    $("#b-ds").innerHTML = Object.keys(D).map((k) => `<button class="chip ${B.ds === k ? "on" : ""}" data-ds="${k}">${E.esc(D[k].title)}</button>`).join("");
    const all = stationList(B.ds), regs = E.REGIONS.filter((g) => all.some((s) => s.reg === g)).concat(all.some((s) => !E.REGIONS.includes(s.reg)) ? ["ไม่ระบุภาค"] : []);
    $("#b-region").innerHTML = regs.map((g) => `<button class="chip ${B.regions.includes(g) ? "on" : ""}" data-r="${E.esc(g)}">${E.esc(g)} <small>${all.filter((s) => s.reg === g).length}</small></button>`).join("");
    const list = inRegions();
    if (B.stations == null) B.stations = list.map((s) => s.name);
    B.stations = B.stations.filter((n) => list.some((s) => s.name === n));
    const q = B.q.trim();
    $("#b-stations").innerHTML = list.filter((s) => !q || (s.name + s.prov).includes(q)).map((s) =>
      `<label><input type="checkbox" data-st="${E.esc(s.name)}" ${B.stations.includes(s.name) ? "checked" : ""}>${E.esc(s.name)}<small>${E.esc(s.prov)} · ${E.esc(s.reg)}</small></label>`).join("")
      || `<div class="hint" style="padding:8px">ไม่พบสถานี</div>`;
    $("#b-st-count").textContent = `เลือก ${B.stations.length} / ${list.length} สถานี`;
    $("#b-from").value = B.from; $("#b-to").value = B.to;
    $$("#b-grain button").forEach((b) => b.classList.toggle("on", b.dataset.v === B.grain));
    $$("#b-group button").forEach((b) => b.classList.toggle("on", b.dataset.v === B.group));

    // coverage
    const [h0, h1] = range(B.ds);
    const toT = (s) => E.keyDate(s).getTime();
    const lo = Math.min(toT(h0), toT(B.from || h0)), hi = Math.max(toT(h1), toT(B.to || h1)), span = hi - lo || 1;
    const pct = (s) => ((toT(s) - lo) / span * 100).toFixed(2) + "%";
    const full = B.from >= h0 && B.to <= h1, none = B.to < h0 || B.from > h1;
    $("#b-cover").innerHTML = `<div style="display:flex;justify-content:space-between"><span>ความครอบคลุมของข้อมูล</span><span class="muted"><span style="color:var(--good)">■</span> มีข้อมูล &nbsp;▭ ช่วงที่ขอ</span></div>
      <div class="cover-bar"><div class="have" style="left:${pct(h0)};width:calc(${pct(h1)} - ${pct(h0)})"></div>${B.from && B.to ? `<div class="want" style="left:${pct(B.from)};width:calc(${pct(B.to)} - ${pct(B.from)})"></div>` : ""}</div>
      <div class="cover-ax"><span>${E.outDate(new Date(lo))}</span><span>${E.outDate(new Date(hi))}</span></div>` +
      (B.from > B.to ? `<div class="alert warn">⚠ วันที่เริ่มต้นอยู่หลังวันที่สิ้นสุด</div>`
        : full ? `<div class="alert ok">✓ มีข้อมูลครอบคลุมทั้งช่วงที่เลือก</div>`
        : `<div class="alert warn">⚠ ${none ? "ไม่มีข้อมูลในช่วงที่เลือก" : "มีข้อมูลเพียงบางส่วนของช่วงที่เลือก"} — ชุดนี้มีข้อมูลตั้งแต่ ${E.outDate(E.keyDate(h0))} ถึง ${E.outDate(E.keyDate(h1))}
           <a href="javascript:void 0" data-fit>ปรับเป็นช่วงที่มีข้อมูล</a></div>`);

    // grouping list + combine box
    const chosen = list.filter((s) => B.stations.includes(s.name));
    let gl;
    if (B.group === "station") gl = chosen.map((s) => [s.name, s.prov]);
    else {
      const key = (s) => B.group === "province" ? s.prov : B.group === "region" ? s.reg : "ทุกสถานีที่เลือก";
      gl = [...new Set(chosen.map(key))].map((k) => { const n = chosen.filter((s) => key(s) === k).length; return [k, n > 1 ? `<span class="multi">${n} สถานี · ${combName()}</span>` : "1 สถานี"]; });
    }
    $("#b-g-title").innerHTML = `<span>แถวในตารางจะแยกตาม (${gl.length})</span>`;
    $("#b-g-list").innerHTML = gl.map((g) => `<div><span>${E.esc(g[0])}</span><small>${g[1]}</small></div>`).join("") || `<div><span class="muted">ยังไม่ได้เลือกสถานี</span></div>`;
    if (B.group === "station") $("#b-combine").innerHTML = "";
    else {
      const unit = B.group === "province" ? "จังหวัด" : B.group === "region" ? "ภาค" : "กลุ่ม";
      const warn = B.group === "province"
        ? `⚠ ข้อมูลรายจังหวัดมาจาก<b>เฉพาะจังหวัดที่มีสถานีตรวจวัด</b>เท่านั้น จึงอาจไม่ครบทุกจังหวัด (ที่เลือกไว้มี ${gl.length} จังหวัด) และเป็นค่าจากจุดที่ตั้งสถานี ไม่ใช่ค่าตัวแทนของทั้งจังหวัด`
        : `⚠ ค่าราย${unit}คำนวณจากเฉพาะสถานีที่เลือกและมีข้อมูลในช่วงนั้น ไม่ใช่ค่าตัวแทนของทั้ง${unit}`;
      $("#b-combine").innerHTML = `<div class="combine">
        <div class="alert warn" style="display:block">${warn}</div>
        <div class="sub-l" style="margin-top:0">${unit}ที่มีหลายสถานี จะรวมค่าด้วย</div>
        <div class="seg">${COMBINE.map((c) => `<button data-c="${c[0]}" class="${B.combine === c[0] ? "on" : ""}">${c[1]}</button>`).join("")}</div>
        <div class="how">วิธีคำนวณ:<ol>
          ${!daily() ? `<li>สรุปข้อมูลรายวันของ<b>แต่ละสถานี</b>เป็นราย${GRAIN[B.grain]} ตามค่าสถิติที่เลือกในขั้นที่ 5</li>` : ""}
          <li>นำค่าของทุกสถานีใน${unit}เดียวกัน${daily() ? "ในวันเดียวกัน" : "ในช่วงเดียวกัน"} มาหา<b>${combName()}</b></li>
          <li>สถานีที่ไม่มีข้อมูลในช่วงนั้นจะไม่ถูกนำมาคิด · คอลัมน์ “จำนวนสถานี” บอกว่าแต่ละแถวคำนวณจากกี่สถานี</li></ol>
          <span class="muted">${B.combine === "median" ? "มัธยฐานลดผลของสถานีที่มีค่าผิดปกติ เหมาะเมื่อมีตั้งแต่ 3 สถานีขึ้นไป" : B.combine === "mean" ? "เฉลี่ยแบบเท่ากันทุกสถานี (ไม่ถ่วงน้ำหนักตามพื้นที่)" : `ใช้ดูค่าสุดขั้วของ${unit}`}</span>
        </div></div>`;
    }

    // variables × statistics
    $("#b-vars").innerHTML = `<tr><th>ตัวแปร</th>${STATS.map((s) => `<th class="${daily() && s[0] !== "mean" ? "off" : ""}">${daily() ? (s[0] === "mean" ? "ค่า" : s[1]) : s[1]}</th>`).join("")}</tr>` +
      vars().map((v) => `<tr><td>${E.esc(v.l)}${v.u ? ` <span class="muted">(${E.esc(v.u)})</span>` : ""}${v.note ? `<small>${E.esc(v.note)}</small>` : ""}</td>${STATS.map((s) => {
        const off = daily() && s[0] !== "mean";
        return `<td class="${off ? "off" : ""}"><input type="checkbox" data-v="${v.k}" data-s="${s[0]}" ${(B.vars[v.k] || []).includes(s[0]) ? "checked" : ""} ${off ? "disabled" : ""}></td>`;
      }).join("")}</tr>`).join("");
    $("#b-stat-hint").textContent = daily()
      ? `ข้อมูลรายวันมี 1 ค่าต่อวันต่อสถานี จึงเลือกได้เฉพาะ “ค่า”${B.group !== "station" ? ` · การรวมหลายสถานีกำหนดที่ขั้นที่ 4 (${combName()})` : ""} · เปลี่ยนเป็นรายสัปดาห์/เดือน/ปี เพื่อเลือกสูงสุด/ต่ำสุด/รวม`
      : `ค่าสถิติคำนวณจากข้อมูลรายวันภายในแต่ละ${GRAIN[B.grain]}ของแต่ละสถานี${B.group !== "station" ? ` แล้วจึงรวมหลายสถานีด้วย${combName()} (ขั้นที่ 4)` : ""}`;
  }

  /* ---------------- render: result ---------------- */
  let last = null;
  function renderResult() {
    const res = compute(); last = res;
    $("#b-r-st").textContent = B.stations.length;
    $("#b-r-per").textContent = expectedPeriods().toLocaleString(); $("#b-r-per-n").textContent = GRAIN[B.grain];
    $("#b-r-col").textContent = res.head.length;
    $("#b-r-rows").textContent = res.rows.length.toLocaleString();
    $("#b-col-count").textContent = `${res.cols.length} คอลัมน์ข้อมูล`;
    $("#b-q").innerHTML = `<b>${E.esc(E.D[B.ds].title)}</b> · ${E.esc(E.D[B.ds].agency)}<br>${E.esc(describe(res.cols))}`;
    const fx = res.fixed;
    $("#b-table").innerHTML = `<thead><tr>${res.head.map((h, i) => `<th class="${i >= fx || (B.group !== "station" && i === 2) ? "num" : ""}">${E.esc(h)}</th>`).join("")}</tr></thead><tbody>` +
      res.rows.slice(0, PREVIEW_ROWS).map((r) => `<tr>${r.map((c, i) => `<td class="${i >= fx || (B.group !== "station" && i === 2) ? "num" : ""}">${c == null ? '<span class="na">–</span>' : i >= fx ? E.fmt(c, res.decs[i - fx]) : E.esc(c)}</td>`).join("")}</tr>`).join("") + "</tbody>";
    $("#b-prev-sub").textContent = res.rows.length
      ? `แสดง ${Math.min(PREVIEW_ROWS, res.rows.length)} จาก ${res.rows.length.toLocaleString()} แถว · ไฟล์ที่ดาวน์โหลดมีทุกแถว`
      : (!res.cols.length ? "ยังไม่ได้เลือกตัวแปร" : !B.stations.length ? "ยังไม่ได้เลือกสถานี" : "ไม่มีข้อมูลตามเงื่อนไขที่เลือก");
    $("#b-dl").disabled = !res.rows.length || !res.cols.length;
    $("#b-api-btn").disabled = !res.cols.length || !B.stations.length;
    renderTemplates();
    renderApi();
  }
  const render = () => { renderBuilder(); renderResult(); };

  /* ---------------- templates & share link ---------------- */
  const loadTpl = () => { try { return JSON.parse(localStorage.getItem(TPL_KEY) || "[]"); } catch (_) { return []; } };
  const saveTpl = (a) => { try { localStorage.setItem(TPL_KEY, JSON.stringify(a)); } catch (_) {} };
  const snapshot = () => { const { q, ...s } = B; return JSON.parse(JSON.stringify(s)); };
  function renderTemplates() {
    const t = loadTpl();
    $("#b-tpl").innerHTML = t.length ? t.map((x, i) => `<div class="tpl-i"><span>☆</span><div>${E.esc(x.name)}<small>${E.esc(x.sub)}</small></div>
      <button class="btn btn-ghost sm" data-tpl="${i}">ใช้แม่แบบนี้</button><button class="icon-btn" data-tpl-del="${i}" title="ลบ">✕</button></div>`).join("")
      : `<div class="muted small">ยังไม่มีแม่แบบ · กด “บันทึกเป็นแม่แบบ” เพื่อเก็บการตั้งค่าปัจจุบันไว้ใช้ซ้ำ</div>`;
  }
  function apply(s) {
    if (!s || !E.D[s.ds]) return;
    B = Object.assign(defaults(s.ds), s, { q: "" });
  }

  /* ---------------- state ---------------- */
  function defaults(ds) {
    const [, h1] = range(ds), v0 = E.VARS[ds][0];
    return { ds, regions: [...new Set(stationList(ds).map((s) => s.reg))], stations: null, from: shift(h1, -29), to: h1,
      grain: "day", group: "station", combine: "mean", vars: { [v0.k]: ["mean"] }, q: "" };
  }

  /* ---------------- events ---------------- */
  function bind() {
    const view = $("#view-builder");
    view.addEventListener("click", (e) => {
      const t = e.target.closest("button,a"); if (!t) return;
      if (t.dataset.ds) B = defaults(t.dataset.ds);
      else if (t.dataset.r) { const g = t.dataset.r; B.regions = B.regions.includes(g) ? B.regions.filter((x) => x !== g) : [...B.regions, g]; B.stations = null; }
      else if (t.id === "b-all") { const l = inRegions().map((s) => s.name); B.stations = B.stations.length === l.length ? [] : l; }
      else if (t.closest("#b-grain")) B.grain = t.dataset.v;
      else if (t.closest("#b-group")) B.group = t.dataset.v;
      else if (t.dataset.c) B.combine = t.dataset.c;
      else if (t.dataset.preset) { const [h0, h1] = range(B.ds); B.to = h1; B.from = t.dataset.preset === "all" ? h0 : shift(h1, -(+t.dataset.preset - 1)); if (B.from < h0) B.from = h0; }
      else if (t.hasAttribute("data-fit")) { const [h0, h1] = range(B.ds); B.from = B.from < h0 || B.from > h1 ? h0 : B.from; B.to = B.to > h1 || B.to < h0 ? h1 : B.to; }
      else if (t.dataset.tpl) apply(loadTpl()[+t.dataset.tpl].s);
      else if (t.dataset.tplDel) { const a = loadTpl(); a.splice(+t.dataset.tplDel, 1); saveTpl(a); }
      else if (t.id === "b-save") {
        const name = prompt("ตั้งชื่อแม่แบบ", `${E.D[B.ds].title} ราย${GRAIN[B.grain]} ${GROUP[B.group]}`);
        if (!name) return;
        const a = loadTpl(); a.unshift({ name, sub: `${E.D[B.ds].title} · ${B.stations.length} สถานี · ราย${GRAIN[B.grain]}`, s: snapshot() }); saveTpl(a.slice(0, 20));
      } else if (t.id === "b-link") {
        const url = location.href.split("#")[0] + "#builder/" + encodeURIComponent(JSON.stringify(snapshot()));
        (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(
          () => { t.textContent = "✓ คัดลอกลิงก์แล้ว"; setTimeout(() => t.textContent = "คัดลอกลิงก์คำขอ", 1800); },
          () => prompt("คัดลอกลิงก์นี้", url));
        return;
      } else if (t.id === "b-api-btn" || t.id === "b-api-close") {
        apiOpen = t.id === "b-api-btn" ? !apiOpen : false;
        renderApi();
        if (apiOpen) $("#b-api").scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      } else if (t.closest("#b-api-code")) {
        return;                                // code tabs handle their own clicks
      } else if (t.id === "b-dl") {
        if (!last || !last.rows.length) return;
        const f = `EnviData_${E.D[B.ds].file}_custom_${B.from}_${B.to}.csv`;
        E.openModal([B.ds], { rows: last.rows, fields: last.head, filename: f, desc: describe(last.cols), from: B.from, to: B.to });
        return;
      } else return;
      render();
    });
    view.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.st) B.stations = t.checked ? [...B.stations, t.dataset.st] : B.stations.filter((n) => n !== t.dataset.st);
      else if (t.dataset.v && t.dataset.s) { const a = B.vars[t.dataset.v] || []; B.vars[t.dataset.v] = t.checked ? [...a, t.dataset.s] : a.filter((x) => x !== t.dataset.s); }
      else if (t.id === "b-from") B.from = t.value;
      else if (t.id === "b-to") B.to = t.value;
      else return;
      render();
    });
    $("#b-search").addEventListener("input", (e) => { B.q = e.target.value; renderBuilder(); });
  }

  window.BUILDER = {
    init() { E = window.ENVI; B = defaults("tmd"); bind(); },
    render(sub) {
      if (!E) return;
      if (sub) {   // shared link: #builder/<encoded settings>
        try { apply(JSON.parse(decodeURIComponent(sub))); } catch (_) {}
        history.replaceState(null, "", "#builder");
      }
      render();
    }
  };
})();

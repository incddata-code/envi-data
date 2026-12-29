/* =========================================================
 * EnviData — "เชื่อมต่อ API" page + code snippets used by the table builder
 * ========================================================= */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const EN = window.ENGINE;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const KEY_STORE = "envidata_api_key";
  const LANGS = [["url", "ลิงก์"], ["sheets", "Excel / Google Sheets"], ["python", "Python"], ["r", "R"], ["js", "JavaScript"], ["curl", "curl"]];
  let status = null;     // null = unknown, {ok, mode} or {ok:false}

  const getKey = () => { try { return localStorage.getItem(KEY_STORE) || ""; } catch (_) { return ""; } };
  const setKey = (k) => { try { k ? localStorage.setItem(KEY_STORE, k) : localStorage.removeItem(KEY_STORE); } catch (_) {} };
  const onWeb = () => /^https?:$/.test(location.protocol);
  const base = () => (onWeb() ? location.origin : "https://<โดเมนเว็บไซต์>") + "/api/v1";
  const qs = (p) => Object.entries(p).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

  /* ---------------- code snippets for one /data request ---------------- */
  function snippets(params) {
    const key = getKey(), K = key || "YOUR_API_KEY", url = `${base()}/data`;
    const pyDict = Object.entries(params).map(([k, v]) => `    "${k}": "${String(v).replace(/"/g, '\\"')}",`).join("\n");
    const rList = Object.entries(params).map(([k, v]) => `  ${k} = "${String(v).replace(/"/g, '\\"')}"`).join(",\n");
    const jsObj = Object.entries(params).map(([k, v]) => `  ${k}: ${JSON.stringify(String(v))},`).join("\n");
    return {
      key: !!key,
      url: `${url}?${qs(params)}&format=csv&key=${K}`,
      sheets: `=IMPORTDATA("${url}?${qs(params)}&format=csv&key=${K}")`,
      python: `import requests, pandas as pd

params = {
${pyDict}
}
r = requests.get("${url}", params=params, headers={"X-API-Key": "${K}"})
r.raise_for_status()
res = r.json()
df = pd.DataFrame(res["records"])
print(res["warnings"])   # ข้อควรระวังของตารางนี้
print(df.head())`,
      r: `library(httr2)

resp <- request("${url}") |>
  req_url_query(
${rList}
  ) |>
  req_headers(\`X-API-Key\` = "${K}") |>
  req_perform()
res <- resp_body_json(resp, simplifyVector = TRUE)
df  <- res$records
head(df)`,
      js: `const params = new URLSearchParams({
${jsObj}
});
const r = await fetch("${url}?" + params, { headers: { "X-API-Key": "${K}" } });
const res = await r.json();
console.table(res.records);`,
      curl: `curl -H "X-API-Key: ${K}" \\
  "${url}?${qs(params)}"`
    };
  }

  /* tabbed code box; `getParams` is called again when the box is re-rendered */
  function codeBox(el, params, note) {
    const s = snippets(params);
    const cur = el.dataset.lang || "url";
    el.innerHTML = `<div class="code-tabs" role="tablist">${LANGS.map(([k, l]) => `<button type="button" role="tab" data-lang="${k}" class="${k === cur ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="code-wrap"><pre><code>${esc(s[cur])}</code></pre><button type="button" class="btn btn-ghost sm code-copy">คัดลอก</button></div>
      <div class="code-note">${cur === "url" ? "เปิดลิงก์นี้ในเบราว์เซอร์ = ดาวน์โหลดไฟล์ CSV · เอา <code>&amp;format=csv</code> ออกเพื่อรับเป็น JSON" :
        cur === "sheets" ? "วางในเซลล์ A1 ของ Google Sheets ข้อมูลจะดึงมาใหม่อัตโนมัติ · Excel: ข้อมูล &gt; จากเว็บ (Data &gt; From Web) แล้ววางลิงก์จากแท็บ “ลิงก์”" :
        cur === "python" ? "ต้องติดตั้ง <code>pip install requests pandas</code>" : cur === "r" ? "ต้องติดตั้ง <code>install.packages(\"httr2\")</code>" : ""}
        ${s.key ? "" : ` · <b>แทนที่ YOUR_API_KEY ด้วย key ของคุณ</b> (<a href="#api">ขอ key</a>)`}${note ? " · " + note : ""}</div>`;
    el.querySelectorAll("[data-lang]").forEach((b) => b.onclick = () => { el.dataset.lang = b.dataset.lang; codeBox(el, params, note); });
    el.querySelector(".code-copy").onclick = (e) => {
      const t = s[el.dataset.lang || "url"], btn = e.currentTarget;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(
        () => { btn.textContent = "✓ คัดลอกแล้ว"; setTimeout(() => btn.textContent = "คัดลอก", 1600); },
        () => prompt("คัดลอกข้อความนี้", t));
    };
  }

  /* ---------------- API status (is /api/v1 reachable here?) ---------------- */
  async function checkStatus() {
    if (!onWeb()) { status = { ok: false, why: "file" }; return; }
    try {
      const r = await fetch(base(), { cache: "no-store" });
      const j = await r.json();
      status = { ok: !!j.ok, mode: /open mode/.test(j.auth) ? "open" : "key" };
    } catch (_) { status = { ok: false, why: "missing" }; }
  }
  function renderStatus() {
    const el = $("#api-status");
    if (!status) { el.innerHTML = `<div class="alert">กำลังตรวจสอบการเชื่อมต่อ API…</div>`; return; }
    el.innerHTML = status.ok
      ? status.mode === "open"
        ? `<div class="alert warn">⚠ API ทำงานแล้ว แต่ยัง<b>ไม่ได้เปิดระบบ API key</b> (open mode) — ใครก็เรียกข้อมูลได้โดยไม่ต้องลงทะเบียน · ผู้ดูแลระบบตั้งค่า <code>ENVIDATA_API_SECRET</code> ใน Vercel เพื่อเปิดระบบ key</div>`
        : `<div class="alert ok">✓ API พร้อมใช้งาน · ขอ API key ด้านล่าง แล้วใช้ key นี้ทุกครั้งที่เรียกข้อมูล</div>`
      : `<div class="alert warn">⚠ ยังเรียก API จากหน้านี้ไม่ได้ — ${status.why === "file" ? "เปิดเว็บไซต์จากไฟล์ในเครื่อง" : "เว็บไซต์นี้ยังไม่ได้ติดตั้งบน Vercel หรือยังไม่มีโฟลเดอร์ api"} · API จะทำงานเมื่อเว็บไซต์อยู่บน Vercel</div>`;
    const f = $("#api-form");
    if (f) f.querySelector("button[type=submit]").disabled = !(status.ok && status.mode === "key") || !formValid();
  }

  /* ---------------- key request form ---------------- */
  const F = (id) => $("#" + id);
  const formValid = () => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(F("ak-email").value.trim()) && F("ak-org").value.trim() && F("ak-orgtype").value &&
    F("ak-purpose").value && F("ak-detail").value.trim().length >= 10 && F("ak-c1").checked && F("ak-c2").checked;
  function renderKey() {
    const k = getKey(), out = $("#api-key-out");
    out.hidden = !k;
    if (k) out.innerHTML = `<div class="sub-l" style="margin-top:0">API key ของคุณ (เก็บไว้ในเบราว์เซอร์นี้ด้วย)</div>
      <div class="key-box"><code>${esc(k)}</code><button type="button" class="btn btn-ghost sm" id="ak-copy">คัดลอก</button></div>
      <div class="hint">เก็บเป็นความลับ · key ผูกกับอีเมลและหน่วยงานที่ลงทะเบียน การเรียกข้อมูลทุกครั้งถูกบันทึก ·
        <a href="javascript:void 0" id="ak-forget">ลบ key ออกจากเบราว์เซอร์นี้</a></div>`;
    if (k) {
      $("#ak-copy").onclick = (e) => { navigator.clipboard && navigator.clipboard.writeText(k).then(() => { e.target.textContent = "✓ คัดลอกแล้ว"; }); };
      $("#ak-forget").onclick = () => { if (confirm("ลบ API key ออกจากเบราว์เซอร์นี้? (key ยังใช้งานได้ ถ้าคุณบันทึกไว้ที่อื่น)")) { setKey(""); render(); } };
    }
  }
  function bindForm() {
    const f = $("#api-form");
    f.addEventListener("input", renderStatus); f.addEventListener("change", renderStatus);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = f.querySelector("button[type=submit]"), msg = $("#ak-msg");
      if (!formValid()) return;
      btn.disabled = true; btn.textContent = "กำลังสร้าง key…"; msg.textContent = "";
      try {
        const r = await fetch(base() + "/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          email: F("ak-email").value.trim(), organization: F("ak-org").value.trim(), organization_type: F("ak-orgtype").value,
          purpose: F("ak-purpose").value, purpose_detail: F("ak-detail").value.trim(), accepted_dictionary: true, accepted_source: true }) });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error ? j.error.message : "ไม่สำเร็จ");
        setKey(j.key); render();
        $("#api-key-out").scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (err) { msg.textContent = "สร้าง key ไม่สำเร็จ: " + err.message; }
      btn.textContent = "ขอ API key"; renderStatus();
    });
  }

  /* ---------------- reference tables (generated from the engine → always in sync) ---------------- */
  function renderReference() {
    const D = window.DATASETS;
    $("#api-vars").innerHTML = `<thead><tr><th>ds</th><th>ตัวแปร (vars)</th><th>ความหมาย</th><th>หน่วย</th></tr></thead><tbody>` +
      Object.keys(EN.VARS).map((ds) => EN.VARS[ds].map((v, i) => `<tr>${i === 0 ? `<td rowspan="${EN.VARS[ds].length}"><code>${ds}</code><small>${esc(D[ds].title)}</small></td>` : ""}
        <td><code>${esc(v.k)}</code></td><td>${esc(v.l)}${v.note ? `<small>${esc(v.note)}</small>` : ""}</td><td>${esc(v.u) || "–"}</td></tr>`).join("")).join("") + "</tbody>";
    $("#api-stats").innerHTML = EN.STATS.map(([k, l]) => `<code>${k}</code> ${esc(l)}`).join(" · ");
    $("#api-combine").innerHTML = EN.COMBINE.map(([k, l]) => `<code>${k}</code> ${esc(l)}`).join(" · ");
    $("#api-regions").innerHTML = EN.REGIONS.map((r) => `<code>${esc(r)}</code>`).join(" ");
  }
  const EXAMPLE = { ds: "tmd", regions: "ภาคเหนือ", from: "2026-03-01", to: "2026-11-30", grain: "month", group: "province", combine: "median", vars: "MaxTemperature:mean:max,MinTemperature:min" };

  function render() {
    $("#api-base").textContent = base();
    renderStatus(); renderKey();
    codeBox($("#api-example"), EXAMPLE, "ตัวอย่าง: อุณหภูมิรายเดือนของจังหวัดภาคเหนือ รวมหลายสถานีด้วยค่ามัธยฐาน");
  }

  window.APIUI = {
    snippets, codeBox, getKey,
    init() { if (!$("#view-api")) return; renderReference(); bindForm(); checkStatus().then(() => { if ($("#view-api").classList.contains("active")) render(); }); },
    render
  };
})();

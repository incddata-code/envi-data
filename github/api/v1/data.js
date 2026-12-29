/* GET /api/v1/data — the same custom table as the website's "สร้างตารางข้อมูล"
 *   ?ds=tmd&regions=ภาคเหนือ&from=2026-03-01&to=2026-11-30&grain=month&group=province&combine=median
 *   &vars=MaxTemperature:mean:max,MinTemperature:min&format=json|csv   (+ key=… or header X-API-Key)
 */
"use strict";
const L = require("../_lib/envi.js");
const { EN } = L;

module.exports = L.handler(["GET"], async (req, res) => {
  const auth = L.authenticate(req);
  const p = L.getParams(req);
  const info = L.dataset(p.ds || (p.q && safeDs(p.q)));
  const ds = Object.keys(L.D).find((k) => L.D[k] === info);
  const rows = await L.getRows(ds);
  const { q, all, warnings, coverage } = L.buildQuery(p, rows);
  const res0 = EN.compute(rows, EN.VARS[ds], q);
  const { fields, records } = EN.apiTable(res0);
  if (records.length > L.MAX_ROWS)
    throw L.httpError(413, "too_many_rows", `ผลลัพธ์ ${records.length.toLocaleString()} แถว เกินขีดจำกัด ${L.MAX_ROWS.toLocaleString()} แถวต่อครั้ง · ลองแบ่งช่วงวันที่ หรือใช้ grain ที่หยาบขึ้น`);
  const desc = EN.describe(q, all, res0.cols);

  const format = (p.format || "json").toLowerCase();
  if (!["json", "csv"].includes(format)) throw L.httpError(400, "invalid_format", "format ต้องเป็น json หรือ csv");

  // record the request in the same log as website downloads (waits at most 4 s)
  await L.log({
    email: auth.user.email, organization: auth.user.organization, organization_type: auth.user.organization_type,
    purpose: auth.user.purpose, purpose_detail: "เรียกผ่าน API",
    datasets: `${info.file} [API ${format}: ${desc}]`, date_from: q.from, date_to: q.to,
    accepted_dictionary: "ตามเงื่อนไขการขอ API key", accepted_source: "ตามเงื่อนไขการขอ API key"
  });

  res.setHeader("X-EnviData-Rows", String(records.length));
  res.setHeader("X-EnviData-Auth", auth.mode);
  const cache = "private, max-age=60";
  if (format === "csv") {
    const th = (p.header || "").toLowerCase() === "th";
    const head = fields.map((f) => th ? f.label : f.key);
    const body = L.toCSV(head, records.map((r) => fields.map((f) => r[f.key])));
    return L.send(res, 200, (th || p.bom === "1" ? "\ufeff" : "") + body,
      { type: "text/csv; charset=utf-8", cache, filename: `EnviData_${info.file}_${q.grain}_${q.from}_${q.to}.csv` });
  }
  L.send(res, 200, {
    ok: true,
    dataset: { key: ds, title: info.title, agency: info.agency, source_file: info.file, coverage },
    query: { ds, from: q.from, to: q.to, grain: q.grain, group: q.group, combine: q.group === "station" ? null : q.combine,
      vars: q.vars, n_stations: q.stations.length, stations: q.stations },
    description: desc,
    warnings,
    fields,
    count: records.length,
    records,
    citation: L.citation(info, desc),
    disclaimer: "ข้อมูลสิ่งแวดล้อมนี้ เป็นการรวบรวมข้อมูลจากหน่วยงานต่างๆ ที่เกี่ยวข้อง ผู้ใช้งานต้องทำความเข้าใจก่อนนำข้อมูลไปใช้งานทุกครั้ง",
    generated_at: new Date().toISOString(),
    auth: auth.mode
  }, { cache });
});

function safeDs(q) { try { return JSON.parse(q).ds; } catch (_) { return ""; } }

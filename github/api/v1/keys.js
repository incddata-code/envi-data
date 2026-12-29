/* POST /api/v1/keys — self-service API key (same details as the website download form)
 * body: { email, organization, organization_type, purpose, purpose_detail, accepted_dictionary:true, accepted_source:true }
 */
"use strict";
const L = require("../_lib/envi.js");

const ORG_TYPES = ["หน่วยงานภาครัฐ", "สถาบันการศึกษา", "ภาคเอกชน", "องค์กรไม่แสวงหากำไร", "สื่อมวลชน", "ประชาชนทั่วไป"];

module.exports = L.handler(["POST"], async (req, res) => {
  if (!L.SECRET) throw L.httpError(503, "keys_not_configured", "ผู้ดูแลระบบยังไม่ได้เปิดระบบ API key (ยังไม่ได้ตั้งค่า ENVIDATA_API_SECRET) · ขณะนี้เรียกข้อมูลได้โดยไม่ต้องใช้ key");
  let b;
  try { b = await L.readBody(req); } catch (_) { throw L.httpError(400, "invalid_body", "ข้อมูลที่ส่งต้องเป็น JSON"); }
  const s = (k) => String(b[k] == null ? "" : b[k]).trim().slice(0, 300);
  const u = { email: s("email").toLowerCase(), organization: s("organization"), organization_type: s("organization_type"), purpose: s("purpose"), purpose_detail: s("purpose_detail") };
  const bad = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(u.email)) bad.push("email");
  if (!u.organization) bad.push("organization");
  if (!ORG_TYPES.includes(u.organization_type)) bad.push("organization_type");
  if (!u.purpose) bad.push("purpose");
  if (u.purpose_detail.length < 10) bad.push("purpose_detail");
  if (b.accepted_dictionary !== true || b.accepted_source !== true) bad.push("accepted_dictionary/accepted_source");
  if (bad.length) throw L.httpError(400, "invalid_fields", `กรุณากรอกข้อมูลให้ครบถ้วน: ${bad.join(", ")}`, { fields: bad, organization_types: ORG_TYPES });

  const key = L.issueKey(u);
  await L.log(Object.assign({}, u, { datasets: "ขอ API key", date_from: "", date_to: "", accepted_dictionary: "ยอมรับ", accepted_source: "ยอมรับ" }));
  L.send(res, 201, {
    ok: true, key,
    usage: "ส่ง key ใน header X-API-Key (แนะนำ) หรือพารามิเตอร์ ?key= ทุกครั้งที่เรียก /api/v1/data",
    note: "เก็บ key นี้ไว้เป็นความลับ · key ผูกกับอีเมลและหน่วยงานที่ลงทะเบียน และการเรียกข้อมูลทุกครั้งจะถูกบันทึก"
  });
});

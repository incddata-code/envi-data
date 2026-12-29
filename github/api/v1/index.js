/* GET /api/v1 — what the API offers */
"use strict";
const L = require("../_lib/envi.js");

module.exports = L.handler(["GET"], async (req, res) => {
  const b = L.baseUrl(req) + "/api/v1";
  L.send(res, 200, {
    ok: true, name: "EnviData API", version: L.VERSION,
    auth: L.SECRET ? "ต้องใช้ API key สำหรับ /data (header X-API-Key หรือ ?key=)" : "open mode — ยังไม่ได้ตั้งค่า ENVIDATA_API_SECRET จึงไม่ต้องใช้ key",
    docs: L.baseUrl(req) + "/#api",
    endpoints: [
      { method: "GET", path: `${b}/datasets`, auth: false, description: "รายการชุดข้อมูล ตัวแปร ค่าสถิติ และช่วงวันที่ที่มีข้อมูล" },
      { method: "GET", path: `${b}/stations?ds=tmd`, auth: false, description: "รายชื่อสถานี จังหวัด ภาค พิกัด" },
      { method: "GET", path: `${b}/data?ds=tmd&regions=ภาคเหนือ&grain=month&group=province&combine=median&vars=MaxTemperature:mean:max`, auth: true, description: "ตารางข้อมูลแบบกำหนดเอง (เหมือนหน้าสร้างตารางข้อมูล) · format=json|csv" },
      { method: "POST", path: `${b}/keys`, auth: false, description: "ขอ API key" }
    ]
  }, { cache: "public, max-age=300" });
});

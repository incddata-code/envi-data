/**
 * Google Apps Script — บันทึกคำขอดาวน์โหลดข้อมูลลง Google Sheet
 *
 * วิธีติดตั้ง
 * 1. สร้าง Google Sheet ใหม่ (เช่น "EnviData_download_log")
 * 2. Extensions > Apps Script > วางโค้ดนี้ > Save
 * 3. Deploy > New deployment > Web app
 *      Execute as: Me   |   Who has access: Anyone
 * 4. คัดลอก Web app URL ไปใส่ใน assets/config.js -> logEndpoint
 */
const SHEET_NAME = 'download_log';
const HEADERS = ['timestamp', 'email', 'organization', 'organization_type', 'purpose', 'purpose_detail',
                 'datasets', 'date_from', 'date_to', 'accepted_dictionary', 'accepted_source'];

function doPost(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) { sh = ss.insertSheet(SHEET_NAME); sh.appendRow(HEADERS); }
  const d = JSON.parse(e.postData.contents || '{}');
  sh.appendRow(HEADERS.map(h => d[h] !== undefined ? d[h] : ''));
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Google Apps Script — บันทึกคำขอดาวน์โหลดข้อมูล / การใช้ API ลง Google Sheet
 *
 * การเก็บข้อมูล: เก็บไว้ไม่เกิน KEEP_DAYS วัน (60 วัน)
 *   - ทุกครั้งที่มีการบันทึกแถวใหม่ ระบบจะลบแถวที่เก่ากว่า 60 วันออก
 *   - ถ้าไม่มีการบันทึกใหม่ จะไม่มีการลบใด ๆ (ไม่มีตัวตั้งเวลา) แม้ข้อมูลจะเก่าแล้วก็ตาม
 *   - แถวที่อ่านวันที่ในคอลัมน์ timestamp ไม่ได้ จะไม่ถูกลบ
 *
 * วิธีติดตั้ง (ครั้งแรก)
 * 1. สร้าง Google Sheet ใหม่ (เช่น "EnviData_download_log")
 * 2. Extensions > Apps Script > วางโค้ดนี้ > Save
 * 3. Deploy > New deployment > Web app
 *      Execute as: Me   |   Who has access: Anyone
 * 4. คัดลอก Web app URL ไปใส่ใน assets/config.js -> logEndpoint
 *
 * วิธีอัปเดตโค้ด (ติดตั้งไว้แล้ว) — URL เดิมใช้ต่อได้
 *   วางโค้ดใหม่ > Save > Deploy > Manage deployments > ✏️ (Edit) > Version: New version > Deploy
 *   (อย่ากด New deployment เพราะจะได้ URL ใหม่)
 */
const SHEET_NAME = 'download_log';
const KEEP_DAYS = 60;
const HEADERS = ['timestamp', 'email', 'organization', 'organization_type', 'purpose', 'purpose_detail',
                 'datasets', 'date_from', 'date_to', 'accepted_dictionary', 'accepted_source'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);                       // website and API may write at the same moment
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(SHEET_NAME);
    if (!sh) { sh = ss.insertSheet(SHEET_NAME); sh.appendRow(HEADERS); }
    const d = JSON.parse(e.postData.contents || '{}');
    sh.appendRow(HEADERS.map(h => d[h] !== undefined ? d[h] : ''));
    let removed = 0;
    try { removed = removeOldRows_(sh); } catch (err) { console.warn('cleanup failed: ' + err); }   // never lose the new row
    return json_({ ok: true, removed: removed });
  } finally {
    lock.releaseLock();
  }
}

/* delete rows whose timestamp is older than KEEP_DAYS days; returns how many were removed */
function removeOldRows_(sh) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const col = HEADERS.indexOf('timestamp') + 1;
  const ts = sh.getRange(2, col, last - 1, 1).getValues().map(r => toTime_(r[0]));
  const old = ts.map(t => t !== null && t < cutoff);
  const n = old.filter(Boolean).length;
  if (!n) return 0;
  // usual case: rows are in time order, so the old rows are one block at the top → one delete
  const lead = old.indexOf(false) === -1 ? old.length : old.indexOf(false);
  if (lead === n) { sh.deleteRows(2, n); return n; }
  // rows out of order (e.g. edited by hand): delete from the bottom up, joining neighbouring rows
  for (let i = old.length - 1; i >= 0; i--) {
    if (!old[i]) continue;
    let j = i; while (j > 0 && old[j - 1]) j--;
    sh.deleteRows(j + 2, i - j + 1);
    i = j;
  }
  return n;
}

/* timestamp cell → milliseconds; Sheets may store it as a Date or as the ISO text that was sent */
function toTime_(v) {
  if (v instanceof Date) return isNaN(v) ? null : v.getTime();
  if (v === '' || v === null) return null;
  const t = new Date(String(v)).getTime();
  return isNaN(t) ? null : t;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

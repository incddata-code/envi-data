/* =========================================================
 * ตั้งค่าแหล่งข้อมูล
 * ---------------------------------------------------------
 * ใส่ลิงก์ CSV ของ Google Sheet แต่ละไฟล์ (File > Share > Publish to web
 * > เลือกชีต > Comma-separated values (.csv)) เช่น
 *   https://docs.google.com/spreadsheets/d/e/XXXX/pub?gid=0&single=true&output=csv
 * ถ้าเว้นว่าง ระบบจะใช้ "ข้อมูลตัวอย่าง" จาก assets/sample-data.js
 *
 * logEndpoint: URL ของ Google Apps Script Web App สำหรับบันทึกคำขอดาวน์โหลด
 * (ดูโค้ดตัวอย่างใน apps_script/download_log.gs) ถ้าเว้นว่างจะบันทึกไว้ในเบราว์เซอร์เท่านั้น
 * ========================================================= */
window.CONFIG = {
  sources: {
    tmd: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSGZNby8seUnVOuwfSo_rrNn4LZ5mm9p6HpcXVDWIXtwFuo9lBdeOO75QUss7HgLv9_fbvasjkXILOD/pub?gid=0&single=true&output=csv",   // WeatherToday_APITMD
    air: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSvOeQUYCylOdC_O1qTCFovK1bdKelQrGQwyDn9up_B4hXg51xPkCULPVnQtwdSBLieynWQcKEVtOpV/pub?gid=1954508415&single=true&output=csv",   // Air4Thai
    pcd: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQhoGVor7MhNzW0JMlTDjCtwyYQIzgiYar_OaPLLgjD_eghOHBor4-WHfjLbgOg0jSGmeVN3mhlBfva/pub?gid=708525560&single=true&output=csv",   // WQI_iwis_stations__daily_summaries
    mwa: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQXx5-KO-gUJbe64ASWkSbXyA4fyN5dNqyWbkNwjLArHnNQ4EtJWVKUJ2tDg485Ltm3JKXiFy1TqFLJ/pub?gid=2065701805&single=true&output=csv"    // WatersupplyQuality_mwa_daily
  },
  // จำนวนวันย้อนหลังที่แสดงบนแดชบอร์ด (การดาวน์โหลดยังได้ข้อมูลทั้งหมด)
  dashboardDays: 90,
  // ลำดับวันที่ในชีต: "auto" = ตรวจอัตโนมัติ | "mdy" = เดือน/วัน/ปี (locale US) | "dmy" = วัน/เดือน/ปี
  dateOrder: "auto",
  logEndpoint: "https://script.google.com/macros/s/AKfycbzBWBuWANaWSBYKVK7Hmpj2DUbIekl_9e92dMzxwU_7AqvaPUlOR2tgr7y9gAfTqXGX/exec"
};

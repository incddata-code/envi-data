/* GET /api/v1/stations?ds=pcd[&regions=…][&provinces=…][&format=csv] — station list (no key needed) */
"use strict";
const L = require("../_lib/envi.js");
const { EN } = L;

module.exports = L.handler(["GET"], async (req, res) => {
  const p = L.getParams(req);
  L.dataset(p.ds);
  const rows = await L.getRows(p.ds);
  let st = EN.stationList(rows);
  if (p.regions) { const r = L.list(p.regions).map(EN.normRegion); st = st.filter((s) => r.includes(s.reg)); }
  if (p.provinces) { const r = L.list(p.provinces).map(EN.normProv); st = st.filter((s) => r.includes(s.prov)); }
  const out = st.map((s) => ({ station: s.name, province: s.prov, region: s.reg, lat: s.lat, lng: s.lng, first_date: s.first, last_date: s.last }));
  const cache = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";
  if ((p.format || "").toLowerCase() === "csv") {
    const head = ["station", "province", "region", "lat", "lng", "first_date", "last_date"];
    return L.send(res, 200, L.toCSV(head, out.map((o) => head.map((h) => o[h]))), { type: "text/csv; charset=utf-8", cache, filename: `EnviData_stations_${p.ds}.csv` });
  }
  L.send(res, 200, {
    ok: true, ds: p.ds, count: out.length,
    regions: EN.REGIONS.filter((g) => st.some((s) => s.reg === g)),
    provinces: EN.uniq(st.map((s) => s.prov)).sort((a, b) => a.localeCompare(b, "th")),
    stations: out
  }, { cache });
});

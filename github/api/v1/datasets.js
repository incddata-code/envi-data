/* GET /api/v1/datasets[?ds=tmd] — datasets, their variables, statistics and date coverage (no key needed) */
"use strict";
const L = require("../_lib/envi.js");
const { EN } = L;

module.exports = L.handler(["GET"], async (req, res) => {
  const p = L.getParams(req);
  if (p.ds) L.dataset(p.ds);
  const keys = p.ds ? [p.ds] : L.DS_KEYS;
  const datasets = await Promise.all(keys.map(async (ds) => {
    const info = L.D[ds];
    let rows = null, error = null;
    try { rows = await L.getRows(ds); } catch (e) { error = e.message; }
    const varCov = (v) => {
      if (!rows) return null;
      let a = "", b = "";
      rows.forEach((r) => { if (EN.val(r, v) != null) { if (!a || r._day < a) a = r._day; if (r._day > b) b = r._day; } });
      return a ? { from: a, to: b } : null;
    };
    const [a, b] = rows ? EN.dayRange(rows) : ["", ""];
    return {
      key: ds, title: info.title, agency: info.agency, source_file: info.file, frequency: info.frequency || null,
      coverage: rows ? { from: a, to: b } : null,
      n_stations: rows ? EN.stationList(rows).length : null,
      variables: EN.VARS[ds].map((v) => ({ key: v.k, label: v.l, unit: v.u, decimals: v.d, note: v.note || null, coverage: varCov(v) })),
      error
    };
  }));
  L.send(res, 200, {
    ok: true, version: L.VERSION,
    datasets,
    stats: EN.STATS.map(([k, l]) => ({ key: k, label: l })),
    grains: Object.entries(EN.GRAIN).map(([k, l]) => ({ key: k, label: "ราย" + l })),
    groups: Object.entries(EN.GROUP).map(([k, l]) => ({ key: k, label: l })),
    combine: EN.COMBINE.map(([k, l]) => ({ key: k, label: l })),
    regions: EN.REGIONS
  }, { cache: "public, max-age=60, s-maxage=300, stale-while-revalidate=600" });
});

/* =========================================================
 * ข้อมูลตัวอย่าง (SAMPLE) — สร้างขึ้นเพื่อแสดงหน้าตาแดชบอร์ดเท่านั้น
 * โครงสร้างคอลัมน์เหมือน Google Sheet จริงทุกประการ
 * เมื่อใส่ลิงก์ CSV ใน config.js ระบบจะใช้ข้อมูลจริงแทน
 * ========================================================= */
(function () {
  let seed = 20261124;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const noise = (a) => (rnd() * 2 - 1) * a;
  const r = (v, d) => (v == null ? "" : String(+v.toFixed(d)));
  const pad = (n) => String(n).padStart(2, "0");
  const dmy = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const DAYS = 30;
  const end = new Date(2026, 10, 23); // 23 Nov 2026
  const days = [];
  for (let i = DAYS - 1; i >= 0; i--) { const d = new Date(end); d.setDate(end.getDate() - i); days.push(d); }

  /* ---------- TMD ---------- */
  // [thai, eng, province, lat, lon, baseMin, baseMax, rainProb]
  const tmdStations = [
    ["เกาะลันตา", "KO LANTA", "กระบี่", 7.54267, 99.04953, 24.5, 32.5, .45],
    ["กระบี่", "KRABI", "กระบี่", 8.10361, 98.97528, 23.5, 32.8, .45],
    ["ภูเก็ต", "PHUKET", "ภูเก็ต", 7.88917, 98.39806, 24.8, 32.0, .5],
    ["สงขลา", "SONGKHLA", "สงขลา", 7.18333, 100.61667, 24.6, 30.2, .65],
    ["หัวหิน", "HUA HIN", "ประจวบคีรีขันธ์", 12.58611, 99.96306, 23.2, 31.0, .25],
    ["กรุงเทพมหานคร", "BANGKOK METROPOLIS", "กรุงเทพมหานคร", 13.72694, 100.56028, 24.0, 32.6, .15],
    ["ชลบุรี", "CHON BURI", "ชลบุรี", 13.36667, 100.98333, 23.6, 32.0, .15],
    ["นครสวรรค์", "NAKHON SAWAN", "นครสวรรค์", 15.8, 100.16667, 21.5, 32.4, .08],
    ["นครราชสีมา", "NAKHON RATCHASIMA", "นครราชสีมา", 14.97, 102.08, 20.2, 30.6, .08],
    ["ขอนแก่น", "KHON KAEN", "ขอนแก่น", 16.46, 102.79, 19.6, 30.8, .05],
    ["อุบลราชธานี", "UBON RATCHATHANI", "อุบลราชธานี", 15.25, 104.87, 20.0, 31.0, .06],
    ["เชียงใหม่", "CHIANG MAI", "เชียงใหม่", 18.77167, 98.96278, 18.2, 30.4, .05],
    ["แม่ฮ่องสอน", "MAE HONG SON", "แม่ฮ่องสอน", 19.29897, 97.97578, 17.1, 31.0, .05],
    ["แม่สะเรียง", "MAE SARIANG", "แม่ฮ่องสอน", 18.16667, 97.93333, 15.5, 31.8, .05],
    ["เชียงราย", "CHIANG RAI", "เชียงราย", 19.96139, 99.88139, 16.4, 29.6, .05],
    ["เชียงราย สกษ.", "CHAING RAI AGROMET.", "เชียงราย", 19.87083, 99.78278, 15.9, 29.8, .05],
    ["พะเยา", "PHAYAO", "พะเยา", 19.13333, 99.9, 17.6, 30.2, .05],
    ["ดอยอ่างขาง", "DOI ANG KANG", "เชียงใหม่", 19.93139, 99.04833, 11.8, 22.6, .05]
  ];
  const tmd = [];
  tmdStations.forEach((s) => {
    let prevMax = null, prevMin = null;
    days.forEach((d, i) => {
      const cool = -2.4 * (i / DAYS) + Math.sin(i / 4) * 0.9; // cooling trend into cool season
      const mn = s[5] + cool + noise(0.9);
      const mx = s[6] + cool * 0.5 + noise(1.1);
      const rain = rnd() < s[7] ? Math.round(rnd() ** 2 * 60 * 10) / 10 : 0;
      const row = {
        StationNameThai: s[0], StationNameEnglish: s[1], Province: s[2], Latitude: s[3], Longitude: s[4],
        DateTime: dmy(d) + " 07:00",
        MeanSeaLevelPressure: r(1011 + (i / DAYS) * 3 + noise(1.5) + (s[3] > 15 ? 1 : 0), 2),
        Temperature: r(mn + 0.4 + noise(0.3), 1),
        MaxTemperature: r(mx, 1),
        DifferentFromMaxTemperature: prevMax == null ? "0" : r(mx - prevMax, 1),
        MinTemperature: rnd() < 0.03 ? "" : r(mn, 1),
        DifferentFromMinTemperature: prevMin == null ? "0" : r(mn - prevMin, 1),
        RelativeHumidity: String(Math.round(Math.min(100, 78 + noise(14) + (rain > 0 ? 8 : 0)))),
        WindDirection: rnd() < .4 ? "0" : String(Math.round(rnd() * 36) * 10),
        WindSpeed: rnd() < .4 ? "0" : r(2 + rnd() * 12, 1),
        Rainfall: r(rain, 1)
      };
      if (row.WindDirection === "0") row.WindSpeed = "0";
      prevMax = mx; prevMin = mn;
      tmd.push(row);
    });
  });

  /* ---------- PCD ---------- */
  // [uuid, code, name, prov, region, basin, source, lat, lng, params{base}]
  const pcdStations = [
    ["0134a8ee-fd38-4bbe-964c-d4fa77497011", "243", "สถานี ราชบุรี", "ราชบุรี", "ภาคตะวันตก", "ลุ่มน้ำแม่กลอง", "แม่น้ำแม่กลอง", 13.5594, 99.817, { ec: 470, temp: 30.5, salinity: 0.2 }],
    ["0a718e1a-b518-464e-aed2-78911dbeeb1a", "322", "สะพานโยทะกา", "นครนายก", "ภาคกลาง", "", "แม่น้ำนครนายก", 13.97495529, 101.1430785, { do: 1.6, ph: 7.1, ec: 240, temp: 29.8, salinity: 0.11 }],
    ["0bc576fa-5921-41a9-b27d-fc935080e9bc", "115", "สถานี สองพี่น้อง", "สุพรรณบุรี", "ภาคกลาง", "ลุ่มน้ำท่าจีน", "แม่น้ำท่าจีน", 14.1713, 100.1157, { do: 8.6, temp: 28.8 }],
    ["1053f136-6f94-4482-ad29-64755569194e", "146", "นครนายก", "นครนายก", "ภาคกลาง", "ลุ่มน้ำบางปะกง", "แม่น้ำนครนายก", 14.2008, 101.2164, { do: 7.4, temp: 28.9 }],
    ["12d75632-b1e9-4d2d-a810-771ac3a180dc", "225", "สถานี ยโสธร", "ยโสธร", "ภาคตะวันออกเฉียงเหนือ", "ลุ่มน้ำชี", "แม่น้ำชี", 15.8004, 104.1339, { ec: 7, temp: 28.2, salinity: 0.01 }],
    ["221fe902-54fa-41a1-8902-544c08597b2e", "324", "สคพ.8 สถานีดับเพลิงเทศบาลเมืองเพชรบุรี - เพชรบุรี", "เพชรบุรี", "ภาคตะวันตก", "", "แม่น้ำเพชรบุรี", 13.103602, 99.948055, { do: 5.4, ec: 500, temp: 33.5, salinity: 0.21 }],
    ["2699784a-de37-4d2a-835f-03cebb5a5a64", "242", "ท่ามะกา", "กาญจนบุรี", "ภาคตะวันตก", "ลุ่มน้ำแม่กลอง", "แม่น้ำแม่กลอง", 13.9069, 99.7624, { do: 7.3, temp: 25.5 }],
    ["sample-0001", "S01", "สถานี นนทบุรี (ตัวอย่าง)", "นนทบุรี", "ภาคกลาง", "ลุ่มน้ำเจ้าพระยา", "แม่น้ำเจ้าพระยา", 13.8591, 100.4983, { do: 3.4, ph: 7.2, ec: 310, temp: 30.1, tur: 38, bod: 2.6, cod: 18, nh4n: 0.42 }],
    ["sample-0002", "S02", "สถานี ชัยนาท (ตัวอย่าง)", "ชัยนาท", "ภาคกลาง", "ลุ่มน้ำเจ้าพระยา", "แม่น้ำเจ้าพระยา", 15.1851, 100.1251, { do: 6.2, ph: 7.4, ec: 260, temp: 29.4, tur: 55 }],
    ["sample-0003", "S03", "สถานี พิษณุโลก (ตัวอย่าง)", "พิษณุโลก", "ภาคเหนือ", "ลุ่มน้ำน่าน", "แม่น้ำน่าน", 16.8211, 100.2659, { do: 6.8, ph: 7.6, ec: 220, temp: 28.0, tur: 42 }],
    ["sample-0004", "S04", "สถานี อุบลราชธานี (ตัวอย่าง)", "อุบลราชธานี", "ภาคตะวันออกเฉียงเหนือ", "ลุ่มน้ำมูล", "แม่น้ำมูล", 15.2287, 104.8564, { do: 4.6, ph: 7.0, ec: 120, temp: 28.6 }]
  ];
  const doLevel = (v) => v == null ? "No Data" : v >= 6 ? "ดี" : v >= 4 ? "พอใช้" : v >= 2 ? "เสื่อมโทรม" : "เสื่อมโทรมมาก";
  const crit = {
    ph: (v) => v < 5 || v > 9, ec: (v) => v > 500, temp: (v) => v > 33 || v < 25, salinity: (v) => v > 0.5,
    tur: (v) => v > 100, bod: (v) => v > 4, cod: (v) => v > 30, nh4n: (v) => v > 0.5
  };
  const scale = { do: 0.9, ph: 0.15, ec: 0.06, temp: 0.03, salinity: 0.08, tur: 0.3, bod: 0.25, cod: 0.2, nh4n: 0.3 };
  const pcd = [];
  pcdStations.forEach((s) => {
    const p = s[9];
    days.forEach((d, i) => {
      const prev = new Date(d); prev.setDate(d.getDate() - 1);
      const cnt = rnd() < 0.05 ? Math.floor(rnd() * 30) : 44 + Math.floor(rnd() * 5);
      const row = {
        summary_date: dmy(d), STATION_UUID: s[0], station_code: s[1], station_name: s[2], province_name: s[3], region_name: s[4],
        main_basin_name: s[5], water_source_name: s[6], lat: s[7], lng: s[8], record_count: cnt,
        time_range: `${ymd(prev)} 08:00 to ${ymd(d)} 08:00`, can_summarize: "TRUE", raw_data_count: cnt
      };
      ["do", "ph", "ec", "temp", "salinity", "tur", "bod", "cod", "nh4n"].forEach((k) => {
        let v = null;
        if (p[k] != null) {
          const wave = Math.sin((i + s[1].length * 3) / 5);
          v = k === "temp" ? p[k] - (i / DAYS) * 1.5 + noise(0.6)
            : k === "ph" ? p[k] + noise(scale.ph)
            : Math.max(0, p[k] * (1 + wave * scale[k] * 0.6 + noise(scale[k] * 0.5)));
          if (k === "do") v = Math.max(0.2, p[k] + wave * scale.do + noise(scale.do * 0.6));
        }
        const dec = k === "ec" ? 2 : 2;
        row[`avg_${k}_value`] = v == null ? "" : r(v, dec);
        row[`avg_${k}_level`] = v == null ? "No Data" : k === "do" ? doLevel(+r(v, 2)) : (crit[k](v) ? "Critical" : "Normal");
      });
      row.reason = ""; row.fetched_at = dmy(new Date(2026, 10, 24)) + " 06:00";
      pcd.push(row);
    });
  });

  /* ---------- MWA ---------- */
  const mwaStations = [
    ["SP07", "โรงงานผลิตน้ำสามเสน 1", "Samsen Distribution 1", 13.773751, 100.5303, { tur: 0.18, cl: 1.15, ph: 7.15, ec: 245, sal: 0.12 }],
    ["SP08", "โรงงานผลิตน้ำสามเสน 2", "Samsen Distribution 2", 13.774175, 100.53128, { tur: 0.24, cl: 1.20, ph: 7.08, ec: 240, sal: 0.115 }],
    ["SP10", "โรงงานผลิตน้ำสามเสน 4", "Samsen Distribution 4", 13.77449, 100.52874, { tur: 0.16, cl: 1.16, ph: null, ec: 232, sal: 0.11 }]
  ];
  const mwa = [];
  days.forEach((d, i) => {
    const seasonal = Math.sin(i / 6);
    mwaStations.forEach((s) => {
      const b = s[5];
      mwa.push({
        date: dmy(d), stationCode: s[0], stationName: s[1], stationNameEn: s[2], latitude: s[3], longitude: s[4],
        turbidity_NTU: r(Math.max(0.05, b.tur * (1 + seasonal * 0.25 + noise(0.3))), 4),
        free_chlorine_mgL: r(b.cl + seasonal * 0.04 + noise(0.05), 4),
        pH: b.ph == null ? "" : r(b.ph + noise(0.07), 3),
        conductivity_uScm: r(b.ec + (i / DAYS) * 12 + noise(7), 2),
        salinity_gL: r(b.sal + noise(0.006), 4),
        chloride_mgL: String(10 + (rnd() < 0.15 ? 1 : 0)),
        n_hours_est: String(rnd() < 0.2 ? 6 + Math.floor(rnd() * 10) : 18 + Math.floor(rnd() * 7)),
        fetched_at: dmy(new Date(2026, 10, 24)) + " 06:00"
      });
    });
  });

  /* ---------- Air4Thai ---------- */
  // [id, nameTH, nameEN, areaTH, areaEN, lat, long, basePM25, params]
  const ALL = ["PM10", "O3", "CO", "NO2", "SO2"];
  const airStations = [
    ["02t", "มหาวิทยาลัยราชภัฏบ้านสมเด็จเจ้าพระยา", "Bansomdejchaopraya Rajabhat University", "แขวงหิรัญรูจี เขตธนบุรี, กรุงเทพฯ", "Hiran Ruchi, Khet Thon Buri, Bangkok", 13.732846, 100.487662, 22, []],
    ["03t", "ริมถนนทางหลวงหมายเลข 3902", "Highway NO.3902 km.13 +600", "ริมถนนกาญจนาภิเษก เขตบางขุนเทียน, กรุงเทพฯ", "Kanchanaphisek Rd, Bang Khun Thian, Bangkok", 13.636514, 100.414262, 27, []],
    ["05t", "กรมอุตุนิยมวิทยาบางนา", "Thai Meteorological Department", "แขวงบางนา เขตบางนา, กรุงเทพฯ", "Bang Na, Khet Bang Na, Bangkok", 13.666183, 100.605742, 24, []],
    ["08t", "ศูนย์ฟื้นฟูอาชีพคนพิการและทุพลภาพ", "Prabadang Rehabiltation Center", "ต.ทรงคนอง อ.พระประแดง, สมุทรปราการ", "Song Kanong, Phra Pradaeng, Samut Prakan", 13.664087, 100.543436, 31, []],
    ["100t", "สถานีอุตุนิยมวิทยาจันทบุรี", "Chanthaburi Meteorological Station", "ต.วัดใหม่ อ.เมือง, จันทบุรี", "Wat Mai Subdistrict, Mueang District, Chanthaburi", 12.6095704, 102.1040804, 11, ALL],
    ["101t", "ศาลากลางจังหวัดบุรีรัมย์", "Buriram City Hall", "ต.เสม็ด อ.เมือง, บุรีรัมย์", "Samed Subdistrict, Mueang District, Buriram", 14.945452, 103.105896, 19, ["PM10", "NO2"]],
    ["102t", "สนามกีฬากลางจังหวัดมุกดาหาร", "Mukdahan Provincial Stadium", "ต.มุกดาหาร อ.เมือง, มุกดาหาร", "Mukdaman Subdistrict, Mueang District, Mukdahan", 16.54257, 104.7192, 11, ["PM10", "SO2"]],
    ["103t", "สถานีตรวจอากาศหัวหิน สถานีอุตุนิยมวิทยาประจวบคีรีขันธ์", "Hua Hin Weather Station Prachuap Khiri Khan Meteorological Station", "ต.หัวหิน อ.หัวหิน, ประจวบคิรีขันธ์", "Hua Hin Subdistrict, Hua Hin District, Prachuap Khiri Khan", 12.577835, 99.953663, 17, ["PM10", "CO"]],
    ["104t", "โรงเรียนสิงห์บุรี", "SINGBURI SCHOOL", "ต.บางมัญ อ.เมือง, สิงห์บุรี", "Bang Man Subdistrict, Mueang District, Sing Buri", 14.8933874, 100.4130773, 22, ["O3", "CO", "NO2", "SO2"]],
    ["105t", "ศูนย์บริการสาธารณสุขเทศบาลเมืองนครนายก", "Nakhon Nayok Municipality Public Health Service Center", "ต.บ้านใหญ่ อ.เมือง, นครนายก", "Ban Yai Subdistrict, Mueang District, Nakhon Nayok", 14.20422, 101.21509, 19, ["O3", "CO", "NO2", "SO2"]],
    ["106t", "สวนสาธารณะหนองบึงกาฬ", "Nong Bueng Kan Park", "ต.บึงกาฬ อ.เมือง, จ.บึงกาฬ", "Mueang, Bueng Kan", 18.362008, 103.65977, 14, ["O3", "CO", "NO2"]],
    ["107t", "สวนสาธารณะแก่งดอนกลาง", "KAENG DON KLANG PARK", "ต.กาฬสินธุ์ อ.เมือง, กาฬสินธุ์", "Kalasin Subdistrict, Mueang Kalasin District, Kalasin", 16.4436, 103.513, 13, ["O3", "CO", "NO2", "SO2"]],
    ["108t", "สนามกีฬาเทศบาลเมืองชัยภูมิ", "Mueang Chaiyaphum Municipality Stadium", "ต.ในเมือง อ.เมืองชัยภูมิ, ชัยภูมิ", "Nai Mueang Subdistrict, Mueang Chaiyaphum District, Chaiyaphum", 15.81148, 102.02281, 17, ["O3", "CO", "NO2", "SO2"]],
    ["109t", "สวนสาธารณะพญาแถน", "Phaya Thaen Public Park", "ต.ในเมือง อ.เมือง, ยโสธร", "Mueang, Yasothon", 15.783861, 104.154639, 8, ["O3", "CO", "NO2", "SO2"]],
    ["110t", "สำนักงานเทศบาลเมืองอำนาจเจริญ", "Amnat Charoen Municipality", "ต.บุ่ง อ.เมือง, จ.อำนาจเจริญ", "Bung, Mueang, Amnat Charoen", 15.8758, 104.6223, 13, ["O3", "CO"]],
    ["S35", "ศาลากลางจังหวัดเชียงใหม่ (ตัวอย่าง)", "Chiang Mai City Hall (sample)", "ต.ช้างเผือก อ.เมือง, เชียงใหม่", "Chang Phueak, Mueang, Chiang Mai", 18.8403, 98.9696, 38, ALL],
    ["S36", "สถานีลำปาง (ตัวอย่าง)", "Lampang (sample)", "ต.สบตุ๋ย อ.เมือง, ลำปาง", "Sop Tui, Mueang, Lampang", 18.2789, 99.5072, 34, ALL],
    ["S37", "สถานีน่าน (ตัวอย่าง)", "Nan (sample)", "ต.ในเวียง อ.เมือง, น่าน", "Nai Wiang, Mueang, Nan", 18.7882, 100.7765, 30, ["PM10", "O3", "CO"]]
  ];
  const BP25 = [[0, 15, 0, 25], [15.1, 25, 26, 50], [25.1, 37.5, 51, 100], [37.6, 75, 101, 200], [75.1, 500, 201, 500]];
  const BP10 = [[0, 50, 0, 25], [51, 80, 26, 50], [81, 120, 51, 100], [121, 180, 101, 200], [181, 600, 201, 500]];
  const sub = (c, bp) => { for (const [cl, ch, il, ih] of bp) if (c <= ch) return Math.round(il + (Math.max(c, cl) - cl) * (ih - il) / (ch - cl)); return 500; };
  const air = [];
  airStations.forEach((s) => {
    days.forEach((d, i) => {
      const season = 0.75 + 0.6 * (i / DAYS);
      const pm25 = Math.max(3, s[7] * season * (1 + 0.25 * Math.sin(i / 3 + s[5]) + noise(0.18)));
      const has = (k) => s[8].includes(k);
      const pm10 = has("PM10") ? pm25 * (1.5 + noise(0.2)) : null;
      const row = {
        date: dmy(d), stationID: s[0], nameTH: s[1], nameEN: s[2], areaTH: s[3], areaEN: s[4], stationType: "GROUND",
        lat: s[5], long: s[6],
        AQI: String(Math.max(sub(pm25, BP25), pm10 ? sub(pm10, BP10) : 0)),
        PM25: r(pm25, 1), PM10: pm10 == null ? "" : r(pm10, 0),
        O3: has("O3") ? r(Math.max(3, 22 + noise(12)), 0) : "",
        CO: has("CO") ? r(Math.max(0.1, 0.3 + noise(0.2)), 1) : "",
        NO2: has("NO2") ? r(Math.max(1, 6 + noise(4)), 0) : "",
        SO2: has("SO2") ? r(Math.max(0, 1 + noise(1)), 0) : "",
        first_fetched: dmy(new Date(2026, 10, 25)) + " 10:00", last_updated: dmy(new Date(2026, 10, 25)) + " 10:00"
      };
      air.push(row);
    });
  });

  window.SAMPLE_DATA = { tmd, air, pcd, mwa };
})();

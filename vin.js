/* Jarnama.kg — offline VIN decoder (no network): checksum, country, maker, model year, where to check history.
   The same logic runs in the vin-check edge function before it asks NHTSA. */
{
const TR = {A:1,B:2,C:3,D:4,E:5,F:6,G:7,H:8,J:1,K:2,L:3,M:4,N:5,P:7,R:9,S:2,T:3,U:4,V:5,W:6,X:7,Y:8,Z:9};
const W8 = [8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
const YEARS = "ABCDEFGHJKLMNPRSTVWXY123456789";
const WMI = {
  "1HG":"Honda (США)","1HD":"Harley-Davidson","19X":"Honda (США)","2HG":"Honda (Канада)","5FN":"Honda (США)","JHM":"Honda (Япония)",
  "4T1":"Toyota (США)","4T3":"Toyota (США)","5TD":"Toyota (США)","5TF":"Toyota (США)","2T1":"Toyota (Канада)","2T3":"Toyota (Канада)","JTD":"Toyota (Япония)","JTE":"Toyota (Япония)","JTM":"Toyota (Япония)","JTN":"Toyota (Япония)","JTH":"Lexus (Япония)","JTJ":"Lexus (Япония)","2T2":"Lexus (Канада)","58A":"Lexus (США)",
  "JN1":"Nissan (Япония)","JN8":"Nissan (Япония)","1N4":"Nissan (США)","5N1":"Nissan (США)","JM1":"Mazda (Япония)","JM3":"Mazda (Япония)","JF1":"Subaru (Япония)","JF2":"Subaru (Япония)","4S3":"Subaru (США)","4S4":"Subaru (США)","JA3":"Mitsubishi (Япония)","JA4":"Mitsubishi (Япония)",
  "KMH":"Hyundai (Корея)","KM8":"Hyundai (Корея)","5NP":"Hyundai (США)","5NM":"Hyundai (США)","KNA":"Kia (Корея)","KND":"Kia (Корея)","KNM":"Renault Samsung (Корея)","5XY":"Kia (США)","KL1":"Chevrolet / Daewoo (Корея)","KLA":"Daewoo (Корея)","KPT":"SsangYong (Корея)","KMT":"Genesis (Корея)",
  "1G1":"Chevrolet (США)","1GC":"Chevrolet (США)","1GN":"Chevrolet (США)","3GN":"Chevrolet (Мексика)","1FA":"Ford (США)","1FM":"Ford (США)","1FT":"Ford (США)","1C4":"Chrysler / Jeep (США)","1J4":"Jeep (США)","5YJ":"Tesla (США)","7SA":"Tesla (США)",
  "WBA":"BMW (Германия)","WBS":"BMW M (Германия)","5UX":"BMW (США)","WDD":"Mercedes-Benz (Германия)","WDB":"Mercedes-Benz (Германия)","W1K":"Mercedes-Benz (Германия)","W1N":"Mercedes-Benz (Германия)","4JG":"Mercedes-Benz (США)","WVW":"Volkswagen (Германия)","WVG":"Volkswagen (Германия)","WAU":"Audi (Германия)","WP0":"Porsche (Германия)","WP1":"Porsche (Германия)",
  "LGX":"BYD (Китай)","LC0":"BYD (Китай)","LVV":"Chery (Китай)","LB3":"Geely (Китай)","L6T":"Geely (Китай)","LRW":"Tesla (Китай)","LFV":"FAW-Volkswagen (Китай)","LSV":"SAIC-Volkswagen (Китай)","LVH":"Dongfeng Honda (Китай)","LZW":"SAIC-GM-Wuling (Китай)","XTA":"LADA (Россия)","X7L":"Renault (Россия)"
};
function country(w){
  const a = w[0], b = w[1];
  if ("12345".includes(a)) return a === "2" ? "Канада" : a === "3" ? "Мексика" : "США";
  if (a === "J") return "Япония";
  if (a === "K") return "LMNPR".includes(b) ? "Южная Корея" : "Корея / Казахстан";
  if (a === "L") return "Китай";
  if (a === "W") return "Германия";
  if (a === "S") return "ABCDEFGHJKLM".includes(b) ? "Великобритания" : "Европа";
  if (a === "V") return "Франция / Испания / Австрия";
  if (a === "Y") return "Швеция / Финляндия";
  if (a === "Z") return "Италия";
  if (a === "X") return "Россия и СНГ";
  if (a === "T") return "Швейцария / Чехия / Венгрия";
  if (a === "9") return "Бразилия";
  if (a === "6") return "Австралия";
  return "—";
}
function decode(raw){
  const vin = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (vin.length !== 17) return { ok:false, vin, error:"VIN должен состоять из 17 символов" };
  if (/[IOQ]/.test(vin)) return { ok:false, vin, error:"В VIN не бывает букв I, O и Q — проверьте, не перепутаны ли они с 1 и 0" };
  let sum = 0; for (let i = 0; i < 17; i++) { const c = vin[i]; sum += (/\d/.test(c) ? +c : TR[c]) * W8[i]; }
  const ch = sum % 11 === 10 ? "X" : String(sum % 11);
  const wmi = vin.slice(0, 3), cn = country(wmi);
  const na = "12345".includes(vin[0]);
  const yi = YEARS.indexOf(vin[9]);
  let years = [];
  if (yi >= 0) { const now = new Date().getFullYear() + 1; years = [1980 + yi, 2010 + yi].filter(y => y <= now); if (na) years = /\d/.test(vin[6]) ? [1980 + yi] : [2010 + yi].filter(y => y <= now); }
  return { ok:true, vin, wmi, maker: WMI[wmi] || "", country: cn, northAmerica: na,
    checksumOk: vin[8] === ch, checksumMatters: na, year: years.length ? years[years.length - 1] : null, yearAlt: years.length > 1 ? years[0] : null,
    serial: vin.slice(11) };
}
function links(d){
  const v = d.vin, L = [];
  if (d.northAmerica || /США|Канада|Мексика/.test(d.maker)) {
    L.push(["NICB VINCheck — угон и «тотал» (бесплатно)", "https://www.nicb.org/vincheck"]);
    L.push(["NHTSA — отзывные кампании (бесплатно)", "https://www.nhtsa.gov/recalls?vin=" + v]);
    L.push(["bid.cars — фото с аукционов Copart / IAAI", "https://bid.cars/ru/search/results?search-type=typing&query=" + v]);
    L.push(["Carfax — полная история (платно)", "https://www.carfax.com/vehicle-history-reports/"]);
    L.push(["AutoCheck — полная история (платно)", "https://www.autocheck.com/"]);
  }
  if (d.country === "Южная Корея" || /Корея/.test(d.maker)) {
    L.push(["Carhistory (KIDI) — страховые случаи в Корее (платно)", "https://www.carhistory.or.kr/"]);
    L.push(["Encar — объявления и проверки в Корее", "https://www.encar.com/"]);
  }
  if (/Германия|Европа|Франция|Италия|Швеция|Великобритания/.test(d.country)) L.push(["carVertical — история по Европе (платно)", "https://www.carvertical.com/"]);
  if (d.country === "Япония") L.push(["Японские машины для внутреннего рынка проверяют по номеру кузова (frame), а не по VIN", "https://www.google.com/search?q=" + encodeURIComponent("проверка по номеру кузова японский аукцион")]);
  return L;
}
(typeof window !== "undefined" ? window : globalThis).VIN = { decode, links };
}

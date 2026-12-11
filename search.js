/* Jarnama search: one query, any language.
   A word typed in Russian, Kyrgyz or Uzbek (Cyrillic or Latin) is expanded into
   its spellings in the other scripts and its common synonyms, so "портер",
   "porter", "хендай", "hyundai", "батир", "kvartira" all find the same ads. */
(function(){
  "use strict";

  /* groups of words that mean the same thing; every word of a group finds all the others */
  const SYN = [
    /* brands and models people spell many ways */
    ["hyundai","хендай","хундай","хёндай","хюндай","хендэ","hundai","xyundai","xendai","хюндэ"],
    ["toyota","тойота","таёта","тоёта","toyta"],
    ["kia","киа","кия"],
    ["chevrolet","шевроле","шевролет","шеви","chevy","shevrole"],
    ["daewoo","дэу","деу","daewo","дэво"],
    ["lexus","лексус","leksus"],
    ["mercedes","мерседес","мерс","mers","mersedes","benz","бенц"],
    ["bmw","бмв","бэмвэ","bemve"],
    ["honda","хонда","xonda"],
    ["nissan","ниссан","нисан","nisan"],
    ["mazda","мазда"],
    ["mitsubishi","мицубиси","митсубиси","мицубиши","mitsubisi"],
    ["subaru","субару"],
    ["volkswagen","фольксваген","вольксваген","фолькс","vw","фв"],
    ["audi","ауди"],
    ["lada","лада","ваз","vaz","жигули","jiguli","жигуль"],
    ["kamaz","камаз"],
    ["gazel","газель","gazelle","газел"],
    ["porter","портер"],
    ["gentra","жентра","джентра","gentira"],
    ["nexia","нексия","neksiya","нексиа"],
    ["matiz","матиз"],
    ["spark","спарк"],
    ["cobalt","кобальт","kobalt"],
    ["malibu","малибу"],
    ["damas","дамас"],
    ["sonata","соната"],
    ["camry","камри","kamri"],
    ["prius","приус"],
    ["byd","бид","бйд"],
    ["chery","чери","черри"],
    ["geely","джили","жили"],
    ["haval","хавал","хавейл"],
    ["isuzu","исузу"],
    ["iphone","айфон","ayfon","aifon","iphon"],
    ["samsung","самсунг","samsun","самсун"],
    ["xiaomi","сяоми","ксиоми","редми","redmi","шаоми"],
    ["huawei","хуавей","хуавэй"],
    ["macbook","макбук","makbuk"],

    /* categories and everyday words: Russian / Kyrgyz / Uzbek */
    ["машина","автомобиль","авто","унаа","машине","mashina","avtomobil","avto"],
    ["грузовик","жүк","yuk","yuk mashina","gruzovik"],
    ["запчасть","запчасти","тетик","ehtiyot","zapchast","zapchas"],
    ["квартира","квартиру","батир","kvartira","xonadon","хонадон","batir"],
    ["дом","үй","уй","uy","hovli","ховли"],
    ["участок","жер","yer","uchastka","участка","участки"],
    ["аренда","снять","ижара","ijara","ijaraga","arenda"],
    ["продажа","продаю","продам","сатам","сатылат","sotiladi","sotaman","sotuv"],
    ["работа","вакансия","жумуш","ish","rabota","vakansiya"],
    ["телефон","телефоны","telefon","смартфон","smartfon"],
    ["ноутбук","noutbuk","laptop","ноут"],
    ["телевизор","televizor","тв"],
    ["холодильник","муздаткыч","muzlatkich","xolodilnik"],
    ["стиральная","кир жуугуч","kir yuvish","стиралка"],
    ["диван","divan"],
    ["мебель","эмерек","mebel"],
    ["одежда","кийим","kiyim"],
    ["обувь","бут кийим","poyabzal","ayoq kiyim"],
    ["детское","балдар","bolalar","детский"],
    ["коляска","kolyaska","араба"],
    ["корова","sigir","сигир"],
    ["баран","кой","qo'y","qoy","кочкор","qo'chqor","овца"],
    ["лошадь","ат","ot","жылкы"],
    ["собака","ит","it","kuchuk","щенок"],
    ["кошка","мышык","mushuk","котенок"],
    ["курица","тоок","tovuq"],
    ["ремонт","оңдоо","ta'mir","tamir","remont"],
    ["мастер","уста","usta","master"],
    ["новый","новая","жаңы","yangi","jangy"],
    ["бу","б/у","колдонулган","ishlatilgan"]
  ];


  function norm(s){ return String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[ʻʼ`’‘]/g, "'").trim(); }

  /* Cyrillic (ru + kg + uz) → Latin */
  const C2L = {а:"a",б:"b",в:"v",г:"g",ғ:"g",д:"d",е:"e",ж:"j",з:"z",и:"i",й:"y",к:"k",қ:"q",л:"l",м:"m",н:"n",ң:"n",о:"o",ө:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ү:"u",ў:"o",ф:"f",х:"h",ҳ:"h",ц:"ts",ч:"ch",ш:"sh",щ:"sh",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya"};
  const toLat = w => [...w].map(c => C2L[c] ?? c).join("");
  /* a second Latin form: х→x/kh, ж→zh (Uzbek writes x, Russian transliteration kh/zh) */
  const toLat2 = w => toLat(w.replace(/х/g, "x").replace(/ж/g, "zh"));

  /* Latin → Cyrillic (handles Uzbek o' g' sh ch and English-style spellings) */
  const L2C = [["o'","о"],["g'","г"],["sh","ш"],["ch","ч"],["zh","ж"],["kh","х"],["ts","ц"],["ya","я"],["yu","ю"],["yo","е"],["ye","е"],
    ["a","а"],["b","б"],["c","к"],["d","д"],["e","е"],["f","ф"],["g","г"],["h","х"],["i","и"],["j","ж"],["k","к"],["l","л"],["m","м"],["n","н"],["o","о"],["p","п"],["q","к"],["r","р"],["s","с"],["t","т"],["u","у"],["v","в"],["w","в"],["x","х"],["y","й"],["z","з"]];
  function toCyr(w){
    let out = "", i = 0;
    while (i < w.length) {
      const hit = L2C.find(([l]) => w.startsWith(l, i));
      if (hit) { out += hit[1]; i += hit[0].length; } else { out += w[i]; i++; }
    }
    return out;
  }

  /* cut common endings so "квартиры", "квартиру", "kvartiralar" all hit "квартир" */
  const END = /(lari|lar|ler|dar|der|tar|ter|ни|ны|лар|лер|дар|дер|тар|тер|ами|ями|ов|ев|ей|ой|ая|ое|ые|ий|ый|ую|ю|у|ы|и|а|я|е|ь)$/;
  function stem(w){
    if (w.length < 5) return w;
    const s = w.replace(END, "");
    return s.length >= 4 ? s : w;
  }

  const IDX = new Map();
  SYN.forEach((g, i) => g.forEach(w => { const k = norm(w); if (!IDX.has(k)) IDX.set(k, i); }));
  SYN.forEach((g, i) => g.forEach(w => { const k = stem(norm(w)); if (!IDX.has(k)) IDX.set(k, i); }));

  /* words that name a whole section also find every ad in it */
  const CATOF = { "машина":"auto","грузовик":"auto","запчасть":"parts","квартира":"realty","дом":"realty","участок":"realty","аренда":"realty","работа":"jobs","телефон":"electronics","ноутбук":"electronics","телевизор":"electronics","холодильник":"home","стиральная":"home","диван":"home","мебель":"home","одежда":"clothes","обувь":"clothes","детское":"kids","коляска":"kids","корова":"animals","баран":"animals","лошадь":"animals","собака":"animals","кошка":"animals","курица":"animals","ремонт":"services","мастер":"services" };  const SYNW = new Set(SYN.flat().map(norm));
  const isCyr = w => /[а-яөүңғқҳў]/.test(w), isLat = w => /[a-z]/.test(w);

  /* one word → its search variants (short list, most specific first) */
  function variants(word){
    const w = norm(word).replace(/[^a-zа-яөүңғқҳў0-9'\-\/ ]/g, "");
    if (!w) return [];
    const set = new Set([w]);
    const g = IDX.get(w) ?? IDX.get(stem(w));
    if (g !== undefined) SYN[g].forEach(x => set.add(norm(x)));
    for (const x of [...set]) {
      if (isCyr(x)) { set.add(toLat(x)); set.add(toLat2(x)); }
      else if (isLat(x)) set.add(toCyr(x));
    }
    const out = new Set();
    for (const x of set) { const y = x.replace(/'/g, ""); const st = stem(y), s = SYNW.has(x) || SYNW.has(y) ? (st.length >= 5 ? st : y) : y.length < 6 ? y : st; if (s.length >= 2) out.add(s); }
    const res = [...out].slice(0, 14); if (g !== undefined && CATOF[SYN[g][0]]) res.cat = CATOF[SYN[g][0]]; return res;
  }

  /* whole query → list of words, each a list of variants (AND between words, OR inside) */
  function expand(q){
    const words = norm(q).replace(/[%,()*\\.:"]/g, " ").split(/\s+/).filter(Boolean).slice(0, 5);
    return words.map(variants).filter(v => v.length);
  }

  window.QX = { expand, variants, toLat, toCyr };
})();

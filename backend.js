/* Jarnama.kg — Supabase backend (the real public site). Needs supabase-js loaded before it and config.js. */
{
const C = window.JCFG;
const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {auth:{persistSession:true, detectSessionInUrl:true, flowType:"pkce"}});
const PAGE = 30;
/* Inside the iPhone/Android app (Capacitor): Google refuses sign-in inside an embedded web view,
   so OAuth opens in the system browser sheet and comes back through the app link kg.jarnama.app://auth */
const CAP = window.Capacitor;
const NATIVE = !!CAP?.isNativePlatform?.();
const IOS = NATIVE && CAP.getPlatform?.() === "ios";
const APP_CB = "kg.jarnama.app://auth";
const plug = n => CAP?.Plugins?.[n] || (CAP?.registerPlugin ? CAP.registerPlugin(n) : null);
if (NATIVE) {
  const A = plug("App");
  A?.addListener?.("appUrlOpen", async ({ url }) => {
    if (!url || !url.startsWith(APP_CB)) return;
    try { plug("Browser")?.close?.(); } catch(e) {}
    const u = new URL(url.replace(APP_CB, "https://x/auth"));
    const code = u.searchParams.get("code");
    if (code) { const { error } = await sb.auth.exchangeCodeForSession(code); if (error) alert(error.message); else dispatchEvent(new Event("jarnama:signedin")); }
  });
}
async function oauth(provider){
  if (!NATIVE) { const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin } }); fail(error); return; }
  const { data, error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: APP_CB, skipBrowserRedirect: true } });
  fail(error);
  const Br = plug("Browser");
  if (Br?.open) await Br.open({ url: data.url, presentationStyle: "popover" }); else location.href = data.url;
}
const sha256hex = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const SEL = "*, seller:profiles(id,name,verified,created_at,delivery)";
let me = null, hooks = {}, msgChannel = null;

const fail = (error) => { if (error) throw new Error(error.message || "Ошибка сервера"); };
const norm = r => r && ({
  ...r,
  attrs: r.attrs || {},
  photos: r.photos || [],
  created_at: Date.parse(r.created_at),
  top: !!(r.is_top && r.top_until && Date.parse(r.top_until) > Date.now()),
  plan: r.top_plan,
  seller: r.seller ? {id:r.seller.id, name:r.seller.name, verified:r.seller.verified, since:r.seller.created_at, delivery:r.seller.delivery || {}} : null
});
const clean = s => s.replace(/[%,()*\\.:"']/g, " ").trim().slice(0, 60);

/* shrink photos in the browser before upload: max 1600px, JPEG */
async function shrink(file){
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
    return await new Promise(r => cv.toBlob(b => r(b || file), "image/jpeg", 0.82));
  } catch(e) { return file; }
}

async function loadMe(){
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return null;
  const { data } = await sb.rpc("my_profile");
  const p = (data && data[0]) || {};
  const { data: dv } = await sb.from("profiles").select("delivery,shop_lat,shop_lon").eq("id", session.user.id).maybeSingle();
  return { id: session.user.id, name: p.name || "", phone: p.phone || session.user.phone || "", verified: !!p.verified, isAdmin: !!p.is_admin,
    delivery: dv?.delivery || {},
    shop: { name: p.shop_name || "", about: p.shop_about || "", address: p.shop_address || "", hours: p.shop_hours || "", phone: p.shop_phone || "", lat: dv?.shop_lat, lon: dv?.shop_lon } };
}
function listenMessages(){
  if (msgChannel) { sb.removeChannel(msgChannel); msgChannel = null; }
  if (!me) return;
  msgChannel = sb.channel("inbox").on("postgres_changes", {event:"INSERT", schema:"public", table:"messages"}, p => {
    if (p.new && p.new.sender_id !== me.id) hooks.newMessage && hooks.newMessage();
  }).subscribe();
}

/* Split explicit vehicle years and cities before multilingual text expansion. */
const vehicleNames = new Set();
for (const brands of Object.values(window.CARS?.DB || {})) {
  for (const [brand, models] of Object.entries(brands)) {
    for (const name of [brand, ...models]) {
      if (name.length >= 3 && /[a-zа-я]/i.test(name)) vehicleNames.add(name.toLowerCase());
    }
  }
}
function vehicleQuery(f) {
  if (!f.q || f.exp || !["all","auto"].includes(f.cat)) return f;
  const words = f.q.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const years = words.filter(w => /^(19|20)\d{2}$/.test(w) && +w <= new Date().getFullYear()+1);
  if (years.length !== 1 || words.some(w => /^(сом|som|kgs|usd|доллар|\$)$/.test(w))) return f;
  const year = years[0];
  const cities = ["Бишкек","Ош","Джалал-Абад","Каракол","Токмок","Кара-Балта","Нарын","Талас","Баткен","Чолпон-Ата","Кант","Узген","Балыкчы","Кызыл-Кия"];
  const latin = "bishkek osh jalal-abad karakol tokmok kara-balta naryn talas batken cholpon-ata kant uzgen balykchy kyzyl-kiya".split(" ");
  let city;
  const rest = [];
  for (const w of words) {
    if (w === year || ["год","года","жыл","yil"].includes(w)) continue;
    const place = cities.find((c,i) => c.toLowerCase() === w || latin[i] === w)
      || (w === "бишкеке" ? "Бишкек" : w === "оше" ? "Ош" : "");
    if (place) {
      if (city && city !== place) return f;
      city = place;
      if (rest[rest.length-1] === "в") rest.pop();
    } else rest.push(w);
  }
  if (f.cat === "all" && !rest.some(w => [w,...(window.QX?.variants(w)||[])].some(v => vehicleNames.has(v)))) return f;
  if (f.af?.year || f.af?.["year:min"] || f.af?.["year:max"]) return f;
  return {...f, cat:"auto", af:{...f.af, year}, city:f.city || city, q:rest.join(" ")};
}

window.B = {
  label: "",
  tiles: true,
  vinPrice: C.VIN_PRICE || 100,
  authMethods: IOS ? ["apple", ...(C.AUTH || ["email"]).filter(x => x !== "apple")] : (C.AUTH || ["email"]),
  canSignOut: true,
  payNote: C.PAY_NOTE || "",
  async init(h){
    hooks = h;
    me = await loadMe(); h.user(me); listenMessages();
    sb.auth.onAuthStateChange((ev) => {
      if (ev === "SIGNED_IN" || ev === "SIGNED_OUT" || ev === "USER_UPDATED") {
        setTimeout(async () => { me = await loadMe(); h.user(me); listenMessages(); }, 0);
      }
    });
  },
  async me(){ me = await loadMe(); hooks.user && hooks.user(me); return me; },

  /* auth */
  async loginWithPassword(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    fail(error);
  },
  async sendCode(kind, v){
    const { error } = kind === "email"
      ? await sb.auth.signInWithOtp({ email: v, options: { emailRedirectTo: location.origin } })
      : await sb.auth.signInWithOtp({ phone: v });
    fail(error);
  },
  async verifyCode(kind, v, code){
    const { error } = kind === "email"
      ? await sb.auth.verifyOtp({ email: v, token: code, type: "email" })
      : await sb.auth.verifyOtp({ phone: v, token: code, type: "sms" });
    fail(error);
  },
  async google(){ await oauth("google"); },
  /* Google "Continue as …" (One Tap / account chooser): the ID token is exchanged for a session, no redirect, no password */
  async following(){
    const { data: { session } } = await sb.auth.getSession(); if (!session) return [];
    const { data, error } = await sb.from("follows").select("seller_id").eq("follower_id", session.user.id); fail(error); return data.map(x => x.seller_id);
  },
  async followers(uid){ const { count, error } = await sb.from("follows").select("seller_id", { count: "exact", head: true }).eq("seller_id", uid); fail(error); return count || 0; },
  async follow(uid, on){
    const { data: { session } } = await sb.auth.getSession(); if (!session) throw new Error("login");
    const { error } = on ? await sb.from("follows").insert({ follower_id: session.user.id, seller_id: uid }) : await sb.from("follows").delete().eq("follower_id", session.user.id).eq("seller_id", uid);
    if (error && error.code !== "23505") fail(error);
  },
  async subsFeed(ids){
    if (!ids.length) return [];
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const { data, error } = await sb.from("listings").select(SEL).eq("status", "active").in("user_id", ids.slice(0, 200)).gt("created_at", since).order("created_at", { ascending: false }).limit(24);
    fail(error); return data.map(norm);
  },
  async reviews(uid){
    const { data, error } = await sb.from("reviews").select("id,stars,body,created_at,author_id,author:profiles!reviews_author_id_fkey(name)").eq("seller_id", uid).order("created_at", { ascending: false }).limit(100);
    fail(error); return data || [];
  },
  async saveReview(uid, stars, body){
    const { data: { session } } = await sb.auth.getSession(); if (!session) throw new Error("login");
    const { error } = await sb.from("reviews").upsert({ seller_id: uid, author_id: session.user.id, stars, body: body || null }, { onConflict: "seller_id,author_id" });
    if (error && /row-level security/i.test(error.message)) throw new Error("chat-first"); fail(error);
  },
  async googleIdToken(token, nonce){ const { error } = await sb.auth.signInWithIdToken({ provider: "google", token, nonce }); fail(error); },
  async signOut(){ await sb.auth.signOut(); },
  async deleteAccount(){
    const { data, error } = await sb.functions.invoke("delete-account", { body: { confirm: "DELETE" } });
    if (error || !data?.ok) throw new Error((data && (data.detail || data.error)) || error?.message || "Error");
    await sb.auth.signOut().catch(() => {});
  },
  /* Sign in with Apple: native sheet on iPhone (Face ID), ID token exchanged with Supabase; nonce hashed for Apple, raw for Supabase */
  async apple(){
    const S = IOS ? plug("SignInWithApple") : null;
    if (!S?.authorize) { await oauth("apple"); return; }
    const raw = crypto.randomUUID() + crypto.randomUUID();
    const r = await S.authorize({ clientId: "kg.jarnama.app", redirectURI: APP_CB, scopes: "email name", nonce: await sha256hex(raw) });
    const token = r?.response?.identityToken; if (!token) throw new Error("Apple");
    const { error } = await sb.auth.signInWithIdToken({ provider: "apple", token, nonce: raw }); fail(error);
    const nm = [r.response.givenName, r.response.familyName].filter(Boolean).join(" ");
    if (nm) await sb.auth.updateUser({ data: { full_name: nm } }).catch(() => {});
  },
  async report(r){ if (!me) throw new Error("login"); const { error } = await sb.from("reports").insert(r); if (error && error.code === "23505") return; fail(error); },
  async blocks(){ if (!me) return []; const { data, error } = await sb.from("blocks").select("blocked_id"); fail(error); return (data || []).map(x => x.blocked_id); },
  async block(uid, on){
    if (!me) throw new Error("login");
    if (on) { const { error } = await sb.from("blocks").insert({ blocked_id: uid }); if (error && error.code !== "23505") fail(error); }
    else { const { error } = await sb.from("blocks").delete().eq("blocked_id", uid); fail(error); }
  },
  async blockedNames(ids){ if (!ids.length) return []; const { data, error } = await sb.from("profiles").select("id,name").in("id", ids); fail(error); return data || []; },
  async adminReports(){ const { data, error } = await sb.from("reports").select("id,reason,note,created_at,listing_id,target_id,listing:listings(title)").eq("status", "new").order("created_at", { ascending: false }).limit(100); fail(error); return data || []; },
  async adminReportDone(id){ const { error } = await sb.from("reports").update({ status: "done" }).eq("id", id); fail(error); },
  async saveProfile(p){
    if (!me) return;
    const u = {};
    if (p.name !== undefined) u.name = p.name;
    if (p.phone !== undefined) u.phone = p.phone;
    if (p.delivery) u.delivery = p.delivery;
    if (p.shopLL) { u.shop_lat = p.shopLL[0]; u.shop_lon = p.shopLL[1]; }
    if (p.shop) Object.assign(u, { shop_name: p.shop.name || null, shop_about: p.shop.about || null, shop_address: p.shop.address || null, shop_hours: p.shop.hours || null, shop_phone: p.shop.phone || null });
    const { error } = await sb.from("profiles").update(u).eq("id", me.id); fail(error);
  },
  async shop(uid){
    const { data, error } = await sb.from("profiles").select("id,name,verified,created_at,shop_name,shop_about,shop_address,shop_hours,shop_phone").eq("id", uid).maybeSingle();
    fail(error); if (!data) return null;
    return { id: data.id, name: data.name, verified: data.verified, since: data.created_at, shop: { name: data.shop_name, about: data.shop_about, address: data.shop_address, hours: data.shop_hours, phone: data.shop_phone } };
  },
  async shops(){ const { data, error } = await sb.from("shops").select("*").order("count", { ascending: false }).limit(200); fail(error); return data; },

  /* listings */
  /* "similar listings" under an ad: same section, same make for cars, newest first */
  async similar(a){
    let q = sb.from("listings").select(SEL).eq("status", "active").eq("cat", a.cat).neq("id", a.id);
    if ((a.cat === "auto" || a.cat === "parts") && a.attrs?.brand) q = q.eq("attrs->>brand", a.attrs.brand);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(6); fail(error); return data.map(norm);
  },
  async feed(f, offset){
    f = vehicleQuery(f);
    let q = sb.from("listings").select(SEL, { count: "exact" }).eq("status", "active");
    if (f.cat === "fav") q = q.in("id", f.favs.filter(x => /^[0-9a-f-]{36}$/.test(x)).concat("00000000-0000-0000-0000-000000000000"));
    else if (f.cat !== "all") q = q.eq("cat", f.cat);
    if (f.sub) q = q.eq(f.cat === "auto" ? "attrs->>brand" : f.cat === "parts" ? "attrs->>zone" : f.cat === "jobs" ? "attrs->>type" : "attrs->>deal", f.sub);
    if (f.city) q = q.eq("city", f.city);
    const lk = v => String(v).replace(/[%*,()"]/g, "");
    for (const [k, v] of Object.entries(f.af || {})) {
      if (!/^[a-z]+(:min|:max)?$/.test(k) || v === "" || v == null) continue;
      const [key, rng] = k.split(":");
      if (key === "plates") { q = v === "yes" ? q.eq("attrs->>reg", "reg") : q.in("attrs->>reg", ["new", "off", "import", "none"]); continue; }
      if (rng === "min") q = q.gte("attrs->" + key, +v); else if (rng === "max") q = q.lte("attrs->" + key, +v); else q = q.eq("attrs->>" + key, String(v));
    }
    if (f.car && (f.cat === "parts" || f.cat === "auto")) {
      if (f.car.b) q = q.ilike("attrs->>brand", lk(f.car.b));
      if (f.car.m) q = q.ilike("attrs->>model", lk(f.car.m) + "%");
      if (f.car.g) q = q.eq("attrs->>gen", f.car.g);
    }
    if (f.pmin) q = q.gte("price_usd", f.pmin);
    if (f.pmax) q = q.lte("price_usd", f.pmax);
    const e = f.exp;
    if (e) {
      /* smart parts search: exact part or zone, or a title word (+ the side for two-sided parts) */
      const qt = v => `"${String(v).replace(/"/g, "")}"`, w = v => clean(v).replace(/ /g, "*");
      const ors = [`attrs->>part.in.(${e.parts.map(qt).join(",")})`];
      if (e.zones.length) ors.push(`attrs->>zone.in.(${e.zones.map(qt).join(",")})`);
      e.groups.forEach(g => g.stems.filter(x => clean(x)).forEach(st => ors.push(g.zone ? `and(title.ilike.*${w(st)}*,attrs->>zone.eq.${qt(g.zone)})` : `title.ilike.*${w(st)}*`)));
      q = q.or(ors.slice(0, 60).join(","));
      for (const m of e.must) { const vs = (window.QX ? QX.variants(m) : [m]).map(w).filter(Boolean); if (vs.length) q = q.or(vs.flatMap(c => [`title.ilike.*${c}*`, `descr.ilike.*${c}*`, `attrs->>brand.ilike.*${c}*`, `attrs->>model.ilike.*${c}*`]).join(",")); }
    } else {
      const s = clean(f.q || "");
      if (s) { const groups = window.QX ? QX.expand(s) : [[s]]; for (const g of groups) { const vs = g.map(x => String(x).replace(/[%,()*\\.:"']/g, "")).filter(Boolean); if (vs.length) q = q.or(vs.flatMap(v => [`title.ilike.%${v}%`, `descr.ilike.%${v}%`, `attrs->>model.ilike.%${v}%`, `attrs->>brand.ilike.%${v}%`, `city.ilike.${v}%`]).concat(g.cat && /^[a-z]+$/.test(g.cat) ? [`cat.eq.${g.cat}`] : []).join(",")); } }
    }
    q = f.sort === "cheap" ? q.order("price_usd", { ascending: true }) : f.sort === "dear" ? q.order("price_usd", { ascending: false }) : q.order("created_at", { ascending: false });
    const { data, error, count } = await q.range(offset, offset + PAGE - 1);
    fail(error);
    return { items: data.map(norm), more: offset + data.length < (count || 0), total: count };
  },
  async tops(cat){
    let q = sb.from("listings").select(SEL).eq("status", "active").eq("is_top", true).gt("top_until", new Date().toISOString());
    if (cat !== "all") q = q.eq("cat", cat);
    const { data, error } = await q.order("top_until", { ascending: false }).limit(12);
    fail(error); return data.map(norm);
  },
  async get(id){ const { data, error } = await sb.from("listings").select(SEL).eq("id", id).maybeSingle(); fail(error); return norm(data); },
  async view(id){ const k = "jv:" + id; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch(e){} await sb.rpc("add_view", { lid: id }); },
  async byUser(uid){ const { data, error } = await sb.from("listings").select(SEL).eq("user_id", uid).eq("status", "active").order("created_at", { ascending: false }).limit(60); fail(error); return data.map(norm); },
  async mine(){ if (!me) return []; const { data, error } = await sb.from("listings").select(SEL).eq("user_id", me.id).order("created_at", { ascending: false }); fail(error); return data.map(norm); },
  photoUrl(p){ if (/^https:\/\//.test(p)) return p; /* imported price lists keep the seller's own photo links */ return `${C.SUPABASE_URL}/storage/v1/object/public/photos/${p.split("/").map(encodeURIComponent).join("/")}`; },
  videoUrl(p){ return `${C.SUPABASE_URL}/storage/v1/object/public/videos/${p.split("/").map(encodeURIComponent).join("/")}`; },
  async create(d, files, video, extra = {}){
    if (!me) throw new Error("Войдите в аккаунт");
    const up = async (dirp, blobs) => { const out = []; for (let i = 0; i < blobs.length; i += 6) { const part = await Promise.all(blobs.slice(i, i + 6).map(async (bl, k) => { const path = `${me.id}/${dirp}/${String(i + k).padStart(2, "0")}.jpg`; const { error } = await sb.storage.from("photos").upload(path, bl, { contentType: "image/jpeg", upsert: false }); fail(error); return path; })); out.push(...part); } return out; };
    const stamp = Date.now() + "-" + Math.random().toString(36).slice(2, 8);  /* new folder each try: plain inserts, no upsert (storage policy allows insert only) */
    if (extra.spin && extra.spin.length) d = { ...d, attrs: { ...(d.attrs || {}), spin: await up("spin-" + stamp, extra.spin) } };
    if (extra.panos && extra.panos.length) d = { ...d, attrs: { ...(d.attrs || {}), pano: await up("pano-" + stamp, extra.panos.map(p => p.blob)), panor: extra.panos.map(p => p.ratio) } };
    if (video) {
      const ext = video.type === "video/quicktime" ? "mov" : video.type === "video/webm" ? "webm" : "mp4";
      const path = `${me.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await sb.storage.from("videos").upload(path, video, { contentType: video.type || "video/mp4", upsert: false });
      fail(error); d = { ...d, video: path };
    }
    const photos = [];
    for (const f of files.slice(0, 8)) {
      const blob = await shrink(f);
      const path = `${me.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error } = await sb.storage.from("photos").upload(path, blob, { contentType: "image/jpeg", upsert: false });
      fail(error); photos.push(path);
    }
    const { error } = await sb.from("listings").insert({ ...d, photos });  /* d may carry lat/lon */
    fail(error);
  },
  /* business import: a price list link that is re-read every day */
  async feeds(){ if (!me) return []; const { data, error } = await sb.from("feeds").select("*").order("created_at"); fail(error); return data; },
  async addFeed(f){ if (!me) throw new Error("Войдите в аккаунт"); const { data, error } = await sb.from("feeds").insert(f).select().single(); fail(error); return data; },
  async removeFeed(id){ const { error } = await sb.from("feeds").delete().eq("id", id); fail(error); },
  async aiFill(body){ const { data, error } = await sb.functions.invoke("ai-fill", { body }); if (error) { let m = error.message; try { const j = await error.context.json(); m = j.error || m; } catch(_) {} throw new Error(m); } if (!data || !data.ok) throw new Error((data && data.error) || "ai"); return data; },
  async runFeed(id){ const { data, error } = await sb.functions.invoke("feed-sync", { body: { feed_id: id } }); fail(error); if (data && data.ok === false) throw new Error(data.error); return data; },
  async createMany(rows){
    if (!me) throw new Error("Войдите в аккаунт");
    const { error } = await sb.from("listings").insert(rows.slice(0, 100).map(r => ({ ...r, photos: [] })));
    fail(error);
  },
  async remove(id){ const { error } = await sb.from("listings").delete().eq("id", id); fail(error); },
  async setStatus(id, s){ const { error } = await sb.from("listings").update({ status: s }).eq("id", id); fail(error); },
  async requestTop(id, plan){ const { error } = await sb.from("top_requests").insert({ listing_id: id, plan }); fail(error); },

  /* chat */
  async openConv(a){
    const { data: ex } = await sb.from("conversations").select("id").eq("listing_id", a.id).eq("buyer_id", me.id).maybeSingle();
    if (ex) return ex.id;
    const { data, error } = await sb.from("conversations").insert({ listing_id: a.id, seller_id: a.user_id }).select("id").single();
    fail(error); return data.id;
  },
  async convs(){
    const { data, error } = await sb.from("conversations")
      .select("id,last_at,buyer_id,seller_id,listing:listings(title),buyer:profiles!conversations_buyer_id_fkey(name),seller:profiles!conversations_seller_id_fkey(name)")
      .order("last_at", { ascending: false }).limit(100);
    fail(error);
    return data.map(c => ({ id: c.id, title: c.listing?.title || "—", other: c.buyer_id === me.id ? c.seller?.name : c.buyer?.name, other_id: c.buyer_id === me.id ? c.seller_id : c.buyer_id, last_at: Date.parse(c.last_at) }));
  },
  watch(cid, draw){
    let list = [], alive = true;
    const conv = m => ({ id: m.id, body: m.body, mine: m.sender_id === me.id, at: Date.parse(m.created_at) });
    sb.from("messages").select("*").eq("conversation_id", cid).order("created_at").limit(500).then(({ data }) => { if (!alive) return; list = (data || []).map(conv); draw(list); });
    const ch = sb.channel("c-" + cid).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${cid}` }, p => {
      if (!alive || list.some(m => m.id === p.new.id)) return; list = list.concat(conv(p.new)); draw(list);
    }).subscribe();
    return () => { alive = false; sb.removeChannel(ch); };
  },
  async send(cid, body){ const { error } = await sb.from("messages").insert({ conversation_id: cid, body }); fail(error); },

  /* orders */
  async createOrder(o){
    if (!me) throw new Error("Войдите в аккаунт");
    const { error } = await sb.from("orders").insert(o);
    fail(error);
  },
  async sales(){ if (!me) return []; const { data, error } = await sb.from("orders").select("*").eq("seller_id", me.id).order("created_at", { ascending: false }).limit(200); fail(error); return data.map(o => ({ ...o, created_at: Date.parse(o.created_at) })); },
  async buys(){ if (!me) return []; const { data, error } = await sb.from("orders").select("*").eq("buyer_id", me.id).order("created_at", { ascending: false }).limit(200); fail(error); return data.map(o => ({ ...o, created_at: Date.parse(o.created_at) })); },
  async setOrder(id, patch){ const { error } = await sb.from("orders").update(patch).eq("id", id); fail(error); },

  /* courier partners */
  async couriers(){ const { data, error } = await sb.from("couriers").select("id,name,phone,about,intercity,cities,city_price,intercity_price,routes,active").eq("active", true).order("name"); fail(error); return data; },
  async myCouriers(){ if (!me) return []; const { data: ids } = await sb.rpc("my_couriers"); const list = (ids || []).map(x => typeof x === "string" ? x : Object.values(x)[0]); if (!list.length) return []; const { data, error } = await sb.from("couriers").select("id,name,phone,about,intercity,cities,city_price,intercity_price,routes,active").in("id", list); fail(error); return data; },
  async joinCourier(code){ const { error } = await sb.rpc("join_courier", { code }); fail(error); },
  async courierJobs(){ const ids = (await this.myCouriers()).map(c => c.id); if (!ids.length) return []; const { data, error } = await sb.from("orders").select("*").in("courier_id", ids).neq("status", "new").order("created_at", { ascending: false }).limit(200); fail(error); return data.map(o => ({ ...o, created_at: Date.parse(o.created_at) })); },
  async saveCourier(id, patch){ const { error } = await sb.from("couriers").update(patch).eq("id", id); fail(error); },
  async createCourier(n, ph){ const { data: id, error } = await sb.rpc("admin_create_courier", { n, ph }); fail(error); const { data: code, error: e2 } = await sb.rpc("courier_code", { cid: id }); fail(e2); return code; },
  async courierCode(id){ const { data, error } = await sb.rpc("courier_code", { cid: id }); fail(error); return data; },

  /* wallet and VIN */
  async wallet(){
    if (!me) return { balance: 0, tx: [], reqs: [] };
    const [{ data: bal }, { data: tx }, { data: reqs }] = await Promise.all([
      sb.rpc("my_balance"),
      sb.from("wallet_tx").select("*").eq("user_id", me.id).order("created_at", { ascending: false }).limit(50),
      sb.from("topup_requests").select("*").eq("user_id", me.id).order("created_at", { ascending: false }).limit(20)]);
    return { balance: +bal || 0, tx: (tx || []).map(x => ({ ...x, at: Date.parse(x.created_at) })), reqs: reqs || [] };
  },
  async payCreate(amount){
    const { data, error } = await sb.functions.invoke("pay-create", { body: { amount } });
    if (error) { let msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch(_) {} throw new Error(msg); }
    return data; },
  async payStatus(oid){ const { data } = await sb.from("payments").select("status,amount").eq("order_id", oid).maybeSingle(); return data; },
  async buyTop(lid, plan){ const { data, error } = await sb.rpc("buy_top", { lid, plan }); fail(error); return data; },
  async requestTopup(amount, method){ const { error } = await sb.from("topup_requests").insert({ amount, method }); fail(error); },
  async adminTopups(){ const { data, error } = await sb.from("topup_requests").select("id,amount,method,created_at,user_id").eq("status", "new").order("created_at"); fail(error);
    const ids = [...new Set(data.map(r => r.user_id))]; const { data: ps } = ids.length ? await sb.from("profiles").select("id,name").in("id", ids) : { data: [] };
    return data.map(r => ({ ...r, at: Date.parse(r.created_at), who: (ps || []).find(p => p.id === r.user_id)?.name })); },
  async adminTopup(req, ok){ const { error } = await sb.rpc("admin_topup", { req, ok }); fail(error); },
  async vinCheck(vin){
    const { data, error } = await sb.functions.invoke("vin-check", { body: { vin } });
    if (error) { let msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch(_) {} throw new Error(msg); }
    if (data && data.error) throw new Error(data.error);
    return data;
  },

  /* admin */
  async adminTopReqs(){
    const { data, error } = await sb.from("top_requests").select("id,plan,listing_id,listing:listings(title,tel),user:profiles(name)").eq("status", "new").order("created_at");
    fail(error);
    return data.map(r => ({ id: r.id, plan: r.plan, listing_id: r.listing_id, title: r.listing?.title || "—", tel: r.listing?.tel, who: r.user?.name }));
  },
  async setTop(lid, days, req, plan){ plan = plan || (days === 3 ? "top3" : "top7"); const { error } = await sb.rpc("admin_set_top", { lid, days, plan, req }); fail(error); },
  async setVerified(uid, v){ const { error } = await sb.rpc("admin_set_verified", { uid, v }); fail(error); },
  async adminBlock(lid){ const { error } = await sb.rpc("admin_set_status", { lid, s: "blocked" }); fail(error); }
};
if (C.FREE_MODE) { ["wallet", "requestTop", "buyTop", "requestTopup", "payCreate", "vinCheck"].forEach(k => delete window.B[k]); window.B.free = true; }
}

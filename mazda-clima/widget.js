// Mazda 3 en estudio, con el clima del lugar.
const CAR = "https://d2ol7oe51mr4n9.cloudfront.net/user_3MG5TQWRb49e6uL1Yao1wRrNXaR/2e919760-1a75-48ec-88bb-3a8ca159266a.jpg";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const GROUND = "#0E121C", INK = "#FFFFFF", SOFT = "#FFFFFFD0", ACCENT = "#9DB2FF";
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const soft = (s, font = 13, o = {}) => t(s, font, "regular", { color: SOFT, ...o });
const wet = c => (c >= 51 && c <= 67) || (c >= 80 && c <= 82);
const snow = c => (c >= 71 && c <= 77) || c === 85 || c === 86;
const word = c => (c === 0 ? "Despejado" : c <= 2 ? "Algo nublado" : c === 3 ? "Nublado" : c <= 48 ? "Niebla" : c <= 57 ? "Llovizna" : c <= 67 ? "Lluvia" : c <= 77 ? "Nieve" : c <= 82 ? "Chubascos" : c <= 86 ? "Nieve" : "Tormenta");
const sky = (c, day, font = 17) => Icon(c === 0 ? (day ? "sun" : "moon") : c <= 2 ? (day ? "cloud-sun" : "cloud") : c === 3 ? "cloud" : c <= 48 ? "cloud-fog" : wet(c) ? "cloud-rain" : snow(c) ? "cloud-snow" : "cloud-lightning", { font, style: "fill", color: ACCENT, label: word(c) });
const deg = v => Math.round(v) + "°";
const unitOf = ctx => (ctx.units.temperature === "fahrenheit" ? "°F" : "°C");

async function getJson(url, name) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("HTTP " + r.status + " for " + name + ": " + (await r.text()).slice(0, 200));
  return r.json();
}
async function findPlace(text) {
  const words = text.split(/\s+/), tries = [text];
  if (!text.includes(",")) for (const n of [1, 2]) if (words.length > n) tries.push(words.slice(0, -n).join(" ") + ", " + words.slice(-n).join(" "));
  const all = await Promise.all(tries.map(q => getJson("https://geocoding-api.open-meteo.com/v1/search?count=1&language=es&format=json&name=" + encodeURIComponent(q), "ciudad")));
  const hit = all.map(d => d.results?.[0]).find(Boolean);
  if (!hit) return null;
  const area = ["US", "CA", "AU"].includes(hit.country_code) ? hit.admin1 : hit.country;
  return { latitude: hit.latitude, longitude: hit.longitude, name: hit.name + (area ? ", " + area : "") };
}

widget = {
  layout: 2,
  settings: { location: { title: "Ciudad", type: "text", default: "", reload: true } },
  perSettings: ["w", "place", "err"],
  initialState: { w: null, place: "", err: "" },
  refreshMinutes: 30,
  async load(ctx) {
    const typed = String(settingsOf(ctx).location || "").trim();
    let here;
    if (typed) {
      here = await findPlace(typed);
      if (!here) { ctx.state.w = null; ctx.state.place = ""; ctx.state.err = "city"; return; }
    } else {
      try { here = await location.current({ maxAge: 600, place: true }); }
      catch (e) { if (!ctx.state.w) throw e; ctx.state.w = null; ctx.state.place = ""; ctx.state.err = "location"; return; }
    }
    const d = await getJson("https://api.open-meteo.com/v1/forecast?latitude=" + here.latitude.toFixed(2) + "&longitude=" + here.longitude.toFixed(2)
      + "&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min"
      + "&forecast_days=3&timezone=auto&timeformat=unixtime&temperature_unit=" + ctx.units.temperature, "clima");
    ctx.state.w = {
      zone: d.timezone, at: d.current.time * 1000, temp: d.current.temperature_2m, code: d.current.weather_code, day: d.current.is_day === 1,
      hours: d.hourly.time.map((x, i) => ({ at: x * 1000, temp: d.hourly.temperature_2m[i], code: d.hourly.weather_code[i], day: d.hourly.is_day[i] === 1 })),
      days: d.daily.time.map((x, i) => ({ at: x * 1000, hi: d.daily.temperature_2m_max[i], lo: d.daily.temperature_2m_min[i] })),
    };
    ctx.state.place = here.name ?? here.place?.city ?? here.place?.name ?? "";
    ctx.state.err = "";
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  leftOut: { small: ["refresh"] },
  timeline(ctx) {
    const next = Math.ceil((ctx.now + 1000) / 3600000) * 3600000;
    return Array.from({ length: 6 }, (_, i) => ({ at: next + i * 3600000, state: {} }));
  },
  lockScreen: {
    circular: ctx => { const n = nowOf(ctx); return VStack({ spacing: 0 }, n ? Icon("thermometer", { font: 15, label: "Temperatura" }) : null, Text(n ? deg(n.temp) : "--", { font: 20, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const n = nowOf(ctx); return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text(n ? Math.round(n.temp) + unitOf(ctx) + " " + word(n.code) : "Clima", { font: 15, weight: "semibold", lineLimit: 1 }),
      Text(n ? "Máx " + deg(n.hi) + " Mín " + deg(n.lo) : "Sin datos", { font: 15, lineLimit: 1 }),
      Text(ctx.state.place || "Aquí", { font: 15, color: "secondary", lineLimit: 1, privacy: true })); },
    inline: ctx => { const n = nowOf(ctx); return Text(n ? Math.round(n.temp) + unitOf(ctx) + " " + word(n.code) : "Clima sin datos"); },
  },
  extraWide: ctx => widget.render(ctx),
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.family, n = nowOf(ctx);
    const root = { containerBackground: { linear: [GROUND, GROUND] }, tint: ACCENT, color: INK, fullBleed: true, padding: 0, align: "topLeading", ...FULL };
    const car = (width, height, x, y) => Image(CAR, { mode: "fill", media: true, width, height, offset: { x, y }, label: "Mazda 3 sedán gris meteoro" });
    const again = Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Actualizar", font: 17, color: SOFT, width: 32, height: 32, frameAlign: "topTrailing" }));
    const place = ctx.state.err === "city" ? "Ciudad no encontrada" : ctx.state.place || (n ? "Aquí" : "Buscando clima");
    const temp = n ? Math.round(n.temp) + unitOf(ctx) : "– °";
    const hero = font => VStack({ align: "leading", spacing: 2 }, soft(place, f === "small" ? 13 : 15, { minScale: 0.85, privacy: true }), t(temp, font, "bold", { contentTransition: "numericText", accentable: true }));
    const range = n ? "Máx " + deg(n.hi) + "  Mín " + deg(n.lo) : "";
    const words = (...kids) => VStack({ align: "leading", spacing: 0, padding: 20, ...FULL, frameAlign: "topLeading" }, kids);

    if (f === "small") return ZStack(root, Rectangle({ fill: GROUND, width: W, height: H }), car(W, H, 0, -8),
      Rectangle({ fill: { linear: [GROUND + "00", GROUND], from: "top", to: "bottom" }, width: W, height: 48, offset: { x: 0, y: H - 48 } }),
      words(HStack({ ...LEFT }, t(temp, 28, "bold", { contentTransition: "numericText", accentable: true }), Spacer({ minLength: 0 }), n ? sky(n.code, n.day, 28) : null), Spacer({ minLength: 0 }), soft(place, 13, { minScale: 0.85, privacy: true, ...LEFT })));
    if (f === "medium") return ZStack(root, Rectangle({ fill: GROUND, width: W, height: H }), car(H + 40, H, W - H - 40, 0),
      Rectangle({ fill: { linear: [GROUND, GROUND + "00"], from: "leading", to: "trailing" }, width: 90, height: H, offset: { x: W - H - 41, y: 0 } }),
      words(HStack({ align: "top", ...LEFT }, hero(34), Spacer({ minLength: 0 }), again), Spacer({ minLength: 0 }), n ? t(word(n.code), 15, "semibold") : null, n ? soft(range, 13, { margin: { top: 6 } }) : null));
    const strip = count => HStack({ spacing: 0, maxWidth: "infinity" }, n.next.slice(0, count).map((h, i) => [i ? Spacer({ minLength: 0 }) : null,
      VStack({ spacing: 4, width: 44 }, soft(hourOf(ctx, h.at), 13, { fixedSize: true }), ZStack({ height: 22 }, sky(h.code, h.day)), t(deg(h.temp), 13, "semibold", { monospacedDigit: true, fixedSize: true }))]));
    const head = HStack({ align: "top", ...LEFT }, hero(34), Spacer({ minLength: 0 }), n ? VStack({ align: "trailing", spacing: 6 }, t(word(n.code), 15, "semibold"), soft(range, 13)) : null, f === "extraWide" ? null : again);
    if (f === "large") return ZStack(root, Rectangle({ fill: GROUND, width: W, height: H }), car(W, W, 0, -4),
      Rectangle({ fill: { linear: [GROUND + "00", GROUND, GROUND], from: "top", to: "bottom" }, width: W, height: 110, offset: { x: 0, y: H - 110 } }), words(head, Spacer({ minLength: 0 }), n ? strip(6) : null));
    if (f === "extraWide") return ZStack(root, Rectangle({ fill: GROUND, width: W, height: H }), car(H + 40, H, W - H - 40, 0),
      Rectangle({ fill: { linear: [GROUND, GROUND + "00"], from: "leading", to: "trailing" }, width: 130, height: H, offset: { x: W - H - 41, y: 0 } }),
      VStack({ align: "leading", spacing: 0, padding: 20, width: 350, height: H }, head, Spacer({ minLength: 0 }), n ? strip(6) : null),
      ZStack({ align: "topTrailing", padding: 20, ...FULL, frameAlign: "topTrailing" }, again));
    const later = n ? n.next.slice(6, 12) : [];
    return ZStack(root, Rectangle({ fill: GROUND, width: W, height: H }), car(W, W, 0, 50),
      Rectangle({ fill: { linear: [GROUND, GROUND + "00"], from: "top", to: "bottom" }, width: W, height: 60, offset: { x: 0, y: 49 } }),
      Rectangle({ fill: { linear: [GROUND + "00", GROUND], from: "top", to: "bottom" }, width: W, height: 60, offset: { x: 0, y: 50 + W - 59 } }), words(head, Spacer({ minLength: 0 }), n ? strip(6) : null,
      n ? HStack({ spacing: 0, maxWidth: "infinity", margin: { top: 20 } }, later.map((h, i) => [i ? Spacer({ minLength: 0 }) : null, VStack({ spacing: 4, width: 44 }, soft(hourOf(ctx, h.at), 13, { fixedSize: true }), ZStack({ height: 22 }, sky(h.code, h.day)), t(deg(h.temp), 13, "semibold", { monospacedDigit: true, fixedSize: true }))])) : null));
  },
};
function nowOf(ctx) {
  const w = ctx.state.w;
  if (!w) return null;
  const h = w.hours.filter(x => x.at <= ctx.now).pop() ?? w.hours[0], fresh = ctx.now - w.at < 3600000;
  const d = w.days.filter(x => x.at <= ctx.now).pop() ?? w.days[0];
  return { temp: fresh ? w.temp : h.temp, code: fresh ? w.code : h.code, day: fresh ? w.day : h.day, hi: d.hi, lo: d.lo, next: w.hours.filter(x => x.at > ctx.now) };
}
function hourOf(ctx, ms) {
  const h12 = ctx.units.hours === 12;
  return new Intl.DateTimeFormat(h12 ? "en-US" : "en-GB", { ...(h12 ? { hour: "numeric", hour12: true } : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), timeZone: ctx.state.w.zone ?? ctx.timeZone }).format(new Date(ms)).replace(/\s/g, "").toLowerCase();
}

/* Offline place resolution against the built-in gazetteer, plus an opt-in
 * online lookup (OpenStreetMap Nominatim) for places the gazetteer misses. */
(function (root) {
  const isNode = typeof module !== "undefined" && module.exports;
  const gaz = isNode ? require("./gazetteer.js") : root.LM.gazetteer;

  const US_STATES = {
    al: "alabama", ak: "alaska", az: "arizona", ar: "arkansas", ca: "california", co: "colorado", ct: "connecticut",
    de: "delaware", fl: "florida", ga: "georgia, usa", hi: "hawaii", id: "idaho", il: "illinois", in: "indiana", ia: "iowa",
    ks: "kansas", ky: "kentucky", la: "louisiana", me: "maine", md: "maryland", ma: "massachusetts", mi: "michigan",
    mn: "minnesota", ms: "mississippi", mo: "missouri", mt: "montana", ne: "nebraska", nv: "nevada", nh: "new hampshire",
    nj: "new jersey", nm: "new mexico", ny: "new york state", nc: "north carolina", nd: "north dakota", oh: "ohio",
    ok: "oklahoma", or: "oregon", pa: "pennsylvania", ri: "rhode island", sc: "south carolina", sd: "south dakota",
    tn: "tennessee", tx: "texas", ut: "utah", vt: "vermont", va: "virginia", wa: "washington state", wv: "west virginia",
    wi: "wisconsin", wy: "wyoming", dc: "district of columbia",
  };
  const US_WORDS = new Set(["usa", "us", "u.s.a.", "united states", "united states of america", "america"]);

  const places = Object.assign({}, gaz.PLACES);

  function norm(s) {
    return String(s || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[()\[\]"]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/\s*,\s*/g, ", ")
      .trim()
      .replace(/^,\s*|,\s*$/g, "");
  }

  /** Add country centroids from the world map (runtime, browser). Existing entries win. */
  function addCountries(list) {
    for (const c of list) {
      const k = norm(c.name);
      if (!places[k]) places[k] = [c.lat, c.lon, "country"];
    }
  }

  function addPlace(name, lat, lon, precision) {
    places[norm(name)] = [lat, lon, precision || "city"];
  }

  function lookup(key) {
    const v = places[key];
    return v ? { lat: v[0], lon: v[1], precision: v[2] } : null;
  }

  /** Resolve a free-text place ("Brody, Galicia, Austria-Hungary"). Returns
   * {lat, lon, precision, matched, approximate} or null. */
  function resolve(place) {
    const hit = resolveExact(place);
    if (hit || !place) return hit;
    // Genealogy places often carry asides and alternatives:
    // "Komárno (Slovakia) / Komárom (Hungary)". Retry without the asides,
    // then with each alternative on its own.
    const plain = String(place).replace(/\([^)]*\)/g, " ");
    if (plain !== place) { const h = resolveExact(plain); if (h) return Object.assign(h, { approximate: true }); }
    if (plain.includes("/")) {
      const tail = plain.includes(",") ? plain.slice(plain.indexOf(",")) : "";
      for (const alt of plain.split(",")[0].split("/")) {
        const h = resolveExact(alt + tail) || resolveExact(alt);
        if (h) return Object.assign(h, { approximate: true });
      }
    }
    return null;
  }

  function resolveExact(place) {
    const full = norm(place);
    if (!full) return null;
    let parts = full.split(", ").filter(Boolean);
    // Expand US state abbreviations ("Richmond, VA, USA").
    const usContext = parts.some((p) => US_WORDS.has(p)) || parts.some((p) => US_STATES[p]);
    parts = parts.map((p) => (usContext && US_STATES[p] ? US_STATES[p] : p));
    // "Georgia" alone is ambiguous: in a US context it is the state.
    // "Washington" with more after it is the state, unless the next part is D.C.
    const dc = (p) => p === "dc" || p === "d.c." || p === "district of columbia";
    if (usContext) parts = parts.map((p, i) => (p === "georgia" ? "georgia, usa" : p === "washington" && parts.length > 1 && !dc(parts[i + 1]) ? "washington state" : p));
    for (let i = 0; i + 1 < parts.length; i++) if (parts[i] === "washington" && dc(parts[i + 1])) { parts.splice(i, 2, "washington, dc"); break; }
    const tries = [];
    tries.push(parts.join(", "));
    const last = parts[parts.length - 1];
    for (let i = 0; i < parts.length - 1; i++) {
      tries.push(parts.slice(i).join(", "));
      tries.push(parts[i] + ", " + last);
      if (i + 1 < parts.length) tries.push(parts[i] + ", " + parts[i + 1]);
    }
    for (let i = 0; i < parts.length; i++) tries.push(parts[i]);
    for (let i = 0; i < tries.length; i++) {
      const hit = lookup(tries[i]);
      if (hit) {
        const firstPartHit = tries[i] === parts.join(", ") || tries[i].startsWith(parts[0]);
        return Object.assign(hit, { matched: tries[i], approximate: !firstPartHit });
      }
    }
    return null;
  }

  /** Opt-in online lookup. Sends only the place string to OpenStreetMap. */
  async function resolveOnline(place, fetchImpl) {
    const f = fetchImpl || (typeof fetch !== "undefined" ? fetch : null);
    if (!f) throw new Error("No network access in this environment.");
    const url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(place);
    const res = await f(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("Lookup failed (" + res.status + ")");
    const data = await res.json();
    if (!data.length) return null;
    const hit = { lat: +data[0].lat, lon: +data[0].lon, precision: "city", matched: place, approximate: false };
    addPlace(place, hit.lat, hit.lon, "city");
    return hit;
  }

  const api = { norm, resolve, resolveOnline, addCountries, addPlace, US_STATES };
  if (isNode) module.exports = api;
  else (root.LM = root.LM || {}).geocode = api;
})(typeof window !== "undefined" ? window : globalThis);

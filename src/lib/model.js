/* Tree model: normalization, geocoding, lineage and timeline queries.
 *
 * Tree shape (also the JSON import/export format):
 * {
 *   meta: { title, homePersonId, note },
 *   people: [{ id, name, sex: "M"|"F"|"", parents: [id,...], est, direct, generation, notes,
 *              events: [{ type, year, est, place, lat, lon, note }] }],
 *   dna: { composition: [{label, pct}], haplogroups: { maternal, paternal } }
 * }
 * "direct: true" + "generation" mark a direct ancestor whose link to the tree
 * is known but not recorded (for example "a grandfather, side unknown"). */
(function (root) {
  const isNode = typeof module !== "undefined" && module.exports;
  const geo = isNode ? require("./geocode.js") : root.LM.geocode;
  const dna = isNode ? require("./dna.js") : root.LM.dna;
  const history = isNode ? require("./history.js") : root.LM.history;

  const EVENT_ORDER = { birth: 0, christening: 1, baptism: 1, residence: 3, death: 8, burial: 9, cremation: 9 };
  const MOVE_TYPES = new Set(["birth", "christening", "baptism", "residence", "immigration", "emigration", "naturalization",
    "census", "arrival", "departure", "military", "education", "graduation", "marriage", "occupation", "death", "burial", "event", "retirement",
    "move", "flight", "deportation", "internment", "release", "job", "document", "engagement", "divorce", "name_change", "religious"]);
  // Trips are round journeys: they stay in a person's story but don't move their marker.

  /** Only http(s) links are kept, so imported files can't smuggle script URLs into the page. */
  function safeUrl(u) {
    const s = String(u || "").trim();
    return /^https?:\/\/[^\s"<>]+$/i.test(s) ? s : "";
  }

  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "p"; }

  function normalize(raw) {
    const t = raw && typeof raw === "object" ? raw : {};
    const meta = Object.assign({ title: "Family tree" }, t.meta || {});
    const ids = new Set();
    const people = (t.people || []).map((p, i) => {
      let id = String(p.id || slug(p.name || "person-" + i));
      while (ids.has(id)) id += "_";
      ids.add(id);
      const events = (p.events || []).map((e) => {
        const ev = {
          type: String(e.type || "event").toLowerCase(),
          year: e.year === "" || e.year == null || isNaN(+e.year) ? null : +e.year,
          est: !!e.est,
          place: e.place ? String(e.place) : "",
        };
        if (e.lat != null && e.lon != null && isFinite(+e.lat) && isFinite(+e.lon)) { ev.lat = +e.lat; ev.lon = +e.lon; ev.precision = e.precision || "given"; }
        if (e.note) ev.note = String(e.note);
        const u = safeUrl(e.url);
        if (u) { ev.url = u; if (e.source) ev.source = String(e.source); }
        return ev;
      });
      return {
        id, name: String(p.name || "Unnamed"), sex: (p.sex || "").toString().charAt(0).toUpperCase(),
        parents: (p.parents || []).map(String), est: !!p.est, direct: !!p.direct,
        generation: p.generation != null ? +p.generation : null, relation: p.relation || "", notes: p.notes || "", events,
        // Outside records: [{label, url, note}] shown as links on the person's card.
        links: (Array.isArray(p.links) ? p.links : []).map((l) => ({ label: String(l.label || l.url || ""), url: safeUrl(l.url), note: l.note ? String(l.note) : "" })).filter((l) => l.url),
      };
    });
    const known = new Set(people.map((p) => p.id));
    for (const p of people) p.parents = p.parents.filter((x) => known.has(x) && x !== p.id);
    const tree = { meta, people, worldEvents: Array.isArray(t.worldEvents) ? t.worldEvents : undefined, dna: { composition: (t.dna && t.dna.composition) || [], haplogroups: Object.assign({}, t.dna && t.dna.haplogroups) } };
    if (!tree.meta.homePersonId || !known.has(tree.meta.homePersonId)) tree.meta.homePersonId = guessHome(people);
    return tree;
  }

  /** The youngest person who has no children in the tree is the likely "you". */
  function guessHome(people) {
    if (!people.length) return null;
    const hasKids = new Set();
    for (const p of people) for (const q of p.parents) hasKids.add(q);
    const leaves = people.filter((p) => !hasKids.has(p.id) && p.parents.length);
    const pool = leaves.length ? leaves : people;
    return pool.slice().sort((a, b) => (birthYear(b) ?? -1e9) - (birthYear(a) ?? -1e9))[0].id;
  }

  function birthEvent(p) { return p.events.find((e) => e.type === "birth") || null; }
  function deathEvent(p) { return p.events.find((e) => e.type === "death" || e.type === "burial") || null; }
  function birthYear(p) {
    const b = birthEvent(p);
    if (b && b.year != null) return b.year;
    const ys = p.events.map((e) => e.year).filter((y) => y != null);
    return ys.length ? Math.min(...ys) : null;
  }
  function deathYear(p) { const d = deathEvent(p); return d && d.year != null ? d.year : null; }

  /** Geocode every event that has a place but no coordinates. Returns unresolved place strings. */
  function geocodeTree(tree) {
    const missing = new Set();
    for (const p of tree.people) for (const e of p.events) {
      if (e.lat != null || !e.place) continue;
      const hit = geo.resolve(e.place);
      if (hit) { e.lat = hit.lat; e.lon = hit.lon; e.precision = hit.approximate ? hit.precision + " (approx.)" : hit.precision; }
      else missing.add(e.place);
    }
    return [...missing];
  }

  /** Map of id -> generation (0 = home person) for the home person's direct line. */
  function directLine(tree) {
    const byId = indexById(tree);
    const gen = new Map();
    const home = tree.meta.homePersonId;
    if (home && byId[home]) {
      const q = [[home, 0]];
      while (q.length) {
        const [id, g] = q.shift();
        if (gen.has(id) && gen.get(id) <= g) continue;
        gen.set(id, g);
        for (const pid of byId[id].parents) q.push([pid, g + 1]);
      }
    }
    for (const p of tree.people) if (p.direct && !gen.has(p.id)) gen.set(p.id, p.generation != null ? p.generation : 99);
    return gen;
  }

  function indexById(tree) { const m = {}; for (const p of tree.people) m[p.id] = p; return m; }

  /** Located events in time order (undated events are skipped). */
  function track(p) {
    return p.events
      .filter((e) => e.lat != null && e.year != null && MOVE_TYPES.has(e.type))
      .slice()
      .sort((a, b) => a.year - b.year || (EVENT_ORDER[a.type] ?? 5) - (EVENT_ORDER[b.type] ?? 5));
  }

  /** Where is this person at year y? Returns {lat, lon, moving, from, to, p} or null. */
  function positionAt(p, y, trk) {
    const t = trk || track(p);
    if (!t.length) return null;
    const b = birthYear(p);
    if (b != null && y < b) return null;
    if (y < t[0].year) {
      // Born, but the first located record comes later: show them at that
      // first known place and flag the position as inferred.
      return b == null ? null : { lat: t[0].lat, lon: t[0].lon, at: t[0], inferred: true };
    }
    let cur = t[0];
    for (let i = 1; i < t.length; i++) {
      const nx = t[i];
      const dur = Math.min(2, Math.max(0.4, nx.year - cur.year));
      const start = nx.year - dur;
      if (y < start) break;
      if (y < nx.year) {
        return { from: cur, to: nx, progress: (y - start) / dur, moving: true, at: cur };
      }
      cur = nx;
    }
    return { lat: cur.lat, lon: cur.lon, at: cur };
  }

  /** All dated events as a flat timeline, plus DNA waypoints, sorted by year. */
  function timeline(tree) {
    const out = [];
    for (const p of tree.people) for (const e of p.events) if (e.year != null) out.push({ year: e.year, person: p, event: e });
    for (const r of deepRoutes(tree)) for (const w of r.waypoints) out.push({ year: w.year, deep: r, waypoint: w });
    return out.sort((a, b) => a.year - b.year);
  }

  function deepRoutes(tree) {
    const h = (tree.dna && tree.dna.haplogroups) || {};
    const routes = [];
    const m = dna.routeFor(h.maternal, "mt");
    if (m) routes.push(Object.assign(m, { id: "deep-mt", line: "maternal", name: "Maternal line · mtDNA " + m.haplogroup }));
    const y = dna.routeFor(h.paternal, "Y");
    if (y) routes.push(Object.assign(y, { id: "deep-y", line: "paternal", name: "Paternal line · Y-DNA " + y.haplogroup }));
    return routes;
  }

  /** Is this person alive in year y? People with no death record are assumed
   * to live at most 100 years past their first record. */
  function aliveAt(p, y) {
    const b = birthYear(p);
    if (b == null || y < b) return false;
    const d = deathYear(p);
    return d != null ? y <= d : y <= b + 100;
  }

  /** World events in [from, to], each with the ids of relatives who were
   * alive and within the event's radius while it happened. Trees can add their
   * own events in tree.worldEvents (same shape as history.EVENTS). */
  function worldEvents(tree, from, to) {
    const list = history.EVENTS.concat(tree.worldEvents || []);
    const tracks = new Map(tree.people.map((p) => [p.id, track(p)]));
    return list
      .filter((e) => (e.end != null ? e.end : e.year) >= from && e.year <= to)
      .map((e) => {
        const end = e.end != null ? e.end : e.year;
        const global = e.lat == null || e.lon == null;
        const touches = [];
        if (!global) {
          const samples = [e.year, (e.year + end) / 2, end];
          for (const p of tree.people) {
            const hit = samples.some((y) => {
              if (!aliveAt(p, y)) return false;
              const pos = positionAt(p, y, tracks.get(p.id));
              const at = pos && (pos.moving ? pos.to : pos);
              return at && at.lat != null && history.haversineKm(at, e) <= (e.radius || 800);
            });
            if (hit) touches.push(p.id);
          }
        }
        return Object.assign({}, e, { end, global, touches });
      })
      .sort((a, b) => a.year - b.year);
  }

  /** Merge tree b into tree a (ids from b are prefixed when they collide). */
  function merge(a, b) {
    const taken = new Set(a.people.map((p) => p.id));
    const remap = {};
    for (const p of b.people) { let id = p.id; while (taken.has(id)) id = "m_" + id; remap[p.id] = id; taken.add(id); }
    const people = a.people.concat(b.people.map((p) => Object.assign({}, p, { id: remap[p.id], parents: p.parents.map((x) => remap[x] || x) })));
    const out = Object.assign({}, a, { people });
    out.dna = {
      composition: b.dna && b.dna.composition && b.dna.composition.length ? b.dna.composition : a.dna.composition,
      haplogroups: Object.assign({}, a.dna.haplogroups, b.dna && b.dna.haplogroups),
    };
    return out;
  }

  function generationLabel(g) {
    if (g === 0) return "You";
    if (g === 1) return "Parents";
    if (g === 2) return "Grandparents";
    if (g === 3) return "Great-grandparents";
    if (g >= 99) return "Direct line, generation not recorded";
    return (g - 2) + "× great-grandparents";
  }

  const api = { normalize, geocodeTree, worldEvents, aliveAt, directLine, indexById, track, positionAt, timeline, deepRoutes, merge,
    birthYear, deathYear, birthEvent, deathEvent, generationLabel, guessHome };
  if (isNode) module.exports = api;
  else (root.LM = root.LM || {}).model = api;
})(typeof window !== "undefined" ? window : globalThis);

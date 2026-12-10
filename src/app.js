/* Lineage Map: UI. Depends on d3, topojson, window.LM_WORLD, window.LM_PRESETS
 * and the LM.* modules (gazetteer, geocode, gedcom, csv, dna, model). */
(function () {
  "use strict";
  const { model, geocode, gedcom, csv, dna, share } = window.LM;
  const LM = window.LM;
  const NOW = new Date().getFullYear();
  const STORE_KEY = "lineage-map:v1";
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- state
  const S = {
    tree: null, label: "", key: "", line: new Map(), byId: {}, tracks: new Map(), tl: [], steps: [], deep: [], comp: [],
    unresolved: [], y: NOW, t: 1, playing: false, selected: null, filter: "all", search: "",
    scale: null, k: 1, layers: { direct: true, kin: true, deep: true, gone: true, world: true }, world: [],
  };

  // ---------------------------------------------------------------- storage (per-viewer convenience only)
  function saveLocal() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ label: S.label, tree: S.tree })); } catch (e) { /* storage unavailable */ }
  }
  function loadLocal() {
    try { const v = localStorage.getItem(STORE_KEY); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- map setup
  const svg = d3.select("#map");
  const world = svg.append("g").attr("class", "world");
  const gLand = world.append("g"), gComp = world.append("g"), gWorld = world.append("g"), gSeg = world.append("g"), gGlow = world.append("g").attr("class", "glow-layer"), gDeep = world.append("g"),
    gDots = world.append("g"), gLbl = world.append("g");
  const projection = d3.geoNaturalEarth1();
  const path = d3.geoPath(projection);
  const countries = topojson.feature(window.LM_WORLD, window.LM_WORLD.objects.countries).features
    .filter((f) => f.properties.name !== "Antarctica");
  geocode.addCountries(countries.map((f) => { const c = d3.geoCentroid(f); return { name: f.properties.name, lat: c[1], lon: c[0] }; }));
  const zoom = d3.zoom().scaleExtent([1, 60]).on("zoom", (ev) => {
    world.attr("transform", ev.transform);
    S.k = ev.transform.k;
    renderMap();
  });
  svg.call(zoom).on("dblclick.zoom", null);
  let W = 800, H = 500;

  /** Central meridian that keeps everyone on one side of the map's seam. */
  function centerLon(pts) {
    const lons = pts.map((p) => ((p.lon % 360) + 540) % 360 - 180).sort((a, b) => a - b);
    if (lons.length < 2) return 0;
    // Find the widest empty stretch of longitude; put the map's seam there.
    let gap = lons[0] + 360 - lons[lons.length - 1], mid = 180, wrap = true;
    for (let i = 1; i < lons.length; i++) {
      const g = lons[i] - lons[i - 1];
      if (g > gap) { gap = g; mid = lons[i - 1] + g / 2; wrap = false; }
    }
    // If the seam already sits in the empty stretch, keep the familiar view.
    return wrap ? 0 : ((mid + 360) % 360) - 180;
  }

  function layout() {
    arcCache.clear(); mergeCache.clear();
    const r = $("map").getBoundingClientRect();
    W = Math.max(320, r.width); H = Math.max(240, r.height);
    svg.attr("viewBox", `0 0 ${W} ${H}`);
    projection.rotate([-(S.tree ? centerLon(allPoints()) : 0), 0]);
    projection.fitExtent([[8, 8], [W - 8, H - 8]], { type: "Sphere" });
    gLand.selectAll("*").remove();
    gLand.append("path").attr("class", "graticule").attr("d", path(d3.geoGraticule10()));
    gLand.selectAll("path.country").data(countries).join("path").attr("class", "country").attr("d", path);
    zoom.translateExtent([[-W * 0.25, -H * 0.25], [W * 1.25, H * 1.25]]);
  }

  function fitTo(points, animate) {
    if (!points.length) { svg.transition().duration(animate ? 600 : 0).call(zoom.transform, d3.zoomIdentity); return; }
    const xy = points.map((p) => projection([p.lon, p.lat])).filter(Boolean);
    const [x0, x1] = d3.extent(xy, (d) => d[0]), [y0, y1] = d3.extent(xy, (d) => d[1]);
    const pad = 150;
    const k = Math.min(12, 0.88 / Math.max((x1 - x0 + pad) / W, (y1 - y0 + pad) / H));
    const tx = W / 2 - k * (x0 + x1) / 2, ty = H / 2 - k * (y0 + y1) / 2;
    const tr = d3.zoomIdentity.translate(tx, ty).scale(Math.max(1, k));
    (animate ? svg.transition().duration(700) : svg).call(zoom.transform, tr);
  }
  function allPoints() {
    const pts = [];
    for (const p of S.tree.people) for (const e of p.events) if (e.lat != null) pts.push(e);
    return pts;
  }

  // ---------------------------------------------------------------- time scale (deep time is compressed)
  function buildScale() {
    const ys = [];
    for (const p of S.tree.people) for (const e of p.events) if (e.year != null) ys.push(e.year);
    const recMin = ys.length ? Math.floor(Math.min(...ys) / 5) * 5 - 5 : NOW - 100;
    const recMax = Math.max(NOW, ys.length ? Math.ceil(Math.max(...ys)) : NOW);
    const deepYs = S.deep.flatMap((r) => r.waypoints.map((w) => w.year));
    const deepMin = deepYs.length ? Math.min(...deepYs) : null;
    const split = deepMin != null && deepMin < recMin ? 0.28 : 0;
    S.scale = {
      recMin, recMax, deepMin, split,
      toYear(t) {
        if (split && t < split) { const u = (split - t) / split; return recMin - (recMin - deepMin) * u * u * u; }
        const u = split ? (t - split) / (1 - split) : t;
        return recMin + (recMax - recMin) * u;
      },
      toT(y) {
        if (split && y < recMin) { const u = Math.cbrt((recMin - y) / (recMin - deepMin)); return Math.max(0, split - u * split); }
        const u = (y - recMin) / (recMax - recMin);
        return split + Math.min(1, Math.max(0, u)) * (1 - split);
      },
    };
  }

  function fmtYear(y, short) {
    if (y == null || !isFinite(y)) return "—";
    // A date partway through 1969 is still 1969.
    const r = Math.floor(y + 1e-6);
    if (r < 0) {
      const a = -r;
      const n = a >= 10000 ? Math.round(a / 1000) * 1000 : a >= 1000 ? Math.round(a / 100) * 100 : a;
      return (short ? "" : "≈ ") + n.toLocaleString("en-US") + " BCE";
    }
    if (r < 1000) return r + " CE";
    return String(r);
  }

  // ---------------------------------------------------------------- data lifecycle
  function loadTree(raw, label, key) {
    S.tree = model.normalize(raw);
    S.label = label || S.tree.meta.title || "Family tree";
    S.key = key || "custom";
    S.unresolved = model.geocodeTree(S.tree);
    S.selected = null;
    // Big trees leave thousands of departed rings behind; start with them hidden.
    S.layers.gone = S.tree.people.length <= 400;
    $("lyGone").checked = S.layers.gone;
    S.routeCount = 0;
    recompute();
    buildList();
    famBuild();
    layout();
    fitTo(allPoints(), false);
    setT(1);
    renderDetail();
    renderNotice();
    syncDataset();
  }

  function recompute() {
    S.byId = model.indexById(S.tree);
    S.line = model.directLine(S.tree);
    S.tracks = new Map(S.tree.people.map((p) => [p.id, model.track(p)]));
    // Lifespans are read every frame, so look them up once per data change.
    S.life = new Map(S.tree.people.map((p) => [p.id, { b: model.birthYear(p), d: model.deathYear(p) }]));
    S.deep = model.deepRoutes(S.tree);
    S.comp = dna.placeComposition(S.tree.dna.composition).filter((c) => !c.unplaced);
    S.tl = model.timeline(S.tree);
    buildScale();
    S.world = model.worldEvents(S.tree, S.scale.toYear(0), S.scale.recMax);
    buildSteps();
    renderTicks();
  }

  function changed(msg) {
    if (S.key !== "custom") { S.key = "custom"; S.label = S.label.replace(/ \(edited\)$/, "") + " (edited)"; }
    S.unresolved = model.geocodeTree(S.tree);
    recompute();
    buildList();
    famBuild();
    renderAll();
    renderNotice();
    syncDataset();
    saveLocal();
    if (msg) toast(msg);
  }

  const isDirect = (id) => S.line.has(id);
  const visible = (p) => (isDirect(p.id) ? S.layers.direct : S.layers.kin && S.filter !== "direct");

  function buildSteps() {
    const seen = new Map();
    for (const it of S.tl) {
      if (it.person && S.filter === "direct" && !isDirect(it.person.id)) continue;
      const k = Math.round(it.year * 100) / 100;
      if (!seen.has(k)) seen.set(k, it);
      else if (it.person && isDirect(it.person.id) && !(seen.get(k).person && isDirect(seen.get(k).person.id))) seen.set(k, it);
    }
    if (S.layers.world) for (const e of S.world) {
      const k = Math.round(e.year * 100) / 100;
      if (!seen.has(k)) seen.set(k, { year: e.year, world: e });
    }
    S.steps = [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([year, it]) => ({ year, it }));
  }

  // ---------------------------------------------------------------- rendering
  function setT(t) {
    S.t = Math.min(1, Math.max(0, t));
    S.y = S.scale.toYear(S.t);
    $("scrub").value = Math.round(S.t * 10000);
    renderAll();
  }
  function setYear(y) { setT(S.scale.toT(y)); }

  function renderAll() { renderCaption(); renderMap(); renderListState(); famState(); }

  function interp(a, b, p) { return d3.geoInterpolate([a.lon, a.lat], [b.lon, b.lat])(p); }
  const arcCache = new Map(), mergeCache = new Map();
  /** Full arcs never change until the projection does, so build them once. */
  function fullArc(key, a, b) {
    let d = arcCache.get(key);
    if (d === undefined) { d = arc(a, b, 1); arcCache.set(key, d); }
    return d;
  }
  function arc(a, b, p) {
    const f = d3.geoInterpolate([a.lon, a.lat], [b.lon, b.lat]);
    const n = Math.max(2, Math.ceil(24 * p));
    const coords = d3.range(n + 1).map((i) => f((i / n) * p));
    return path({ type: "LineString", coordinates: coords });
  }
  const same = (a, b) => Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

  // Gold traces stay bright for a few years after they're drawn, then fade to
  // a faint trail. Levels are rounded so finished arcs can still be merged.
  // Every finished route stays bright for a few years, then recedes to a faint
  // trail so the map shows what is happening now. Relatives recede further than
  // the direct line. The more routes on screen, the softer each finished one,
  // and choosing a person quiets everyone else's. Levels are rounded so finished
  // arcs can still be drawn as a handful of merged paths.
  const FADE_HOLD = 4, FADE_SPAN = 24, FADE_STEPS = 16;
  const FADE_FLOOR = { direct: 0.16, descent: 0.12, kin: 0.08 };
  function routeFade(age, kind, density, focusDim) {
    let o = 1;
    if (age > FADE_HOLD) {
      const u = Math.min(1, (age - FADE_HOLD) / FADE_SPAN);
      const eased = u * u * (3 - 2 * u); // smoothstep: gentle start and finish
      const floor = (FADE_FLOOR[kind] || 0.1) * density;
      // Density only deepens the fade: a move that just happened stays bright.
      o = 1 - (1 - floor) * Math.min(1, eased + (1 - density) * u);
    }
    o *= focusDim;
    return Math.max(0.04, Math.round(o * FADE_STEPS) / FADE_STEPS);
  }
  const goldFade = (age) => routeFade(age, "direct", 1, 1);

  function renderMap() {
    if (!S.tree) return;
    const y = S.y, k = S.k;
    const segs = [], dots = [], labels = [];
    const sel = S.selected;
    const narrow = W < 600;
    // Busy maps soften finished routes: about 30 on screen keep full strength.
    const density = Math.min(1, Math.sqrt(30 / Math.max(30, S.routeCount || 0)));
    const focusDim = sel ? 0.55 : 1;
    let routeCount = 0;
    const big = S.tree.people.length > 400;

    // Migrations for each person, drawn up to the current year.
    for (const p of S.tree.people) {
      if (!visible(p)) continue;
      const t = S.tracks.get(p.id) || [];
      const cls = isDirect(p.id) ? "direct" : "kin";
      const dy = S.life.get(p.id).d;
      for (let i = 1; i < t.length; i++) {
        const a = t[i - 1], b = t[i];
        if (same(a, b)) continue;
        const dur = Math.min(2, Math.max(0.4, b.year - a.year));
        const prog = (y - (b.year - dur)) / dur;
        if (prog <= 0) continue;
        routeCount++;
        const op = prog >= 1 && sel !== p.id ? routeFade(y - b.year, cls, density, focusDim) : 1;
        segs.push({ key: p.id + ":" + i, full: prog >= 1, op, d: prog >= 1 ? fullArc(p.id + ":" + i + ":" + a.lat + "," + a.lon + ">" + b.lat + "," + b.lon, a, b) : arc(a, b, prog), cls: "seg " + cls, glow: sel === p.id ? cls : null });
      }
      // Position marker.
      const pos = model.positionAt(p, y, t);
      if (pos) {
        const ll = pos.moving ? interp(pos.from, pos.to, pos.progress) : [pos.lon, pos.lat];
        const gone = dy != null && y > dy;
        if (gone && !S.layers.gone) continue;
        const scale = (big ? 0.6 : 1) * (narrow ? 0.85 : 1);
        dots.push({ id: p.id, ll, cls: "dot " + cls + (gone ? " gone" : "") + (pos.inferred ? " inferred" : ""), r: (isDirect(p.id) ? 5.5 : 4) * (gone ? 0.75 : 1) * scale, name: p.name, gone, direct: isDirect(p.id) });
      }
    }
    // Generational descent along the direct line: parent's place -> child's birthplace.
    if (S.layers.direct) {
      for (const p of S.tree.people) {
        if (!isDirect(p.id)) continue;
        const b = model.birthEvent(p);
        if (!b || b.lat == null || b.year == null) continue;
        for (const pid of p.parents) {
          if (!isDirect(pid)) continue;
          const par = S.byId[pid];
          const pb = model.birthEvent(par);
          if (!pb || pb.lat == null || same(pb, b)) continue;
          const prog = (y - b.year + 1) / 1;
          if (prog <= 0) continue;
          routeCount++;
          const op = prog >= 1 && sel !== p.id && sel !== pid ? routeFade(y - b.year, "descent", density, focusDim) : 1;
          segs.push({ key: "d:" + pid + ">" + p.id, full: prog >= 1, op, d: prog >= 1 ? fullArc("d:" + pid + ">" + p.id + ":" + pb.lat + "," + b.lat, pb, b) : arc(pb, b, prog), cls: "seg descent", glow: sel === p.id || sel === pid ? "descent" : null });
        }
      }
    }

    S.routeCount = routeCount;
    const merged = new Map();
    const moving = [];
    for (const sg of segs) {
      if (!sg.d) continue;
      if (sg.full) { const mk = sg.cls + "@" + sg.op; const m = merged.get(mk); if (m) m.push(sg.d); else merged.set(mk, [sg.d]); }
      else moving.push(sg);
    }
    // Rebuild a merged path only when its set of finished arcs has changed.
    const drawn = [...merged.entries()].map(([mk, ds]) => {
      const [cls, opS] = mk.split("@");
      const op = +opS;
      const sig = ds.length + "|" + ds[0].length + "|" + ds[ds.length - 1].length;
      const c = mergeCache.get(mk);
      if (c && c.sig === sig) return { key: "all:" + mk, cls, op, d: c.d };
      const d = ds.join("");
      mergeCache.set(mk, { sig, d });
      return { key: "all:" + mk, cls, op, d };
    }).concat(moving);
    // The selected person's routes: a soft blurred halo under a brighter, thicker line.
    const glows = segs.filter((sg) => sg.glow && sg.d);
    const halo = glows.map((sg) => ({ key: "h:" + sg.key, d: sg.d, cls: "glow-halo " + sg.glow }));
    const core = glows.map((sg) => ({ key: "c:" + sg.key, d: sg.d, cls: "glow-core " + sg.glow }));
    gGlow.selectAll("path").data(halo.concat(core), (d) => d.key).join("path")
      .attr("class", (d) => d.cls).attr("d", (d) => d.d)
      .style("filter", (d) => (d.cls.startsWith("glow-halo") ? `blur(${(3 / k).toFixed(3)}px)` : null));
    gSeg.selectAll("path").data(drawn, (d) => d.key).join("path").attr("class", (d) => d.cls)
      .each(function (d) {
        if (this.__d !== d.d) { this.setAttribute("d", d.d); this.__d = d.d; }
        // stroke-opacity multiplies with the class's own opacity, so the fade sits on top of the style.
        const so = d.op != null && d.op < 1 ? String(d.op) : "";
        if (this.__so !== so) { this.style.strokeOpacity = so; this.__so = so; }
      });

    // Deep DNA lineages.
    const deepSegs = [], heads = [];
    if (S.layers.deep) {
      for (const r of S.deep) {
        const w = r.waypoints;
        let head = null;
        for (let i = 1; i < w.length; i++) {
          const a = w[i - 1], b = w[i];
          const prog = (y - a.year) / (b.year - a.year);
          if (prog <= 0) break;
          deepSegs.push({ key: r.id + i, d: arc(a, b, Math.min(1, prog)), cls: "seg deep " + r.line + (y > w[w.length - 1].year + 300 && y > S.scale.recMin ? " past" : "") });
          head = prog < 1 ? { ll: interp(a, b, prog), to: b } : { ll: [b.lon, b.lat], to: b };
        }
        if (!head && y >= w[0].year) head = { ll: [w[0].lon, w[0].lat], to: w[0] };
        if (head && y < S.scale.recMin + 1) heads.push({ id: r.id, ll: head.ll, text: (r.line === "maternal" ? "mtDNA " : "Y-DNA ") + r.haplogroup + " · " + head.to.place });
      }
    }
    gDeep.selectAll("path").data(deepSegs, (d) => d.key).join("path").attr("class", (d) => d.cls).attr("d", (d) => d.d);

    // World events happening now.
    const wev = activeWorld().filter((e) => !e.global);
    const wsel = gWorld.selectAll("g.w").data(wev, (d) => d.id).join((en) => { const g = en.append("g").attr("class", "w"); g.append("circle").attr("class", "wev"); g.append("circle").attr("class", "wev-core"); g.append("title"); return g; });
    wsel.attr("transform", (d) => { const p = projection([d.lon, d.lat]); return `translate(${p[0]},${p[1]})`; });
    wsel.select("circle.wev").attr("class", (d) => "wev" + (d.touches.length ? " touch" : "")).attr("r", 13 / k);
    wsel.select("circle.wev-core").attr("r", 2.5 / k);
    wsel.select("title").text((d) => spanText(d) + " · " + d.title);

    // Ancestry composition regions.
    const comp = S.layers.deep ? S.comp : [];
    gComp.selectAll("circle").data(comp, (d) => d.label).join("circle").attr("class", "comp")
      .attr("cx", (d) => projection([d.lon, d.lat])[0]).attr("cy", (d) => projection([d.lon, d.lat])[1])
      .attr("r", (d) => (6 + Math.sqrt(d.pct) * 4.2) / k)
      .attr("opacity", y < S.scale.recMin ? 0.3 : 0.6);
    const compLbl = comp.filter((d) => d.pct >= (narrow ? 15 : 3)).map((d) => ({ key: "c:" + d.label, ll: [d.lon, d.lat], text: d.label + " " + Math.round(d.pct) + "%", cls: "comp-label", dy: (6 + Math.sqrt(d.pct) * 4.2 + 12) / k }));

    // Spread overlapping markers in a small spiral.
    const buckets = new Map();
    for (const d of dots) {
      const xy = projection(d.ll);
      const key = Math.round((xy[0] * k) / 7) + "," + Math.round((xy[1] * k) / 7);
      const n = buckets.get(key) || 0;
      buckets.set(key, n + 1);
      const ang = n * 2.4, rad = n ? (5 + 3.5 * Math.sqrt(n)) / k : 0;
      d.x = xy[0] + Math.cos(ang) * rad; d.y = xy[1] + Math.sin(ang) * rad;
    }
    dots.sort((a, b) => (a.gone - b.gone) || (a.direct - b.direct));
    const setIf = (el, name, v) => { const key = "__" + name; if (el[key] !== v) { el.setAttribute(name, v); el[key] = v; } };
    gDots.selectAll("circle.dot").data(dots, (d) => d.id)
      .join((en) => en.append("circle").attr("data-id", (d) => d.id).call((c) => c.append("title").text((d) => d.name)))
      .each(function (d) {
        setIf(this, "class", d.cls); setIf(this, "cx", d.x.toFixed(2)); setIf(this, "cy", d.y.toFixed(2)); setIf(this, "r", (d.r / k).toFixed(3));
      });
    const selDot = dots.find((d) => d.id === sel);
    gDots.selectAll("circle.ring").data(selDot ? [selDot] : []).join("circle").attr("class", "ring")
      .attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("r", 10 / k);
    gDots.selectAll("rect.deep-head").data(heads, (d) => d.id).join("rect").attr("class", "deep-head")
      .attr("width", 9 / k).attr("height", 9 / k)
      .attr("transform", (d) => { const p = projection(d.ll); return `translate(${p[0]},${p[1] - 6.4 / k}) rotate(45)`; });

    // Labels: selected person, living direct ancestors (when few), DNA heads.
    const liveDirect = dots.filter((d) => d.direct && !d.gone);
    const selD = dots.find((d) => d.id === sel);
    if (selD) labels.push({ key: selD.id, x: selD.x, y: selD.y, text: selD.name, cls: "lbl" });
    for (const d of dots) {
      if (d.id !== sel && d.direct && !d.gone && liveDirect.length <= (narrow ? 4 : 14)) labels.push({ key: d.id, x: d.x, y: d.y, text: d.name, cls: "lbl" });
    }
    for (const h of heads) { const p = projection(h.ll); labels.push({ key: h.id, x: p[0], y: p[1], text: h.text, cls: "lbl deep" }); }
    for (const e of wev) { if (narrow && !e.touches.length) continue; const p = projection([e.lon, e.lat]); labels.push({ key: "w:" + e.id, x: p[0] + 6 / k, y: p[1] + 18 / k, text: e.title, cls: "lbl world" }); }
    for (const c of compLbl) { const p = projection(c.ll); labels.push({ key: c.key, x: p[0], y: p[1] + c.dy - 12 / k, text: c.text, cls: c.cls, center: true }); }
    // Greedy placement in screen space: earlier labels win, overlapping ones are dropped.
    const placed = [];
    // Labels that would run off the map's right edge flip to the left of their marker.
    const tr = d3.zoomTransform(svg.node());
    const shown = labels.filter((l) => {
      const w = l.text.length * 6.6 + 6, h = 15;
      if (!l.center && tr.x + l.x * k + 9 + w > W - 6) l.flip = true;
      const x = l.center ? l.x * k - w / 2 : l.flip ? l.x * k - 9 - w : l.x * k + 9, y = l.y * k - 11;
      const sx = tr.x + x; // screen position: a label that still won't fit is left out
      if (sx < 4 || sx + w > W - 4) return false;
      if (placed.some((b) => x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y)) return false;
      placed.push({ x, y, w, h });
      return true;
    });
    gLbl.selectAll("text").data(shown, (d) => d.key).join("text").attr("class", (d) => d.cls)
      .attr("x", (d) => d.x + (d.center ? 0 : (d.flip ? -9 : 9) / k)).attr("y", (d) => d.y + 4 / k)
      .attr("text-anchor", (d) => (d.center ? "middle" : d.flip ? "end" : "start"))
      .style("font-size", (d) => (d.cls === "comp-label" ? 11 : 12) / k + "px").style("stroke-width", 3.5 / k + "px").text((d) => d.text);
  }

  function describe(it) {
    if (it.world) return `<b>${esc(it.world.title)}</b>`;
    if (it.deep) return `<b>${esc(it.deep.line === "maternal" ? "Maternal" : "Paternal")} line</b> (${esc(it.deep.haplogroup)}) reaches ${esc(it.waypoint.place)}`;
    const e = it.event, p = it.person;
    const verbs = { birth: "is born", death: "dies", burial: "is buried", emigration: "emigrates from", immigration: "arrives in", residence: "lives in", military: "serves at", marriage: "marries in", education: "studies in", census: "is recorded in", naturalization: "is naturalized in",
      occupation: "works in", christening: "is christened in", baptism: "is baptised in", graduation: "graduates in", arrival: "arrives in", adoption: "is adopted in",
      move: "moves to", flight: "flees to", deportation: "is deported to", internment: "is interned at", release: "is released from", job: "works in", travel: "travels to", document: "receives papers in", departure: "leaves", engagement: "gets engaged in", divorce: "divorces in", name_change: "changes the family name in", religious: "marks a religious milestone in", retirement: "retires in" };
    const v = verbs[e.type] || e.type;
    let vv = v;
    if (/ in$/.test(vv) && /\b(island|garden|harbou?r)\b/i.test(e.place.split(",")[0])) vv = vv.replace(/ in$/, " at");
    const where = e.place ? (e.type === "birth" || e.type === "death" || e.type === "burial" ? " in " : " ") + esc(e.place) : "";
    return `<b>${esc(p.name)}</b> ${esc(vv)}${where}${e.note ? ` · <span>${esc(e.note)}</span>` : ""}`;
  }

  function renderCaption() {
    $("capYear").textContent = fmtYear(S.y);
    // Most recent event at or just before the current year.
    // The latest family record (world events have their own card below).
    let best = null;
    for (const s of S.steps) { if (s.year <= S.y + 0.001) { if (!s.it.world) best = s; } else break; }
    const recent = best && S.y - best.year < (S.y < S.scale.recMin ? 1e6 : 6);
    $("capWhat").innerHTML = recent && !best.it.world ? `<span class="mono">${fmtYear(best.year, true)}</span> · ${describe(best.it)}` : "";
    const act = activeWorld().slice(0, 2);
    $("capWorld").innerHTML = act.length ? `<span class="ttl">Meanwhile in the world</span>` + act.map((e) => {
      const who = e.touches.filter((id) => S.byId[id] && (S.filter !== "direct" || isDirect(id))).map((id) => S.byId[id].name);
      const tch = who.length ? `<span class="tch">Your family nearby: ${esc(who.slice(0, 3).join(", "))}${who.length > 3 ? " and " + (who.length - 3) + " more" : ""}</span>` : "";
      return `<div><span class="wy">${esc(spanText(e))}</span> <b>${esc(e.title)}</b><span class="wtext">. ${esc(e.text)}</span>${tch}</div>`;
    }).join("") : "";
  }

  function spanText(e) {
    const a = fmtYear(Math.floor(e.year), true), b = fmtYear(Math.floor(e.end), true);
    return e.end - e.year >= 1 && a !== b ? a.replace(" BCE", "") + "–" + b : a;
  }

  /** World events on screen now: those touching the family first, then newest. */
  function activeWorld() {
    if (!S.layers.world) return [];
    return S.world.filter((e) => LM.history.isActive(e, S.y))
      .sort((a, b) => (b.touches.length > 0) - (a.touches.length > 0) || b.year - a.year);
  }

  function renderTicks() {
    const el = $("ticks");
    const w = el.getBoundingClientRect().width || 600;
    const t = d3.select(el).attr("viewBox", `0 0 ${w} 24`);
    const marks = S.steps.filter((s) => !s.it.world).map((s) => ({ x: S.scale.toT(s.year) * w, cls: s.it.deep ? "deep" : isDirect(s.it.person.id) ? "direct" : "kin", key: s.year }));
    const spans = S.layers.world ? S.world.map((e) => { const x0 = S.scale.toT(e.year) * w, x1 = S.scale.toT(e.end) * w; return { key: e.id, x: x0, w: Math.max(2, x1 - x0), touch: e.touches.length > 0, title: spanText(e) + " · " + e.title }; }) : [];
    t.selectAll("rect.world").data(spans, (d) => d.key).join((en) => { const r = en.append("rect"); r.append("title"); return r; })
      .attr("class", (d) => "tick world" + (d.touch ? " touch" : "")).attr("x", (d) => d.x).attr("y", 19).attr("width", (d) => d.w).attr("height", 4)
      .select("title").text((d) => d.title);
    t.selectAll("rect.fam").data(marks, (d) => d.key).join("rect").attr("class", (d) => "fam tick " + d.cls)
      .attr("x", (d) => d.x - 1).attr("y", (d) => (d.cls === "kin" ? 8 : 3)).attr("width", 2).attr("height", (d) => (d.cls === "kin" ? 8 : 13));
    const split = S.scale.split;
    t.selectAll("line").data(split ? [split] : []).join("line").attr("class", "era-line").attr("x1", (d) => d * w).attr("x2", (d) => d * w).attr("y1", 0).attr("y2", 24);
    $("scaleStart").textContent = fmtYear(S.scale.toYear(0), true);
    $("scaleMid").textContent = split ? "records begin " + fmtYear(S.scale.recMin) : fmtYear(S.scale.toYear(0.5), true);
    $("scaleEnd").textContent = fmtYear(S.scale.recMax);
  }

  // ---------------------------------------------------------------- people ledger
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function lifespan(p) {
    const b = model.birthEvent(p), d = model.deathEvent(p);
    const by = model.birthYear(p);
    // No birth record: genealogists write "fl." (flourished) with the first known year.
    const bs = by == null ? "?" : b ? (b.est ? "~" : "") + fmtYear(by, true) : "fl. " + fmtYear(by, true);
    const ds = d && d.year != null ? (d.est ? "~" : "") + fmtYear(d.year, true) : "";
    return ds ? bs + "–" + ds : bs;
  }
  function placeLine(p) {
    const t = S.tracks.get(p.id) || [];
    const first = t.length ? t[0] : p.events.find((e) => e.place);
    const last = t.length ? t[t.length - 1] : [...p.events].reverse().find((e) => e.place);
    if (!first) return "No places recorded";
    const a = first.place.split(",")[0], b = last && last !== first ? last.place.split(",")[0] : "";
    return (b && b !== a ? a + " → " + b : a) + (t.length ? "" : " · not on map");
  }

  function buildList() {
    const q = S.search.trim().toLowerCase();
    const match = (p) => !q || p.name.toLowerCase().includes(q) || p.events.some((e) => (e.place || "").toLowerCase().includes(q));
    const direct = S.tree.people.filter((p) => isDirect(p.id) && match(p));
    const kin = S.filter === "direct" ? [] : S.tree.people.filter((p) => !isDirect(p.id) && match(p));
    const groups = d3.groups(direct, (p) => S.line.get(p.id)).sort((a, b) => a[0] - b[0]);
    const byBirth = (a, b) => (model.birthYear(a) ?? 9999) - (model.birthYear(b) ?? 9999);
    let html = "";
    const row = (p, cls) => `<button type="button" class="row" data-id="${esc(p.id)}"><span class="pip ${cls}"></span>
      <span class="nm">${esc(p.name)}${p.est ? '<span class="badge">est.</span>' : ""}</span><span class="yr">${esc(lifespan(p))}</span>
      <span class="pl">${esc(placeLine(p))}</span></button>`;
    for (const [g, ps] of groups) html += `<div class="group"><h3><span>${esc(model.generationLabel(g))}</span><span>${ps.length}</span></h3>${ps.sort(byBirth).map((p) => row(p, "direct")).join("")}</div>`;
    if (kin.length) html += `<div class="group"><h3><span>Other relatives</span><span>${kin.length}</span></h3>${kin.sort(byBirth).map((p) => row(p, "kin")).join("")}</div>`;
    if (S.deep.length && !q) {
      html += `<div class="group"><h3><span>Deep ancestry (DNA)</span><span>${S.deep.length}</span></h3>` + S.deep.map((r) => `<button type="button" class="row" data-deep="${r.id}"><span class="pip deep"></span>
        <span class="nm">${esc(r.name)}</span><span class="yr">${esc(fmtYear(r.waypoints[0].year, true))}</span>
        <span class="pl">${esc(r.waypoints.map((w) => w.place).filter((x, i, a) => x !== a[i - 1]).join(" → "))}</span></button>`).join("") + "</div>";
    }
    if (!html) html = `<p class="empty">${q ? "No one matches “" + esc(q) + "”." : "No people yet. Import a GEDCOM or add the first person."}</p>`;
    $("list").innerHTML = html;
    S.rows = null;
    $("countLabel").textContent = S.tree.people.length + " people · " + S.line.size + " direct";
    renderListState();
  }

  function renderListState() {
    const y = S.y;
    if (!S.rows) S.rows = [...$("list").querySelectorAll(".row[data-id]")];
    for (const el of S.rows) {
      const p = S.byId[el.dataset.id];
      if (!p) continue;
      const { b, d } = S.life.get(p.id);
      el.classList.toggle("unborn", b != null && y < b);
      el.classList.toggle("gone", d != null && y > d);
      el.classList.toggle("alive", b != null && y >= b && (d == null || y <= d));
      el.classList.toggle("sel", p.id === S.selected);
    }
  }

  function select(id, jump) {
    S.selected = id;
    const p = S.byId[id];
    if (p && jump) {
      const b = model.birthYear(p);
      if (b != null && (S.y < b || jump === "force")) setYear(b);
    }
    renderDetail();
    renderAll();
    const el = $("list").querySelector(`.row[data-id="${CSS.escape(id)}"]`);
    if (el) el.scrollIntoView({ block: "nearest" });
  }

  /** World events this person lived near, as a short list. */
  function histFor(p) {
    const hs = S.world.filter((e) => e.touches.includes(p.id));
    if (!hs.length) return "";
    return `<h5>History around them</h5>` + hs.map((e) => `<div class="ev hist"><span class="y">${esc(spanText(e))}</span><span><span class="t">${esc(e.title)}</span></span><span class="n">${esc(e.text)}</span></div>`).join("");
  }

  function renderDetail() {
    const el = $("detail");
    const p = S.selected && S.byId[S.selected];
    if (!p) { el.hidden = true; el.innerHTML = ""; return; }
    const g = S.line.get(p.id);
    const rel = g != null ? (g === 0 ? "Home person" : model.generationLabel(g).replace(/s$/, "") + " · direct line") : "Relative" + (p.relation ? " · " + p.relation : "");
    const evs = p.events.slice().sort((a, b) => (a.year ?? 1e9) - (b.year ?? 1e9)).map((e) => `<div class="ev"><span class="y">${e.year != null ? (e.est ? "~" : "") + esc(fmtYear(e.year, true)) : "—"}</span>
      <span><span class="t">${esc(e.type)}</span>${e.place ? " · " + esc(e.place) : ""}${e.lat == null && e.place ? '<span class="badge">not placed</span>' : ""}${e.precision && /approx|country|region/.test(e.precision) ? '<span class="badge">' + esc(e.precision.replace(" (approx.)", "")) + " level</span>" : ""}</span>
      ${e.note ? `<span class="n">${esc(e.note)}</span>` : ""}${e.url ? `<span class="n"><a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${esc(e.source || "Source")} ↗</a></span>` : ""}</div>`).join("");
    el.innerHTML = `<h4>${esc(p.name)}</h4><div class="rel">${esc(rel)} · ${esc(lifespan(p))}</div>
      ${p.notes ? `<p>${esc(p.notes)}</p>` : ""}${evs || '<p class="muted">No events yet.</p>'}
      ${(p.links || []).length ? `<h5 class="rec">Records</h5>` + p.links.map((l) => `<div class="ev rec"><span class="y">↗</span><span><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a></span>${l.note ? `<span class="n">${esc(l.note)}</span>` : ""}</div>`).join("") : ""}
      ${histFor(p)}
      <div class="acts"><button class="btn" type="button" data-act="edit">Edit</button>
      <button class="btn" type="button" data-act="focus">Show on map</button>
      ${g === 0 ? "" : '<button class="btn" type="button" data-act="home">Trace lineage from here</button>'}
      <button class="btn ghost" type="button" data-act="close">Close</button></div>`;
    el.hidden = false;
  }

  // ---------------------------------------------------------------- playback & stepping
  let raf = 0, last = 0;
  function play(on) {
    S.playing = on;
    $("play").textContent = on ? "❚❚ Pause" : "▶ Play";
    cancelAnimationFrame(raf);
    if (!on) return;
    if (S.t >= 0.999) setT(0);
    last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const speed = +$("speed").value;
      // Deep time plays in ~12 s, recorded history in ~45 s at normal speed.
      const span = S.t < S.scale.split ? 12 : 45;
      const share = S.t < S.scale.split ? S.scale.split : 1 - S.scale.split;
      setT(S.t + (dt * speed * share) / span);
      if (S.t >= 1) { play(false); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }
  function step(dir) {
    play(false);
    const y = S.y;
    const s = dir > 0 ? S.steps.find((x) => x.year > y + 0.005) : [...S.steps].reverse().find((x) => x.year < y - 0.005);
    if (!s) return;
    setYear(s.year);
    if (s.it.person) { S.selected = s.it.person.id; renderDetail(); renderAll(); const el = $("list").querySelector(`.row[data-id="${CSS.escape(s.it.person.id)}"]`); if (el) el.scrollIntoView({ block: "nearest" }); }
  }

  // ---------------------------------------------------------------- import
  function readFile(f, buf) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; if (buf) r.readAsArrayBuffer(f); else r.readAsText(f); }); }

  async function handleFiles(picked) {
    let tree = null, dnaHits = 0;
    const notes = [];
    // A .zip (23andMe's Ancestry Composition download, or a zipped GEDCOM) is opened here, in the browser.
    const files = [];
    for (const f of picked) {
      if (/\.zip$/i.test(f.name)) {
        try {
          const inner = await share.unzip(await readFile(f, true));
          if (!inner.length) notes.push("No tree or DNA files inside " + f.name);
          files.push(...inner);
        } catch (e) { notes.push("Couldn't open " + f.name + " (" + e.message + ")"); }
      } else files.push({ name: f.name, text: await readFile(f) });
    }
    for (const f of files) {
      const text = f.text;
      const name = f.name.toLowerCase();
      try {
        if (name.endsWith(".ged") || name.endsWith(".gedcom") || /^﻿?0\s+HEAD/.test(text)) {
          const t = gedcom.parse(text); t.meta.title = f.name.replace(/\.(ged|gedcom)$/i, "");
          tree = tree ? model.merge(model.normalize(tree), model.normalize(t)) : t; notes.push(t.people.length + " people from " + f.name);
        } else if (name.endsWith(".json")) {
          const j = JSON.parse(text);
          if (share.is23andMeTree(j)) notes.push(f.name + " is a 23andMe relatives tree: it lists DNA matches but no places or dates, so there is nothing to map. Export a GEDCOM from Ancestry, MyHeritage or FamilySearch instead");
          else if (j.people) { tree = tree ? model.merge(model.normalize(tree), model.normalize(j)) : j; notes.push(j.people.length + " people from " + f.name); }
          else throw new Error("no people list");
        } else {
          const head = text.split(/\r?\n/, 1)[0].toLowerCase();
          if (head.includes("name") && (head.includes("birth") || head.includes("father") || head.includes("id"))) {
            const t = csv.parse(text); tree = tree ? model.merge(model.normalize(tree), model.normalize(t)) : t; notes.push(t.people.length + " people from " + f.name);
          } else {
            const d = dna.parse(text);
            if (d.warnings.length) notes.push(d.warnings[0]);
            if (d.composition.length || d.haplogroups.maternal || d.haplogroups.paternal) { pendingDna(d); dnaHits++; notes.push("DNA results from " + f.name); }
            else if (!d.warnings.length) notes.push("Couldn't read " + f.name);
          }
        }
      } catch (e) { notes.push("Couldn't read " + f.name + " (" + e.message + ")"); }
    }
    if (tree) {
      if ($("modeReplace").checked) loadTree(tree, tree.meta && tree.meta.title, "custom");
      else { S.tree = model.merge(S.tree, model.normalize(tree)); changed(); }
      saveLocal();
    }
    if (dnaHits) flushDna();
    if (tree || dnaHits) $("dlgImport").close();
    toast(notes.join(" · ") || "Nothing imported");
  }

  let dnaQueue = [];
  function pendingDna(d) { dnaQueue.push(d); }
  function flushDna() {
    for (const d of dnaQueue) {
      if (d.composition.length) S.tree.dna.composition = d.composition;
      Object.assign(S.tree.dna.haplogroups, d.haplogroups);
    }
    dnaQueue = [];
    changed();
  }

  function applyDnaForm() {
    const d = dna.parse($("dnaText").value);
    if ($("hapM").value.trim()) d.haplogroups.maternal = $("hapM").value.trim();
    if ($("hapP").value.trim()) d.haplogroups.paternal = $("hapP").value.trim();
    if (!d.composition.length && !d.haplogroups.maternal && !d.haplogroups.paternal) {
      toast(d.warnings[0] || "No percentages or haplogroups found. Paste lines like “Italian 24%”.");
      return;
    }
    pendingDna(d);
    flushDna();
    const placed = dna.placeComposition(d.composition);
    const miss = placed.filter((c) => c.unplaced).map((c) => c.label);
    $("dlgImport").close();
    setT(0);
    toast("Added " + d.composition.length + " DNA region" + (d.composition.length === 1 ? "" : "s") + (d.haplogroups.maternal || d.haplogroups.paternal ? " and haplogroup lineages" : "") + (miss.length ? ". Not placed: " + miss.join(", ") : ""));
  }

  // ---------------------------------------------------------------- editing
  let editing = null, delArmed = false;
  function openEdit(id) {
    editing = id ? S.byId[id] : null;
    delArmed = false;
    $("eDelete").textContent = "Delete person";
    $("eDelete").hidden = !editing;
    $("editTitle").textContent = editing ? "Edit " + editing.name : "Add a person";
    $("eName").value = editing ? editing.name : "";
    $("eSex").value = editing ? editing.sex : "";
    $("eRel").value = editing ? editing.relation || "" : "";
    $("eNotes").value = editing ? editing.notes : "";
    $("eEvents").value = editing ? editing.events.map((e) => [(e.est ? "~" : "") + (e.year != null ? Math.round(e.year * 100) / 100 : ""), e.type, e.place, e.note || ""].join(" | ").replace(/( \| )+$/, "")).join("\n") : "";
    const opts = (sex) => `<option value="">Not recorded</option>` + S.tree.people.filter((p) => !editing || p.id !== editing.id).filter((p) => !sex || !p.sex || p.sex === sex)
      .sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(lifespan(p))})</option>`).join("");
    $("eFather").innerHTML = opts("M"); $("eMother").innerHTML = opts("F");
    if (editing) {
      for (const pid of editing.parents) { const par = S.byId[pid]; if (!par) continue; if (par.sex === "F") $("eMother").value = pid; else if (par.sex === "M" || !$("eFather").value) $("eFather").value = pid; else $("eMother").value = pid; }
    } else if (S.selected) {
      // New people are often a parent of whoever is selected.
    }
    $("dlgEdit").showModal();
    $("eName").focus();
  }
  function parseEventLines(text) {
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const [ys, type, place, note] = l.split("|").map((x) => (x || "").trim());
      const est = /^~|abt|about|c\./i.test(ys);
      const m = ys.match(/-?\d+(\.\d+)?/);
      let year = m ? parseFloat(m[0]) : null;
      if (year != null && /bce|bc/i.test(ys)) year = -Math.abs(year);
      const ev = { type: (type || "residence").toLowerCase(), year, est, place: place || "" };
      if (note) ev.note = note;
      return ev;
    });
  }
  function saveEdit() {
    const name = $("eName").value.trim();
    if (!name) { $("eName").focus(); toast("Give this person a name first."); return; }
    const events = parseEventLines($("eEvents").value);
    // Keep stored coordinates for unchanged places.
    if (editing) for (const e of events) { const old = editing.events.find((o) => o.place === e.place && o.lat != null); if (old) { e.lat = old.lat; e.lon = old.lon; e.precision = old.precision; } }
    const parents = [$("eFather").value, $("eMother").value].filter(Boolean);
    let p = editing;
    if (!p) {
      p = { id: "p" + Date.now().toString(36), name, sex: "", parents: [], events: [], notes: "" };
      S.tree.people.push(p);
      if (!S.tree.meta.homePersonId) S.tree.meta.homePersonId = p.id;
    }
    Object.assign(p, { name, sex: $("eSex").value, relation: $("eRel").value.trim(), notes: $("eNotes").value.trim(), parents, events, est: events.some((e) => e.est) && p.est });
    $("dlgEdit").close();
    S.selected = p.id;
    changed("Saved " + name);
    renderDetail();
  }
  function deleteEdit() {
    if (!editing) return;
    if (!delArmed) { delArmed = true; $("eDelete").textContent = "Click again to delete"; return; }
    const id = editing.id;
    S.tree.people = S.tree.people.filter((p) => p.id !== id);
    for (const p of S.tree.people) p.parents = p.parents.filter((x) => x !== id);
    if (S.tree.meta.homePersonId === id) S.tree.meta.homePersonId = model.guessHome(S.tree.people);
    S.selected = null;
    $("dlgEdit").close();
    changed("Deleted " + editing.name);
    renderDetail();
  }

  // ---------------------------------------------------------------- unplaced places & online lookup
  function renderNotice() {
    const n = S.unresolved.length;
    $("notice").innerHTML = n ? `<button class="btn" type="button" id="btnPlaces">${n} place${n > 1 ? "s" : ""} not on the map</button>` : "";
    if (n) $("btnPlaces").onclick = () => { $("placeList").innerHTML = S.unresolved.map((p) => `<span class="pill">${esc(p)}</span>`).join(""); $("dlgPlaces").showModal(); };
  }
  async function lookupOnline() {
    const btn = $("btnLookup");
    btn.disabled = true;
    let found = 0;
    try {
      for (const place of S.unresolved.slice()) {
        btn.textContent = "Looking up " + place.split(",")[0] + "…";
        const hit = await geocode.resolveOnline(place);
        if (hit) found++;
        await new Promise((r) => setTimeout(r, 1100)); // OpenStreetMap asks for at most one request a second
      }
      toast(found ? "Placed " + found + " more location" + (found > 1 ? "s" : "") : "OpenStreetMap didn't recognise these either. Try a nearby town.");
    } catch (e) {
      toast("Online lookup isn't available here. Open the downloaded HTML file in a browser, or edit the place names.");
    }
    btn.disabled = false; btn.textContent = "Look up on OpenStreetMap";
    $("dlgPlaces").close();
    changed();
  }

  // ---------------------------------------------------------------- export
  function openExport() {
    const clean = JSON.parse(JSON.stringify(S.tree));
    $("exportText").value = JSON.stringify(clean, null, 2);
    $("dlgExport").showModal();
  }

  // ---------------------------------------------------------------- datasets
  const PRESETS = window.LM_PRESETS || [];
  function syncDataset() {
    const saved = loadLocal();
    const opts = PRESETS.map((p) => `<option value="preset:${esc(p.key)}">${esc(p.label)}</option>`);
    if (saved && saved.tree) opts.push(`<option value="saved">${esc(saved.label || "Your saved tree")}</option>`);
    if (S.key === "shared") opts.push(`<option value="shared">${esc(S.label)} (shared link)</option>`);
    $("dataset").innerHTML = opts.join("");
    $("dataset").value = S.key === "custom" ? "saved" : S.key === "shared" ? "shared" : "preset:" + S.key;
  }

  // ---------------------------------------------------------------- toast
  let toastT = 0;
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 5200);
  }

  // ---------------------------------------------------------------- story mode
  // Auto-tours the direct line, oldest ancestor first: fly to each person,
  // play their years, tell their story, then hand on to the next generation.
  const reduceMotion = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } })();
  const ST = { on: false, paused: false, token: 0, chapters: [], i: 0 };

  function storyChapters() {
    const chs = [];
    if (S.deep.length) chs.push({ kind: "deep" });
    const people = S.tree.people
      .filter((p) => isDirect(p.id) && S.life.get(p.id).b != null && (S.tracks.get(p.id) || []).length)
      .sort((a, b) => S.life.get(a.id).b - S.life.get(b.id).b);
    for (const p of people) chs.push({ kind: "person", p });
    chs.push({ kind: "end" });
    return chs;
  }

  const VERBS = { birth: "was born in", christening: "was christened in", baptism: "was baptised in", residence: "lived in",
    immigration: "arrived in", emigration: "set out from", naturalization: "was naturalized in", census: "was counted in the census in",
    military: "served at", education: "studied in", graduation: "graduated in", marriage: "married in", occupation: "worked in",
    arrival: "arrived in", departure: "left", death: "died in", burial: "was buried in", retirement: "retired in",
    move: "moved to", flight: "fled to", deportation: "was deported to", internment: "was interned at", release: "was released from",
    job: "worked in", travel: "travelled to", document: "received papers in", engagement: "got engaged in", divorce: "divorced in",
    name_change: "changed the family name in", religious: "marked a religious milestone in", adoption: "was adopted in" };
  const yr = (e) => (e.est ? "around " : "") + fmtYear(Math.floor(e.year), true);
  const short = (pl) => pl.split(",").slice(0, 2).join(",").trim();

  function narrate(p) {
    const evs = p.events.filter((e) => e.year != null && e.place).sort((a, b) => a.year - b.year);
    const first = (p.name.split(" ")[0] || p.name).replace(/\(.*/, "").trim() || p.name;
    const lines = evs.map((e, i) => {
      let v = VERBS[e.type] || e.type + " in";
      if (/ in$/.test(v) && /\b(island|garden|harbou?r|beach|camp|fort)\b/i.test(short(e.place))) v = v.replace(/ in$/, " at");
      // Alternate name and pronoun so the paragraph doesn't repeat the name every sentence.
      const pron = p.sex === "F" ? "she" : p.sex === "M" ? "he" : "";
      const who = i === 0 || !(i % 2) || !pron ? esc(i === 0 ? p.name : first) : pron;
      return `In ${esc(yr(e))}, ${who} ${esc(v)} ${esc(short(e.place))}${e.note ? ` (${esc(e.note.replace(/\.$/, ""))})` : ""}.`;
    });
    const g = S.line.get(p.id);
    const kid = S.tree.people.find((c) => c.parents.includes(p.id) && isDirect(c.id) && S.line.get(c.id) === g - 1);
    if (kid && g > 0) lines.push(`${p.sex === "F" ? "Mother" : p.sex === "M" ? "Father" : "Parent"} of ${esc(kid.name)}.`);
    return lines.join(" ");
  }

  function chapterPoints(ch) {
    if (ch.kind === "deep") return S.deep.flatMap((r) => r.waypoints);
    if (ch.kind === "end") return allPoints();
    const pts = ch.p.events.filter((e) => e.lat != null);
    for (const pid of ch.p.parents) { const pb = S.byId[pid] && model.birthEvent(S.byId[pid]); if (pb && pb.lat != null) pts.push(pb); }
    return pts;
  }

  /** Waits ms of un-paused time. Rejects if the story was stopped or restarted. */
  function storyWait(ms, onFrame) {
    const tok = ST.token;
    return new Promise((res, rej) => {
      let done = 0, last = performance.now();
      const tick = (now) => {
        if (tok !== ST.token || !ST.on) return rej(new Error("story stopped"));
        const dt = now - last; last = now;
        if (!ST.paused) done += dt;
        const u = Math.min(1, done / ms);
        if (onFrame) onFrame(u);
        if (u >= 1) return res();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
  const speed = () => +$("speed").value || 1;
  const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

  function storyCard(ch, i, n) {
    const el = $("story");
    let kicker, title, meta = "", body = "", hist = "";
    if (ch.kind === "deep") {
      kicker = "Prologue";
      title = "Before the records";
      body = S.deep.map((r) => `Your ${r.line} line (${esc(r.haplogroup)}) runs ${esc(r.waypoints.map((w) => w.place).filter((x, k, a) => x !== a[k - 1]).join(" → "))}.`).join(" ") +
        " These routes are a simplified model of where each branch arose, not one person's journey.";
    } else if (ch.kind === "end") {
      kicker = "Epilogue";
      title = "The line that leads to you";
      const home = S.byId[S.tree.meta.homePersonId];
      body = `${S.line.size} people in the direct line${home ? ", ending with " + esc(home.name) : ""}. Every gold route on the map is one of their moves.`;
    } else {
      const p = ch.p, g = S.line.get(p.id);
      kicker = `Chapter ${i + (S.deep.length ? 0 : 1)} of ${n - 1 - (S.deep.length ? 1 : 0)}`;
      title = esc(p.name);
      meta = `${esc(g === 0 ? "You" : model.generationLabel(g).replace(/s$/, ""))} · ${esc(lifespan(p))}`;
      body = narrate(p);
      // The two most local events they lived through, shown in date order.
      const near = S.world.filter((e) => e.touches.includes(p.id))
        .sort((a, b) => (a.radius || 9999) - (b.radius || 9999)).slice(0, 2).sort((a, b) => a.year - b.year);
      if (near.length) hist = "Around them: " + near.map((e) => `${esc(e.title)} (${esc(spanText(e))})`).join("; ") + ".";
    }
    el.innerHTML = `<div class="st-kick">${kicker}</div><h3>${title}</h3>${meta ? `<div class="st-meta">${meta}</div>` : ""}
      <p>${body}</p>${hist ? `<p class="st-hist">${hist}</p>` : ""}
      <div class="st-bar" aria-hidden="true"><i style="width:${Math.round(((i + 1) / n) * 100)}%"></i></div>
      <div class="st-ctl">
        <button class="btn" type="button" data-st="prev" aria-label="Back" ${i === 0 ? "disabled" : ""}>◀<span class="st-t"> Back</span></button>
        <button class="btn" type="button" data-st="pause" aria-label="${ST.paused ? "Resume" : "Pause"}">${ST.paused ? "▶<span class=\"st-t\"> Resume</span>" : "❚❚<span class=\"st-t\"> Pause</span>"}</button>
        <button class="btn" type="button" data-st="next" aria-label="Next" ${i >= n - 1 ? "disabled" : ""}><span class="st-t">Next </span>▶</button>
        <button class="btn ghost" type="button" data-st="end" aria-label="End story">✕<span class="st-t"> End story</span></button>
      </div>`;
    el.hidden = false;
  }

  async function runChapter(i) {
    ST.i = i;
    const ch = ST.chapters[i], n = ST.chapters.length;
    storyCard(ch, i, n);
    const fly = reduceMotion ? 0 : 900;
    fitTo(chapterPoints(ch), !reduceMotion);
    if (ch.kind === "deep") {
      S.selected = null; renderDetail();
      setT(0);
      await storyWait(fly);
      const t1 = S.scale.toT(S.scale.recMin);
      await storyWait(9000 / speed(), (u) => setT(t1 * ease(u)));
      await storyWait(1500 / speed());
    } else if (ch.kind === "end") {
      S.selected = null; renderDetail();
      const y0 = S.y;
      await storyWait(fly);
      await storyWait(2500 / speed(), (u) => setYear(y0 + (S.scale.recMax - y0) * ease(u)));
      ST.on = false; // story finishes; the card stays until closed
      $("story").querySelector('[data-st="pause"]').disabled = true;
      $("btnStory").textContent = "✦ Story";
      return;
    } else {
      const p = ch.p;
      const life = S.life.get(p.id);
      const evYears = p.events.filter((e) => e.year != null).map((e) => e.year);
      const y0 = life.b - 0.6, y1 = Math.max(life.b + 1, Math.min(Math.max(...evYears) + 0.3, life.d != null ? life.d + 0.3 : 1e9, S.scale.recMax));
      S.selected = p.id; renderDetail();
      setYear(y0);
      await storyWait(fly);
      const dur = Math.min(7000, Math.max(2800, (y1 - y0) * 70)) / speed();
      await storyWait(dur, (u) => setYear(y0 + (y1 - y0) * ease(u)));
      await storyWait(2600 / speed());
    }
    return runChapter(i + 1);
  }

  function startStory(from) {
    play(false);
    ST.token++;
    ST.on = true; ST.paused = false;
    ST.chapters = from != null && ST.chapters.length ? ST.chapters : storyChapters();
    $("btnStory").textContent = "■ Stop story";
    document.querySelector(".mapwrap").classList.add("storying");
    runChapter(from || 0).catch(() => {});
  }
  function endStory() {
    if (!ST.on && $("story").hidden) return;
    ST.token++; ST.on = false; ST.paused = false;
    $("story").hidden = true;
    $("btnStory").textContent = "✦ Story";
    document.querySelector(".mapwrap").classList.remove("storying");
  }
  function storyJump(d) {
    const i = Math.max(0, Math.min(ST.chapters.length - 1, ST.i + d));
    startStory(i);
  }
  function storyPause(on) {
    ST.paused = on;
    const b = $("story").querySelector('[data-st="pause"]');
    if (b) { b.innerHTML = on ? '▶<span class="st-t"> Resume</span>' : '❚❚<span class="st-t"> Pause</span>'; b.setAttribute("aria-label", on ? "Resume" : "Pause"); }
  }

  // ---------------------------------------------------------------- wiring
  $("scrub").addEventListener("input", (e) => { endStory(); play(false); setT(+e.target.value / 10000); });
  $("play").onclick = () => { endStory(); play(!S.playing); };
  $("prev").onclick = () => { endStory(); step(-1); };
  $("next").onclick = () => { endStory(); step(1); };
  $("btnStory").onclick = () => (ST.on ? endStory() : startStory());
  $("story").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-st]"); const a = btn && !btn.disabled && btn.dataset.st;
    if (a === "pause") storyPause(!ST.paused);
    else if (a === "next") storyJump(1);
    else if (a === "prev") storyJump(-1);
    else if (a === "end") endStory();
  });
  $("zoomIn").onclick = () => svg.transition().duration(300).call(zoom.scaleBy, 1.8);
  $("zoomOut").onclick = () => svg.transition().duration(300).call(zoom.scaleBy, 1 / 1.8);
  $("zoomFit").onclick = () => fitTo(allPoints(), true);
  for (const [id, key] of [["lyDirect", "direct"], ["lyKin", "kin"], ["lyDeep", "deep"], ["lyGone", "gone"], ["lyWorld", "world"]]) {
    $(id).onchange = (e) => { S.layers[key] = e.target.checked; if (key === "world") { buildSteps(); renderTicks(); } renderAll(); };
  }
  const setFilter = (f) => { S.filter = f; $("fAll").setAttribute("aria-pressed", f === "all"); $("fDirect").setAttribute("aria-pressed", f === "direct"); buildSteps(); renderTicks(); buildList(); renderAll(); };
  $("fAll").onclick = () => setFilter("all");
  $("fDirect").onclick = () => setFilter("direct");
  $("search").addEventListener("input", (e) => { S.search = e.target.value; buildList(); });
  $("list").addEventListener("click", (e) => {
    if (e.target.closest(".row")) endStory();
    const row = e.target.closest(".row");
    if (!row) return;
    if (row.dataset.deep) { play(false); setT(0); return; }
    play(false);
    select(row.dataset.id, true);
    // On a phone the list sits below the map: bring the map back so the routes can be seen.
    if (W < 600 || window.innerWidth <= 860) {
      const top = document.querySelector(".mapwrap").getBoundingClientRect().top;
      if (top < 0) window.scrollTo({ top: window.scrollY + top - 8, behavior: reduceMotion ? "auto" : "smooth" });
      // A small screen shows the whole world too small to follow one person: zoom to their places.
      const p = S.byId[row.dataset.id];
      const pts = p ? p.events.filter((e) => e.lat != null) : [];
      if (pts.length) fitTo(pts, !reduceMotion);
    }
  });
  $("detail").addEventListener("click", (e) => {
    const act = e.target.dataset && e.target.dataset.act;
    const p = S.byId[S.selected];
    if (!act || !p) return;
    if (act === "edit") openEdit(p.id);
    if (act === "close") { S.selected = null; renderDetail(); renderAll(); }
    if (act === "focus") { const pts = p.events.filter((x) => x.lat != null); fitTo(pts, true); if (model.birthYear(p) != null) setYear(Math.max(model.birthYear(p), Math.min(S.y, model.deathYear(p) ?? NOW))); }
    if (act === "home") { S.tree.meta.homePersonId = p.id; changed("Tracing the direct line from " + p.name); renderDetail(); }
  });
  // One click handler for every marker, instead of one per marker.
  gDots.on("click", (ev) => { const id = ev.target.getAttribute && ev.target.getAttribute("data-id"); if (id) { ev.stopPropagation(); select(id, false); } });
  svg.on("click", () => { if (S.selected) { S.selected = null; renderDetail(); renderAll(); } });

  $("btnImport").onclick = () => { $(ownTree() ? "modeMerge" : "modeReplace").checked = true; $("dlgImport").showModal(); };
  $("btnAdd").onclick = () => openEdit(null);
  $("btnExport").onclick = openExport;
  $("btnShare").onclick = openShare;
  $("btnCopyLink").onclick = () => {
    const el = $("shareLink");
    const fallback = () => { el.focus(); el.select(); toast("Press Ctrl+C or ⌘C to copy the selected link."); };
    try { navigator.clipboard.writeText(el.value).then(() => toast("Link copied"), fallback); } catch (e) { fallback(); }
  };
  $("btnNativeShare").onclick = () => {
    navigator.share({ title: "Lineage Map", text: $("shareWhat").textContent, url: $("shareLink").value }).catch(() => {});
  };
  window.addEventListener("hashchange", () => { if (share.isShared(location.hash)) openShared(location.hash); else applyHash(location.hash); });
  $("file").addEventListener("change", (e) => { if (e.target.files.length) handleFiles([...e.target.files]); e.target.value = ""; });
  const drop = $("drop");
  for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
  for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); });
  drop.addEventListener("drop", (e) => { if (e.dataTransfer.files.length) handleFiles([...e.dataTransfer.files]); });
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => { if (e.target.closest && e.target.closest("#drop")) return; e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) handleFiles([...e.dataTransfer.files]); });
  $("applyDna").onclick = applyDnaForm;
  $("btnTemplate").onclick = () => copyText(csv.TEMPLATE, "CSV template copied. Paste it into a spreadsheet, fill it in, and save as .csv.");
  $("eSave").onclick = saveEdit;
  $("eDelete").onclick = deleteEdit;
  $("formEdit").addEventListener("submit", (e) => { if (e.submitter && e.submitter.value === "cancel") return; e.preventDefault(); saveEdit(); });
  $("btnCopy").onclick = () => copyText($("exportText").value, "Tree copied as JSON");
  $("btnDownload").onclick = () => {
    try {
      const blob = new Blob([$("exportText").value], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = (S.label || "family-tree").replace(/[^\w.-]+/g, "-") + ".json";
      document.body.appendChild(a); a.click(); a.remove();
      toast("If nothing downloaded, use Copy JSON instead.");
    } catch (e) { toast("Download isn't available here. Use Copy JSON."); }
  };
  $("btnLookup").onclick = lookupOnline;
  // Embedded viewers (e.g. claude.ai artifacts) block file downloads and outside lookups.
  if (window.LM_EMBEDDED) { $("btnDownload").hidden = true; $("btnLookup").hidden = true; }
  $("dataset").onchange = (e) => {
    endStory();
    play(false);
    const v = e.target.value;
    if (v === "saved") { const s = loadLocal(); if (s && s.tree) loadTree(s.tree, s.label, "custom"); }
    else { const p = PRESETS.find((x) => "preset:" + x.key === v); if (p) loadTree(JSON.parse(JSON.stringify(p.data)), p.label, p.key); }
  };
  document.addEventListener("keydown", (e) => {
    if (!$("story").hidden && !e.target.closest("input, textarea, select, dialog")) {
      if (e.key === "Escape") { endStory(); return; }
      if (ST.on && e.key === " ") { e.preventDefault(); storyPause(!ST.paused); return; }
      if (ST.on && e.key === "ArrowRight") { e.preventDefault(); storyJump(1); return; }
      if (ST.on && e.key === "ArrowLeft") { e.preventDefault(); storyJump(-1); return; }
    }
    if (e.target.closest("input, textarea, select, dialog")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (e.key === " ") { e.preventDefault(); play(!S.playing); }
  });
  function copyText(text, msg) {
    const fallback = () => { $("exportText").value = text; if (!$("dlgExport").open) $("dlgExport").showModal(); $("exportText").select(); toast("Press Ctrl+C or ⌘C to copy the selected text."); };
    try { navigator.clipboard.writeText(text).then(() => toast(msg), fallback); } catch (e) { fallback(); }
  }
  let rT = 0;
  window.addEventListener("resize", () => { clearTimeout(rT); rT = setTimeout(() => { layout(); fitTo(allPoints(), false); renderTicks(); renderMap(); }, 150); });

  // ---------------------------------------------------------------- share links
  // A view is encoded in the hash as letters, digits and hyphens only (some
  // embedding viewers pass nothing else): in-<preset>-at-<year>[-<person>].
  // BCE years are written n40000. A view of your own tree has no preset;
  // sharing your whole tree uses the map- links further down.
  const tokenFor = (p) => (/^[A-Za-z0-9-]+$/.test(p.id) ? p.id : "x" + S.tree.people.indexOf(p));
  function personFromToken(tok) {
    if (!tok) return null;
    const direct = S.tree.people.find((p) => p.id === tok);
    if (direct) return direct;
    const m = tok.match(/^x(\d+)$/);
    return m ? S.tree.people[+m[1]] || null : null;
  }
  function viewHash() {
    const y = Math.floor(S.y + 1e-6);
    let h = "at-" + (y < 0 ? "n" + -y : y);
    const p = S.selected && S.byId[S.selected];
    if (p) h += "-" + tokenFor(p);
    return S.key !== "custom" && S.key !== "shared" ? "in-" + S.key + "-" + h : h;
  }
  function parseHash(h) {
    const m = String(h || "").replace(/^#/, "").match(/^(?:in-([A-Za-z0-9]+)-)?at-(n?)(\d{1,7})(?:-([A-Za-z0-9-]+))?$/);
    return m ? { preset: m[1] || null, year: (m[2] ? -1 : 1) * +m[3], person: m[4] || null } : null;
  }
  function applyHash(h) {
    const v = parseHash(h);
    if (!v) return false;
    if (v.preset && v.preset !== S.key) {
      const pr = PRESETS.find((x) => x.key === v.preset);
      if (pr) loadTree(JSON.parse(JSON.stringify(pr.data)), pr.label, pr.key);
    }
    endStory(); play(false);
    const p = personFromToken(v.person);
    S.selected = p ? p.id : null;
    setYear(v.year + 0.5);
    renderDetail(); renderAll();
    if (p) { const pts = p.events.filter((e) => e.lat != null); if (pts.length) fitTo(pts, true); }
    return true;
  }
  function shareUrl(hash) {
    // An embedded build (a claude.ai artifact) runs in a frame whose own address
    // isn't the one people open, so the build passes the real page address in.
    const base = window.LM_SHARE_BASE || String(location.href).split("#")[0];
    return /^https?:/.test(base) ? base + "#" + hash : "#" + hash;
  }
  // Your own tree travels inside the link (after the #, which browsers never
  // send to a server), compressed. People who may be living stay out by default.
  const ownTree = () => S.key === "custom" || S.key === "shared";
  function sharePayload() {
    let t = JSON.parse(JSON.stringify(S.tree));
    if ($("shareLiving").checked) t = share.without(t, share.livingIds(t, NOW));
    if (!$("shareDna").checked) t.dna = { composition: [], haplogroups: {} };
    const sel = S.selected && t.people.some((p) => p.id === S.selected) ? S.selected : null;
    return { v: 1, label: S.label.replace(/ \(edited\)$/, ""), tree: t, y: Math.floor(S.y + 1e-6), sel };
  }
  let shareTok = 0;
  async function fillOwnShare() {
    const tok = ++shareTok;
    const living = share.livingIds(S.tree, NOW).size;
    $("shareLivingN").textContent = living ? "(" + living + " of " + S.tree.people.length + ")" : "(none found)";
    const hasDna = !!(S.tree.dna && (S.tree.dna.composition.length || S.tree.dna.haplogroups.maternal || S.tree.dna.haplogroups.paternal));
    $("shareDna").disabled = !hasDna;
    if (!hasDna) $("shareDna").checked = false;
    const pl = sharePayload();
    $("shareLink").value = "Making the link…";
    let url;
    try { url = shareUrl(await share.encode(pl)); } catch (e) { if (tok === shareTok) { $("shareLink").value = ""; $("shareNote").textContent = "Couldn't make a link here: " + e.message + ". Use Export and send the file."; } return; }
    if (tok !== shareTok) return;
    const n = pl.tree.people.length;
    const kb = Math.ceil(url.length / 1024);
    $("shareWhat").textContent = `Opens your map, ${n} ${n === 1 ? "person" : "people"}, at ${fmtYear(pl.y)}${pl.sel ? " with " + S.byId[pl.sel].name + " selected" : ""}.`;
    $("shareNote").textContent = (!n ? "Nobody is left to share: every person may be living. Untick the first box only if they have all agreed. " :
      "The whole map is inside the link, so nothing is uploaded and there is nothing to take down: anyone who has the link can open it, and can pass it on. Notes and links go with it, so check they don't name living people. ") +
      (kb > 60 ? `The link is long (${kb} KB). Email copes; chat apps and texts may cut it, so send the Export file for a tree this size.` : `The link is ${kb} KB.`) +
      (/^https?:/.test(url) ? "" : " Open this map from a web address to get a link that works elsewhere.");
    $("shareLink").value = url;
    $("btnNativeShare").hidden = !(navigator.share && /^https?:/.test(url));
  }
  function openShare() {
    const own = ownTree();
    $("shareOpts").hidden = !own;
    $("shareTitle").textContent = own ? "Share your map" : "Share this view";
    if (own) {
      $("shareLink").value = "";
      $("dlgShare").showModal();
      fillOwnShare().then(() => { if ($("dlgShare").open) $("shareLink").select(); });
      return;
    }
    const hash = viewHash();
    try { history.replaceState(null, "", "#" + hash); } catch (e) { try { location.hash = hash; } catch (e2) { /* viewer refuses */ } }
    const url = shareUrl(hash);
    const p = S.selected && S.byId[S.selected];
    $("shareWhat").textContent = `Opens at ${fmtYear(Math.floor(S.y + 1e-6))}${p ? " with " + p.name + " selected" : ""}, in ${S.label}.`;
    $("shareNote").textContent = /^https?:/.test(url) ? "Anyone with the link sees the same view." : "Copy the page's address after the # changes, or open this map from a web address to get a full link.";
    $("shareLink").value = url;
    $("btnNativeShare").hidden = !(navigator.share && /^https?:/.test(url));
    $("dlgShare").showModal();
    $("shareLink").select();
  }
  $("shareLiving").onchange = fillOwnShare;
  $("shareDna").onchange = fillOwnShare;

  /** Open a map someone shared. It is shown, not saved, until the viewer edits or exports it. */
  async function openShared(hash) {
    let pl;
    try { pl = await share.decode(hash); } catch (e) { toast("This shared map couldn't be opened: " + e.message + "."); return false; }
    if (!pl || !pl.tree || !Array.isArray(pl.tree.people)) { toast("This shared map couldn't be opened."); return false; }
    endStory(); play(false);
    loadTree(pl.tree, String(pl.label || (pl.tree.meta && pl.tree.meta.title) || "Shared map").slice(0, 120), "shared");
    S.selected = pl.sel && S.byId[pl.sel] ? pl.sel : null;
    if (typeof pl.y === "number") setYear(pl.y + 0.5);
    renderDetail(); renderAll();
    toast("A shared map, opened in this browser only. Export keeps a copy; your own saved tree is untouched.");
    return true;
  }

  // ---------------------------------------------------------------- family tree (under the map)
  // Everyone in rows by generation, parents above children. It follows the
  // map: the timeline year marks who is alive, and picking someone here or
  // there selects them in both and lights up their ancestors and descendants.
  const NW = 152, NH = 44, UNIT = NW + 14, ROWH = 104;
  const famSvg = d3.select("#ftree");
  const famRoot = famSvg.append("g");
  const famLinks = famRoot.append("g"), famNodes = famRoot.append("g");
  const FAM = { lay: null, pos: new Map(), sig: "", fromTree: false, focus: null, nodeSel: null, linkSel: null };
  const famZoom = d3.zoom().scaleExtent([0.04, 2.2])
    // Wheel zooms only with Ctrl or ⌘, so the page still scrolls past the tree;
    // one finger scrolls the page on a phone, two move and pinch the tree.
    .filter((ev) => (ev.type === "wheel" ? ev.ctrlKey || ev.metaKey : ev.type.startsWith("touch") ? ev.touches.length > 1 : !ev.button))
    .on("zoom", (ev) => famRoot.attr("transform", ev.transform));
  famSvg.call(famZoom).on("dblclick.zoom", null);
  const famBox = () => { const r = $("ftree").getBoundingClientRect(); return { w: Math.max(200, r.width), h: Math.max(200, r.height) }; };
  const famMove = (tr, animate) => (animate && !reduceMotion ? famSvg.transition().duration(550) : famSvg).call(famZoom.transform, tr);

  function famBuild() {
    const people = S.tree.people;
    FAM.lay = LM.pedigree.layout(S.tree);
    FAM.pos = new Map(FAM.lay.nodes.map((n) => [n.id, { x: n.x * UNIT, y: n.row * ROWH, row: n.row }]));
    // Rows for arrow-key walking, left to right.
    FAM.rows = Array.from({ length: FAM.lay.rows }, () => []);
    for (const n of [...FAM.lay.nodes].sort((a, b) => a.x - b.x)) FAM.rows[n.row].push(n.id);
    $("famCount").textContent = people.length ? `${people.length} people · ${FAM.lay.rows} generation${FAM.lay.rows === 1 ? "" : "s"}` : "";
    $("famEmpty").hidden = people.length > 0;
    const elbow = (l) => {
      const a = FAM.pos.get(l.parent), b = FAM.pos.get(l.child);
      const x1 = a.x + NW / 2, y1 = a.y + NH, x2 = b.x + NW / 2, y2 = b.y, my = y2 - (ROWH - NH) / 2;
      return `M${x1},${y1}V${my}H${x2}V${y2}`;
    };
    FAM.linkSel = famLinks.selectAll("path").data(FAM.lay.links, (l) => l.parent + ">" + l.child)
      .join("path").attr("class", "fl").attr("d", elbow);
    const fit = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
    FAM.nodeSel = famNodes.selectAll("g.fn").data(people, (p) => p.id).join((en) => {
      const g = en.append("g").attr("class", "fn").attr("role", "button");
      g.append("rect").attr("class", "box").attr("width", NW).attr("height", NH).attr("rx", 8);
      g.append("rect").attr("class", "stripe").attr("width", 4).attr("height", NH - 12).attr("x", 6).attr("y", 6).attr("rx", 2);
      g.append("text").attr("class", "nm").attr("x", 16).attr("y", 19);
      g.append("text").attr("class", "yr").attr("x", 16).attr("y", 34);
      g.append("title");
      return g;
    })
      .attr("data-id", (p) => p.id)
      .attr("transform", (p) => { const q = FAM.pos.get(p.id); return `translate(${q.x},${q.y})`; })
      .attr("aria-label", (p) => p.name + ", " + lifespan(p))
      .attr("tabindex", -1)
      .call((g) => g.select(".nm").text((p) => fit(p.name, 21)))
      .call((g) => g.select(".yr").text((p) => lifespan(p)))
      .call((g) => g.select("title").text((p) => p.name + " (" + lifespan(p) + ")"));
    FAM.sig = "";
    FAM.focus = null;
    for (const el of FAM.nodeSel.nodes()) el._st = undefined;
    famState();
    famHome(false);
  }

  /** Classes that follow the timeline, the filter and the selection. */
  function famState() {
    if (!FAM.nodeSel) return;
    const y = Math.floor(S.y + 1e-6);
    const sel = S.selected && FAM.pos.has(S.selected) ? S.selected : null;
    const sig = y + "|" + sel + "|" + S.filter + "|" + S.tree.people.length;
    if (sig === FAM.sig) return;
    const [, prevSel, prevFilter, prevN] = FAM.sig.split("|");
    const yearOnly = FAM.sig && prevSel === String(sel) && prevFilter === S.filter && prevN === String(S.tree.people.length);
    FAM.sig = sig;
    $("famYear").textContent = fmtYear(y, true);
    // While the timeline plays only the year moves: touch just the people whose state changed.
    for (const el of FAM.nodeSel.nodes()) {
      const { b, d } = S.life.get(el.dataset.id) || {};
      // No death on record and born over a century before: not alive, just undated.
      const st = b == null ? "" : y < Math.floor(b) ? "u" : (d != null ? y <= d : y - b < share.LIVING_YEARS) ? "a" : "";
      if (el._st === st) continue;
      el._st = st;
      el.classList.toggle("alive", st === "a");
      el.classList.toggle("unborn", st === "u");
    }
    if (yearOnly) return;
    const hot = sel ? LM.pedigree.lineage(FAM.lay, sel) : null;
    FAM.nodeSel
      .classed("direct", (p) => isDirect(p.id))
      .classed("off", (p) => S.filter === "direct" && !isDirect(p.id))
      .classed("sel", (p) => p.id === sel)
      .classed("dim", (p) => !!hot && !hot.has(p.id))
      .attr("aria-pressed", (p) => (p.id === sel ? "true" : "false"));
    FAM.linkSel.classed("hot", (l) => !!hot && hot.has(l.parent) && hot.has(l.child)).classed("dim", (l) => !!hot && !(hot.has(l.parent) && hot.has(l.child)));
    $("famFind").hidden = !sel;
    famCard(sel);
    if (sel) famSetFocus(sel, false);
    // Picked on the map or in the list: bring them into view here too.
    if (sel && sel !== prevSel && !FAM.fromTree) famCenter(sel, true, true);
    FAM.fromTree = false;
  }

  function famCard(id) {
    const el = $("famCard");
    const p = id && S.byId[id];
    if (!p) { el.hidden = true; return; }
    const ps = FAM.lay.parents.get(id) || [], ks = FAM.lay.children.get(id) || [];
    const names = (xs) => xs.map((x) => esc(S.byId[x].name)).join(", ");
    const g = S.line.get(id);
    el.innerHTML = `<h3>${esc(p.name)}</h3><p>${esc(lifespan(p))}${g != null ? " · " + esc(model.generationLabel(g)) : ""}</p><p>${esc(placeLine(p))}</p>` +
      (ps.length ? `<p class="rel">Parents: ${names(ps)}</p>` : "") + (ks.length ? `<p class="rel">Children: ${names(ks.slice(0, 8))}${ks.length > 8 ? " and " + (ks.length - 8) + " more" : ""}</p>` : "") +
      `<div class="acts"><button class="btn primary" type="button" data-act="map">Show on the map ↑</button><button class="btn ghost" type="button" data-act="clear">Close</button></div>`;
    el.hidden = false;
  }

  function famCenter(id, animate, keepScale) {
    const q = FAM.pos.get(id);
    if (!q) return;
    const { w, h } = famBox();
    const k = keepScale ? Math.max(0.55, d3.zoomTransform($("ftree")).k) : 0.9;
    famMove(d3.zoomIdentity.translate(w / 2 - k * (q.x + NW / 2), h / 2 - k * (q.y + NH / 2)).scale(k), animate);
  }
  function famFit(animate) {
    const { w, h } = famBox();
    const tw = Math.max(NW, FAM.lay.width * UNIT), th = Math.max(NH, (FAM.lay.rows - 1) * ROWH + NH);
    const k = Math.min(1.1, 0.92 * Math.min(w / tw, h / th));
    famMove(d3.zoomIdentity.translate((w - k * tw) / 2, (h - k * th) / 2).scale(k), animate);
  }
  // A small tree fits; a big one opens on the home person (or the newest of the direct line), readable.
  function famHome(animate) {
    if (!FAM.lay || !FAM.lay.nodes.length) return;
    const { w, h } = famBox();
    const fitK = 0.92 * Math.min(w / (FAM.lay.width * UNIT), h / (FAM.lay.rows * ROWH));
    if (fitK >= 0.38) return famFit(animate);
    const home = S.tree.meta && FAM.pos.has(S.tree.meta.homePersonId) ? S.tree.meta.homePersonId
      : [...S.line.entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0]).find((x) => FAM.pos.has(x)) || FAM.lay.nodes[0].id;
    famCenter(home, animate, false);
  }

  function famSetFocus(id, move) {
    if (FAM.focus === id && !move) return;
    if (FAM.focus) famNodes.select(`g.fn[data-id="${CSS.escape(FAM.focus)}"]`).attr("tabindex", -1);
    FAM.focus = id;
    const el = famNodes.select(`g.fn[data-id="${CSS.escape(id)}"]`).attr("tabindex", 0).node();
    if (move && el) { el.focus({ preventScroll: true }); famCenter(id, true, true); }
  }
  function famPick(id) {
    endStory(); play(false);
    FAM.fromTree = true;
    select(id, true);
    const p = S.byId[id];
    const pts = p ? p.events.filter((e) => e.lat != null) : [];
    if (pts.length) fitTo(pts, true);
  }

  famNodes.on("click", (ev) => { const g = ev.target.closest("g.fn"); if (g) { ev.stopPropagation(); famPick(g.dataset.id); } });
  famSvg.on("click", (ev) => { if (!ev.target.closest("g.fn") && S.selected) { S.selected = null; renderDetail(); renderAll(); } });
  famNodes.on("keydown", (ev) => {
    const g = ev.target.closest("g.fn");
    if (!g) return;
    const id = g.dataset.id;
    const q = FAM.pos.get(id);
    const row = FAM.rows[q.row], i = row.indexOf(id);
    const near = (ids) => ids.slice().sort((a, b) => Math.abs(FAM.pos.get(a).x - q.x) - Math.abs(FAM.pos.get(b).x - q.x))[0];
    let to = null;
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); famPick(id); return; }
    if (ev.key === "ArrowLeft") to = row[i - 1];
    else if (ev.key === "ArrowRight") to = row[i + 1];
    else if (ev.key === "ArrowUp") to = near(FAM.lay.parents.get(id)) || (FAM.rows[q.row - 1] && near(FAM.rows[q.row - 1]));
    else if (ev.key === "ArrowDown") to = near(FAM.lay.children.get(id)) || (FAM.rows[q.row + 1] && near(FAM.rows[q.row + 1]));
    else return;
    ev.preventDefault();
    if (to) famSetFocus(to, true);
  });
  // Tabbing into the tree lands on the selected person, or the first one shown.
  $("ftree").addEventListener("focusin", (ev) => { if (ev.target === $("ftree") && FAM.lay && FAM.lay.nodes.length) famSetFocus(FAM.focus || S.selected || FAM.lay.nodes[0].id, true); });
  $("ftree").setAttribute("tabindex", "0");
  $("famIn").onclick = () => famSvg.transition().duration(reduceMotion ? 0 : 250).call(famZoom.scaleBy, 1.4);
  $("famOut").onclick = () => famSvg.transition().duration(reduceMotion ? 0 : 250).call(famZoom.scaleBy, 1 / 1.4);
  $("famFit").onclick = () => famFit(true);
  $("famFind").onclick = () => { if (S.selected) famCenter(S.selected, true, false); };
  $("famCard").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-act]");
    if (!b) return;
    if (b.dataset.act === "clear") { S.selected = null; renderDetail(); renderAll(); return; }
    const top = document.querySelector(".mapwrap").getBoundingClientRect().top;
    window.scrollTo({ top: Math.max(0, window.scrollY + top - 8), behavior: reduceMotion ? "auto" : "smooth" });
  });
  let famRT = 0;
  window.addEventListener("resize", () => { clearTimeout(famRT); famRT = setTimeout(() => { if (FAM.lay) famHome(false); }, 200); });

  // ---------------------------------------------------------------- boot
  // On phones the legend starts folded so it doesn't cover the map.
  try { if (matchMedia("(max-width: 860px)").matches) $("legend").open = false; } catch (e) { /* old browsers */ }
  layout();
  const saved = loadLocal();
  const sharedMap = share.isShared(location.hash);
  const shared = sharedMap ? null : parseHash(location.hash);
  // A shared link to a preset opens that preset, even if this browser has its own tree saved.
  const sharedPreset = shared && shared.preset && PRESETS.find((x) => x.key === shared.preset);
  if (sharedPreset) loadTree(JSON.parse(JSON.stringify(sharedPreset.data)), sharedPreset.label, sharedPreset.key);
  else if (saved && saved.tree && saved.tree.people && saved.tree.people.length) loadTree(saved.tree, saved.label, "custom");
  else if (PRESETS.length) loadTree(JSON.parse(JSON.stringify(PRESETS[0].data)), PRESETS[0].label, PRESETS[0].key);
  else loadTree({ meta: { title: "New tree" }, people: [] }, "New tree", "custom");

  if (shared) applyHash(location.hash);
  if (sharedMap) openShared(location.hash);

  window.LineageMap = { state: S, setYear, loadTree, step, startStory, endStory, story: ST, viewHash, applyHash };
})();

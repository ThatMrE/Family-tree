/* DNA layers: ancestry composition (23andMe / AncestryDNA / MyHeritage) and
 * deep-ancestry haplogroup routes (maternal mtDNA, paternal Y-DNA).
 *
 * Haplogroup routes are a simplified teaching model built from widely cited
 * population-genetics estimates: each branch has one representative location
 * and an approximate age. Real dispersals were broad and messy; the map shows
 * a line through time, not a journey of one person. */
(function (root) {
  // label -> [lat, lon]; matched case-insensitively, longest label first.
  const REGIONS = {
    "ashkenazi jewish": [52.0, 23.5], "european jewish": [52.0, 23.5], "sephardic jewish": [39.5, -4.0], "mizrahi jewish": [33.3, 44.4],
    "jewish peoples of europe": [52.0, 23.5], "british & irish": [53.5, -3.5], "british and irish": [53.5, -3.5],
    "england & northwestern europe": [52.5, -1.0], "england and northwestern europe": [52.5, -1.0], "england, wales & northwestern europe": [52.5, -1.5],
    "ireland": [53.2, -8.0], "irish": [53.2, -8.0], "scotland": [56.5, -4.2], "wales": [52.3, -3.7],
    "french & german": [49.0, 6.0], "french and german": [49.0, 6.0], "germanic europe": [51.0, 10.0], "france": [46.6, 2.4],
    "scandinavian": [61.0, 13.0], "sweden & denmark": [57.5, 12.5], "norway": [61.5, 9.0], "finnish": [62.5, 26.0], "finland": [62.5, 26.0],
    "baltics": [56.0, 24.0], "eastern european": [52.0, 27.0], "eastern europe & russia": [54.0, 32.0], "russia": [55.75, 37.6],
    "balkan": [43.5, 20.5], "greek & balkan": [40.5, 22.0], "greek and albanian": [40.5, 21.0], "albanian & macedonian": [41.3, 20.6], "dutch & northern german": [52.7, 7.3], "swedish": [62.0, 15.5], "swedish & danish": [59.0, 13.0], "italian": [42.5, 12.8], "italy": [42.5, 12.8],
    "northern italy": [45.3, 10.0], "southern italy": [40.0, 16.0], "sardinian": [40.1, 9.0], "spanish & portuguese": [40.0, -4.5],
    "spain": [40.0, -3.7], "portugal": [39.6, -8.0], "basque": [43.0, -2.6], "maltese": [35.9, 14.4], "cyprus": [35.1, 33.4],
    "western asian & north african": [33.0, 36.0], "arab, egyptian & levantine": [31.0, 35.0], "levant": [33.5, 36.0],
    "levantine": [33.5, 36.0], "egyptian": [27.0, 31.0], "egypt": [27.0, 31.0], "northern africa": [32.0, 3.0], "north african": [32.0, 3.0],
    "anatolian": [39.0, 33.0], "anatolia & the caucasus": [40.5, 40.0], "iranian, caucasian & mesopotamian": [35.0, 48.0],
    "arabian peninsula": [23.0, 45.0], "nigerian": [9.0, 8.0], "nigeria": [9.0, 8.0], "ghanaian, liberian & sierra leonean": [7.5, -6.0],
    "senegambian & guinean": [13.0, -14.0], "senegal": [14.5, -14.5], "mali": [17.5, -4.0], "cameroon, congo & western bantu peoples": [2.0, 15.0],
    "congolese & southern east african": [-3.0, 25.0], "angolan & congolese": [-8.0, 16.0], "east african": [5.0, 38.0],
    "ethiopia & eritrea": [10.0, 39.0], "somali": [5.0, 46.0], "kenya": [0.5, 37.9], "southern east african": [-15.0, 34.0],
    "south african": [-29.0, 25.0], "hunter-gatherer": [-22.0, 22.0], "sub-saharan african": [5.0, 20.0],
    "chinese": [32.0, 112.0], "southern chinese": [24.0, 113.0], "northern chinese & mongolian": [42.0, 112.0], "chinese dai": [22.0, 100.8],
    "japanese": [36.0, 138.0], "japan": [36.0, 138.0], "korean": [36.5, 127.8], "korea": [36.5, 127.8], "mongolian": [47.0, 104.0],
    "vietnamese": [16.0, 107.0], "filipino & austronesian": [12.0, 122.0], "indonesian, thai, khmer & myanma": [10.0, 104.0],
    "southeast asian": [12.0, 104.0], "east asian": [34.0, 112.0], "siberian": [62.0, 110.0], "yakut": [62.0, 129.7],
    "south asian": [22.0, 79.0], "northern indian & pakistani": [29.0, 73.0], "bengali & northeast indian": [23.5, 90.0],
    "gujarati patidar": [22.5, 72.5], "southern indian & sri lankan": [11.0, 78.5], "central asian": [41.0, 64.0],
    "central & south asian": [30.0, 70.0], "indigenous american": [19.0, -99.0], "native american": [37.0, -100.0],
    "indigenous americas—mexico": [19.0, -99.0], "indigenous americas—andean": [-13.5, -72.0], "indigenous americas—north": [50.0, -100.0],
    "andean": [-13.5, -72.0], "mexican": [19.4, -99.1], "native hawaiian": [20.8, -156.3], "polynesian": [-17.5, -149.5],
    "melanesian": [-6.0, 147.0], "aboriginal australian": [-23.7, 133.9], "papuan": [-6.0, 145.0],
  };
  const SUPER = new Set(["european", "sub-saharan african", "east asian & indigenous american", "western asian & north african",
    "central & south asian", "melanesian", "northwestern european", "southern european", "oceanian"]);
  // 23andMe groupings that sit between a super-region and a population.
  const GROUPS = new Set(["nordic", "western european", "eastern european", "french & german", "british & irish", "greek & balkan",
    "italian", "spanish & portuguese", "sardinian", "arab, egyptian & levantine", "north african", "northern west asian", "broadly european"]);

  function regionFor(label) {
    const l = label.toLowerCase().replace(/\s+/g, " ").trim();
    if (REGIONS[l]) return REGIONS[l];
    let best = null, bestLen = 0;
    for (const k in REGIONS) if (l.includes(k) && k.length > bestLen) { best = REGIONS[k]; bestLen = k.length; }
    return best;
  }

  /* Haplogroup trees. key -> [parent, lat, lon, yearCE (negative = BCE), place]. */
  const MT = {
    L: [null, 9.0, 38.5, -150000, "East Africa"],
    L0: ["L", -22.0, 24.0, -140000, "Southern Africa"],
    L1: ["L", 5.0, 15.0, -110000, "Central Africa"],
    L2: ["L", 10.0, -1.0, -90000, "West Africa"],
    L3: ["L", 9.0, 40.0, -70000, "East Africa"],
    M: ["L3", 20.0, 78.0, -60000, "South Asia"],
    N: ["L3", 31.0, 40.0, -60000, "Near East"],
    D: ["M", 35.0, 105.0, -45000, "East Asia"],
    C: ["M", 55.0, 100.0, -40000, "Siberia"],
    G: ["M", 50.0, 120.0, -30000, "Northeast Asia"],
    Z: ["M", 55.0, 95.0, -25000, "Siberia"],
    E: ["M", 1.0, 112.0, -30000, "Island Southeast Asia"],
    Q: ["M", -6.0, 145.0, -40000, "New Guinea"],
    A: ["N", 50.0, 110.0, -30000, "Northeast Asia"],
    S: ["N", -23.7, 133.9, -45000, "Australia"],
    Y: ["N", 52.0, 140.0, -20000, "Amur & Sakhalin"],
    W: ["N", 33.0, 62.0, -25000, "Iran & Afghanistan"],
    I: ["N", 38.0, 46.0, -30000, "Near East"],
    X: ["N", 36.0, 42.0, -30000, "Near East"],
    X2: ["X", 40.0, 44.0, -20000, "Caucasus"],
    R: ["N", 32.0, 48.0, -60000, "Persian Gulf"],
    B: ["R", 25.0, 110.0, -45000, "Southern China"],
    F: ["R", 18.0, 103.0, -40000, "Mainland Southeast Asia"],
    P: ["R", -6.0, 145.0, -45000, "Sahul"],
    JT: ["R", 36.0, 42.0, -45000, "Near East"],
    J: ["JT", 37.0, 40.0, -40000, "Near East"],
    T: ["JT", 34.0, 44.0, -25000, "Mesopotamia"],
    U: ["R", 35.0, 45.0, -50000, "Near East"],
    U5: ["U", 50.0, 15.0, -30000, "Ice Age Europe"],
    U6: ["U", 32.0, 3.0, -35000, "North Africa"],
    K: ["U", 37.0, 42.0, -30000, "Near East"],
    HV: ["R", 38.0, 45.0, -30000, "Near East & Caucasus"],
    H: ["HV", 42.0, -3.0, -20000, "Iberian Ice Age refuge"],
    V: ["HV", 43.0, -5.0, -15000, "Iberian Ice Age refuge"],
  };
  // Lineages that later spread into Europe with Neolithic farmers.
  const MT_LATE = { J1: ["J", 45.0, 20.0, -7000, "Neolithic Balkans"], T2: ["T", 46.0, 18.0, -7000, "Neolithic Europe"], K1: ["K", 46.0, 12.0, -8000, "Neolithic Europe"], H1: ["H", 47.0, 2.0, -10000, "Western Europe"] };
  Object.assign(MT, MT_LATE);
  // Americas: A, B, C, D, X2a lineages crossed Beringia.
  const BERINGIA = [65.0, -168.0, -20000, "Beringia"], AMERICAS = [38.0, -100.0, -15000, "the Americas"];

  const Y = {
    A: [null, 9.0, 38.5, -200000, "East Africa"],
    B: ["A", 0.0, 20.0, -70000, "Central Africa"],
    CT: ["A", 12.0, 40.0, -70000, "Horn of Africa"],
    E: ["CT", 12.0, 38.0, -50000, "Northeast Africa"],
    E1B1A: ["E", 9.0, 5.0, -10000, "West Africa"],
    E1B1B: ["E", 30.0, 31.0, -20000, "Nile Valley & Levant"],
    C: ["CT", 20.0, 90.0, -50000, "South & East Asia"],
    D: ["CT", 33.0, 95.0, -50000, "Tibetan plateau"],
    F: ["CT", 30.0, 50.0, -55000, "Near East & Iran"],
    G: ["F", 42.0, 44.0, -25000, "Caucasus"],
    H: ["F", 22.0, 78.0, -40000, "South Asia"],
    IJ: ["F", 36.0, 42.0, -45000, "Near East"],
    I: ["IJ", 45.0, 20.0, -27000, "Ice Age Europe"],
    I1: ["I", 60.0, 15.0, -5000, "Scandinavia"],
    I2: ["I", 44.0, 20.0, -25000, "Balkans"],
    J: ["IJ", 36.0, 40.0, -40000, "Near East"],
    J1: ["J", 25.0, 45.0, -10000, "Arabia"],
    J2: ["J", 38.0, 38.0, -18000, "Anatolia"],
    K: ["F", 30.0, 70.0, -45000, "South Asia"],
    NO: ["K", 35.0, 100.0, -40000, "East Asia"],
    N: ["NO", 60.0, 90.0, -20000, "Siberia"],
    N1C: ["N", 62.0, 26.0, -5000, "Finland & the Baltic"],
    O: ["NO", 30.0, 110.0, -30000, "East Asia"],
    P: ["K", 45.0, 80.0, -40000, "Central Asia"],
    Q: ["P", 58.0, 90.0, -20000, "Siberia"],
    R: ["P", 45.0, 65.0, -28000, "Central Asia"],
    R1A: ["R", 52.0, 35.0, -5000, "Eastern Europe"],
    R1B: ["R", 47.0, 40.0, -5000, "Pontic steppe"],
    R1B1A1A2: ["R1B", 47.0, 2.0, -2500, "Western Europe"],
    R2: ["R", 23.0, 78.0, -25000, "South Asia"],
    T: ["K", 34.0, 40.0, -25000, "Near East"],
    L: ["K", 28.0, 70.0, -25000, "Indus Valley"],
  };

  function routeFor(hap, tree, kind) {
    if (!hap) return null;
    const clean = String(hap).trim().replace(/\s+/g, "").replace(/[^A-Za-z0-9]/g, "");
    if (!clean) return null;
    const up = clean.toUpperCase();
    // Longest key that prefixes the haplogroup (R1b-M269 -> R1B1A1A2 via alias, else R1B).
    const aliases = kind === "Y" ? { R1BM269: "R1B1A1A2", R1BL21: "R1B1A1A2", R1BU106: "R1B1A1A2", R1BP312: "R1B1A1A2", E1B1BM35: "E1B1B", N1A1: "N1C" } : {};
    let key = null;
    for (const a in aliases) if (up.startsWith(a)) key = aliases[a];
    if (!key) {
      let best = "";
      for (const k in tree) {
        const kk = k.toUpperCase();
        if (up.startsWith(kk) && kk.length > best.length) best = k;
      }
      key = best || null;
    }
    if (!key) return null;
    const chain = [];
    let k = key;
    while (k) { const n = tree[k]; chain.unshift({ key: k, lat: n[1], lon: n[2], year: n[3], place: n[4] }); k = n[0]; }
    // Founding lineages of the Americas crossed Beringia.
    const toAmericas = kind === "mt" ? /^(A2|B2|C1|D1|D4H3|X2A)/.test(up) : /^Q1/.test(up);
    if (toAmericas) {
      chain.push({ key: "Beringia", lat: BERINGIA[0], lon: BERINGIA[1], year: BERINGIA[2], place: BERINGIA[3] });
      chain.push({ key: "Americas", lat: AMERICAS[0], lon: AMERICAS[1], year: AMERICAS[2], place: AMERICAS[3] });
    }
    // Keep the route in time order and drop non-increasing dates.
    const out = [];
    for (const w of chain) if (!out.length || w.year > out[out.length - 1].year) out.push(w);
    return { haplogroup: String(hap).trim(), matched: key, waypoints: out };
  }

  /** Parse pasted or downloaded DNA results. Accepts:
   *  - 23andMe "ancestry_composition_segments" CSV (Ancestry,Copy,Chromosome,Start Point,End Point)
   *  - pasted percentage lists from 23andMe, AncestryDNA, MyHeritage ("Ashkenazi Jewish 98.6%")
   *  - haplogroup lines ("Maternal haplogroup: K1a1b1a", "Y-DNA: R1b-L21", "mtDNA H1")
   *  Returns {composition:[{label,pct}], haplogroups:{maternal,paternal}, warnings:[]} */
  function parse(text) {
    const out = { composition: [], haplogroups: {}, warnings: [] };
    const t = String(text || "").replace(/^﻿/, "");
    if (/^#.*rsid/im.test(t) || /^rsid\s+chromosome/im.test(t)) {
      out.warnings.push("This is a raw genotype file. It does not contain places or ancestry percentages. Download your Ancestry Composition (or ethnicity estimate) instead and import that.");
      return out;
    }
    const head = t.split(/\r?\n/, 1)[0].toLowerCase();
    if (head.includes("ancestry") && head.includes("chromosome") && head.includes("start")) {
      const rows = t.split(/\r?\n/).slice(1).map((l) => l.split(","));
      const hIdx = head.split(",").map((h) => h.trim());
      const ai = hIdx.indexOf("ancestry"), si = hIdx.findIndex((h) => h.startsWith("start")), ei = hIdx.findIndex((h) => h.startsWith("end"));
      const ci = hIdx.indexOf("chromosome"), pi = hIdx.indexOf("copy");
      // 23andMe lists every level of its region tree (European, then Nordic,
      // then Swedish), each covering the same stretch of DNA. A label is a
      // parent of another when every segment of the other lies inside one of
      // its segments; only the most specific labels are kept, and the total
      // is the top-level labels' length, so nothing is counted twice.
      const segs = {};
      for (const r of rows) {
        if (r.length <= Math.max(ai, si, ei)) continue;
        const a = parseFloat(r[si]), b = parseFloat(r[ei]);
        if (!isFinite(a) || !isFinite(b)) continue;
        const where = (ci >= 0 ? r[ci].trim() : "") + "|" + (pi >= 0 ? r[pi].trim() : "");
        (segs[r[ai].trim()] = segs[r[ai].trim()] || []).push([where, Math.min(a, b), Math.max(a, b)]);
      }
      const len = (k) => segs[k].reduce((s, g) => s + g[2] - g[1], 0);
      const inside = (child, parent) => child !== parent && len(child) <= len(parent) &&
        segs[child].every((g) => segs[parent].some((h) => h[0] === g[0] && h[1] <= g[1] && g[2] <= h[2]));
      const labels = Object.keys(segs);
      // A parent with one child covers the same DNA as that child; then the
      // broader name (a super-region or a known grouping) is the parent, and
      // failing that, the label listed later in the file.
      const rank = (k) => (SUPER.has(k.toLowerCase()) ? 3 : GROUPS.has(k.toLowerCase()) ? 2 : 1);
      const under = (c, p) => inside(c, p) && (!inside(p, c) || rank(p) > rank(c) || (rank(p) === rank(c) && labels.indexOf(p) < labels.indexOf(c)));
      const hasParent = (k) => labels.some((p) => under(k, p));
      const hasChild = (k) => labels.some((c) => under(c, k));
      const total = labels.filter((k) => !hasParent(k)).reduce((s, k) => s + len(k), 0);
      if (total > 0) for (const k of labels) if (!hasChild(k)) out.composition.push({ label: k, pct: Math.round((len(k) / total) * 1000) / 10 });
    } else {
      const seen = new Set();
      for (const line of t.split(/\r?\n/)) {
        const m = line.match(/^\s*[-*•]?\s*([A-Za-z][A-Za-z ,&'’()\/.—-]*?)\s*[:\t,]?\s*(<\s*)?(\d{1,3}(?:\.\d+)?)\s*%/);
        if (m) {
          const label = m[1].replace(/[,:\s]+$/, "").trim();
          const key = label.toLowerCase();
          if (!seen.has(key)) { seen.add(key); out.composition.push({ label, pct: parseFloat(m[3]) }); }
        }
      }
    }
    const mat = t.match(/(?:maternal(?:\s+haplogroup)?|mt-?dna(?:\s+haplogroup)?)\s*[:\-–]?\s*([A-Z][A-Za-z0-9]*)/i);
    const pat = t.match(/(?:paternal(?:\s+haplogroup)?|y-?dna(?:\s+haplogroup)?)\s*[:\-–]?\s*([A-Z][A-Za-z0-9\-]*)/i);
    if (mat) out.haplogroups.maternal = mat[1];
    if (pat) out.haplogroups.paternal = pat[1];
    // Drop super-regions when more specific rows exist, to avoid double counting.
    const specific = out.composition.filter((c) => !SUPER.has(c.label.toLowerCase()) && !/^broadly|^unassigned|^trace/i.test(c.label));
    if (specific.length) out.composition = specific;
    out.composition = out.composition.filter((c) => c.pct > 0).sort((a, b) => b.pct - a.pct);
    return out;
  }

  /** Attach locations to a composition list. */
  function placeComposition(list) {
    return (list || []).map((c) => {
      const r = regionFor(c.label);
      return Object.assign({}, c, r ? { lat: r[0], lon: r[1] } : { unplaced: true });
    });
  }

  const api = { parse, routeFor: (h, kind) => routeFor(h, kind === "Y" ? Y : MT, kind === "Y" ? "Y" : "mt"), placeComposition, regionFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.LM = root.LM || {}).dna = api;
})(typeof window !== "undefined" ? window : globalThis);

/* GEDCOM 5.5 / 5.5.1 / 7 parser. Ancestry, MyHeritage, FamilySearch, Geni,
 * Gramps, RootsMagic and most desktop genealogy apps export this format.
 * Produces the Lineage Map tree shape (see model.js). */
(function (root) {
  const EVENT_TAGS = {
    BIRT: "birth", CHR: "christening", BAPM: "baptism", DEAT: "death", BURI: "burial", CREM: "cremation",
    RESI: "residence", IMMI: "immigration", EMIG: "emigration", NATU: "naturalization", CENS: "census",
    MARR: "marriage", EDUC: "education", GRAD: "graduation", OCCU: "occupation", RETI: "retirement",
    MILI: "military", _MILT: "military", EVEN: "event", BARM: "bar mitzvah", BASM: "bat mitzvah", ARVL: "arrival", DPRT: "departure",
  };
  const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

  /** Parse a GEDCOM date phrase to {year, est} (year may be fractional by month). */
  function parseDate(s) {
    if (!s) return null;
    const str = String(s).toUpperCase().trim();
    const est = /\b(ABT|ABOUT|EST|CAL|BEF|AFT|BET|FROM|CIRCA|C\.|INT)\b|~|\?/.test(str);
    const bc = /\b(B\.?C\.?|BCE)\b/.test(str);
    const m = str.match(/(?:(\d{1,2})\s+)?(?:(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\w*\s+)?(\d{3,4})(?:\/\d{1,2})?/);
    if (!m) return null;
    let year = parseInt(m[3], 10);
    const mon = m[2] ? MONTHS[m[2].slice(0, 3)] : 0;
    if (mon) year += (mon - 1) / 12;
    if (bc) year = -year;
    return { year: Math.round(year * 100) / 100, est };
  }

  function parseCoord(v) {
    if (!v) return null;
    const m = String(v).trim().match(/^([NSEW])?\s*(-?[\d.]+)/i);
    if (!m) return null;
    let n = parseFloat(m[2]);
    if (m[1] && /[SW]/i.test(m[1])) n = -Math.abs(n);
    return isFinite(n) ? n : null;
  }

  function lines(text) {
    return String(text).replace(/^﻿/, "").split(/\r\n|\r|\n/).map((raw) => {
      const m = raw.match(/^\s*(\d+)\s+(@[^@]+@\s+)?(\S+)(?:\s(.*))?$/);
      if (!m) return null;
      return { level: +m[1], xref: m[2] ? m[2].trim() : null, tag: m[3].toUpperCase(), value: m[4] != null ? m[4] : "" };
    }).filter(Boolean);
  }

  /** Build a nested record tree from flat lines. */
  function nest(ls) {
    const top = [];
    const stack = [];
    for (const l of ls) {
      const node = { tag: l.tag, xref: l.xref, value: l.value, children: [] };
      while (stack.length && stack[stack.length - 1].level >= l.level) stack.pop();
      if (l.tag === "CONC" || l.tag === "CONT") {
        const parent = stack.length ? stack[stack.length - 1].node : null;
        if (parent) parent.value += (l.tag === "CONT" ? "\n" : "") + l.value;
        continue;
      }
      if (!stack.length) top.push(node);
      else stack[stack.length - 1].node.children.push(node);
      stack.push({ level: l.level, node });
    }
    return top;
  }

  const child = (n, tag) => n.children.find((c) => c.tag === tag);
  const children = (n, tag) => n.children.filter((c) => c.tag === tag);

  function parse(text) {
    const recs = nest(lines(text));
    const people = [];
    const byX = {};
    const fams = [];
    const notesByX = {};
    for (const r of recs) if (r.tag === "NOTE" && r.xref) notesByX[r.xref] = r.value;

    for (const r of recs) {
      if (r.tag === "INDI") {
        const nameNode = child(r, "NAME");
        let name = nameNode ? nameNode.value.replace(/\//g, "").replace(/\s+/g, " ").trim() : "";
        if (!name && nameNode) {
          const g = child(nameNode, "GIVN"), s = child(nameNode, "SURN");
          name = [g && g.value, s && s.value].filter(Boolean).join(" ");
        }
        const sexN = child(r, "SEX");
        const p = { id: r.xref.replace(/@/g, ""), name: name || "Unnamed", sex: sexN ? sexN.value.trim().charAt(0).toUpperCase() : "", parents: [], events: [], notes: "" };
        for (const c of r.children) {
          const type = EVENT_TAGS[c.tag];
          if (type) {
            const dn = child(c, "DATE");
            const d = dn ? parseDate(dn.value) : null;
            const pl = child(c, "PLAC");
            const ev = { type, year: d ? d.year : null, est: d ? d.est : false, place: pl ? pl.value.trim() : "" };
            const typeN = child(c, "TYPE");
            if (typeN && c.tag === "EVEN") ev.type = typeN.value.trim().toLowerCase() || "event";
            if (c.tag === "OCCU" && c.value) ev.note = c.value.trim();
            const map = pl && child(pl, "MAP");
            if (map) {
              const la = child(map, "LATI"), lo = child(map, "LONG");
              const lat = la && parseCoord(la.value), lon = lo && parseCoord(lo.value);
              if (lat != null && lon != null) { ev.lat = lat; ev.lon = lon; }
            }
            const nn = child(c, "NOTE");
            if (nn && !ev.note) ev.note = nn.value.startsWith("@") ? notesByX[nn.value.trim()] || "" : nn.value;
            if (ev.year != null || ev.place) p.events.push(ev);
          } else if (c.tag === "NOTE") {
            const v = c.value.startsWith("@") ? notesByX[c.value.trim()] || "" : c.value;
            p.notes += (p.notes ? "\n" : "") + v;
          }
        }
        people.push(p);
        byX[r.xref] = p;
      } else if (r.tag === "FAM") {
        fams.push(r);
      }
    }
    for (const f of fams) {
      const h = child(f, "HUSB"), w = child(f, "WIFE");
      const parentIds = [h && byX[h.value.trim()], w && byX[w.value.trim()]].filter(Boolean).map((p) => p.id);
      for (const c of children(f, "CHIL")) {
        const kid = byX[c.value.trim()];
        if (kid) for (const pid of parentIds) if (!kid.parents.includes(pid)) kid.parents.push(pid);
      }
      const marr = child(f, "MARR");
      if (marr) {
        const dn = child(marr, "DATE"), pl = child(marr, "PLAC");
        const d = dn ? parseDate(dn.value) : null;
        for (const pid of parentIds) {
          const p = people.find((x) => x.id === pid);
          if (p && (d || pl)) p.events.push({ type: "marriage", year: d ? d.year : null, est: d ? d.est : false, place: pl ? pl.value.trim() : "" });
        }
      }
    }
    return { meta: { title: "Imported GEDCOM", source: "gedcom" }, people };
  }

  const api = { parse, parseDate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.LM = root.LM || {}).gedcom = api;
})(typeof window !== "undefined" ? window : globalThis);

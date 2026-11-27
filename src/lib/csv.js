/* CSV import for people who build a tree by hand in a spreadsheet.
 * Columns (header row required, order free, case-insensitive):
 *   id, name, sex, father_id, mother_id, birth_year, birth_place,
 *   death_year, death_place, events, notes
 * events: "1907|emigration|Hamburg, Germany; 1908|residence|New York, USA"
 * A "~" before a year marks it as an estimate (e.g. ~1880). */
(function (root) {
  function parseRows(text) {
    const rows = [];
    let row = [], cell = "", q = false;
    const s = String(text).replace(/^﻿/, "");
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (q) {
        if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && s[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ""));
  }

  function year(v) {
    const t = String(v || "").trim();
    if (!t) return { year: null, est: false };
    const est = /^~|^c\.?|abt|about|\?/i.test(t);
    const m = t.match(/-?\d{1,6}/);
    let y = m ? parseInt(m[0], 10) : null;
    if (y != null && /bce|bc\b/i.test(t)) y = -Math.abs(y);
    return { year: y, est };
  }

  function parse(text) {
    const rows = parseRows(text);
    if (!rows.length) return { meta: { title: "Imported CSV" }, people: [] };
    const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
    const col = (r, name) => { const i = head.indexOf(name); return i >= 0 ? (r[i] || "").trim() : ""; };
    const people = rows.slice(1).map((r, idx) => {
      const p = { id: col(r, "id") || "p" + (idx + 1), name: col(r, "name") || "Unnamed", sex: col(r, "sex").charAt(0).toUpperCase(), parents: [], events: [], notes: col(r, "notes") };
      for (const k of ["father_id", "mother_id"]) if (col(r, k)) p.parents.push(col(r, k));
      const b = year(col(r, "birth_year")), d = year(col(r, "death_year"));
      if (b.year != null || col(r, "birth_place")) p.events.push({ type: "birth", year: b.year, est: b.est, place: col(r, "birth_place") });
      if (d.year != null || col(r, "death_place")) p.events.push({ type: "death", year: d.year, est: d.est, place: col(r, "death_place") });
      for (const chunk of col(r, "events").split(";")) {
        const bits = chunk.split("|").map((x) => x.trim());
        if (bits.length < 2) continue;
        const y = year(bits[0]);
        p.events.push({ type: (bits.length > 2 ? bits[1] : "residence").toLowerCase(), year: y.year, est: y.est, place: bits.length > 2 ? bits[2] : bits[1] });
      }
      return p;
    });
    return { meta: { title: "Imported CSV", source: "csv" }, people };
  }

  const TEMPLATE = [
    "id,name,sex,father_id,mother_id,birth_year,birth_place,death_year,death_place,events,notes",
    'me,Your Name,,dad,mom,1990,"Columbus, Ohio, USA",,,"2012|residence|Chicago, Illinois, USA",',
    'dad,Your Father,M,grandpa,,~1960,"Boston, Massachusetts, USA",,,"1985|residence|Columbus, Ohio, USA",',
    'mom,Your Mother,F,,,~1962,"Toronto, Canada",,,,',
    'grandpa,Your Grandfather,M,,,1931,"Cork, Ireland",2001,"Boston, Massachusetts, USA","1950|emigration|Cobh, Ireland; 1950|immigration|Boston, Massachusetts, USA",',
  ].join("\n");

  const api = { parse, parseRows, TEMPLATE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.LM = root.LM || {}).csv = api;
})(typeof window !== "undefined" ? window : globalThis);

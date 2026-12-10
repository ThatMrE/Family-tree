/* Family-tree layout: everyone in rows by generation, parents above children.
 *
 * A family tree is not a tree (two parents, cousins who marry), so this is a
 * layered graph layout:
 *   1. rows: a child sits one row below its lowest parent; someone with no
 *      parents on record (a spouse who married in) sits one row above their
 *      highest child; people with no links at all go in the row whose births
 *      are closest to theirs;
 *   2. order within a row: a few up-and-down sweeps that pull each person
 *      toward the average position of their parents or children, keeping
 *      co-parents side by side;
 *   3. x positions: the same pull, with a minimum gap between neighbours.
 * Pure function of the tree, no DOM, so it can be tested in Node. */
(function (root) {
  const SEP = 1; // one unit = one node width plus the gap; the page scales it

  function years(p) {
    const ev = p.events || [];
    const b = ev.find((e) => e.type === "birth" || e.type === "christening" || e.type === "baptism");
    const d = ev.find((e) => e.type === "death" || e.type === "burial" || e.type === "cremation");
    const ys = ev.map((e) => e.year).filter((y) => y != null);
    return { b: b && b.year != null ? b.year : ys.length ? Math.min(...ys) : null, d: d && d.year != null ? d.year : null };
  }

  function layout(tree) {
    const people = (tree && tree.people) || [];
    const ids = new Set(people.map((p) => p.id));
    const parents = new Map(people.map((p) => [p.id, [...new Set((p.parents || []).filter((x) => ids.has(x) && x !== p.id))]]));
    const children = new Map(people.map((p) => [p.id, []]));
    for (const [c, ps] of parents) for (const p of ps) children.get(p).push(c);
    const born = new Map(people.map((p) => [p.id, years(p).b]));
    // Co-parents: two people who share a child.
    const partners = new Map(people.map((p) => [p.id, new Set()]));
    for (const ps of parents.values()) if (ps.length > 1) for (const a of ps) for (const b of ps) if (a !== b) partners.get(a).add(b);

    // 1. rows. Longest path from the top, guarded against loops in bad data.
    const level = new Map();
    const visiting = new Set();
    const depth = (id) => {
      if (level.has(id)) return level.get(id);
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const ps = parents.get(id);
      const l = ps.length ? Math.max(...ps.map(depth)) + 1 : 0;
      visiting.delete(id);
      level.set(id, l);
      return l;
    };
    people.forEach((p) => depth(p.id));
    // Then everyone with children drops to just above their highest child, so a
    // couple whose families are recorded to different depths still share a row.
    const pullDown = () => {
      for (let pass = 0; pass < people.length; pass++) {
        let moved = false;
        for (const p of [...people].sort((a, b) => level.get(b.id) - level.get(a.id))) {
          const kids = children.get(p.id);
          if (!kids.length) continue;
          const want = Math.min(...kids.map((k) => level.get(k))) - 1;
          if (want > level.get(p.id)) { level.set(p.id, want); moved = true; }
        }
        if (!moved) break;
      }
    };
    pullDown();
    // Any couple still split (one of them has a child higher up) shares the lower row; children move down to make room.
    const pushDown = () => {
      for (let pass = 0; pass < people.length; pass++) {
        let moved = false;
        for (const [c, ps] of parents) for (const q of ps) if (level.get(c) <= level.get(q)) { level.set(c, level.get(q) + 1); moved = true; }
        if (!moved) break;
      }
    };
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const p of people) {
        const rows = [...partners.get(p.id)].map((m) => level.get(m));
        if (rows.length && Math.max(...rows) > level.get(p.id)) { level.set(p.id, Math.max(...rows)); moved = true; }
      }
      if (!moved) break;
      pushDown();
      pullDown();
    }
    // People with no links at all: the row whose births are closest to theirs.
    const linked = people.filter((p) => parents.get(p.id).length || children.get(p.id).length);
    const loose = people.filter((p) => !parents.get(p.id).length && !children.get(p.id).length);
    const rowYear = new Map();
    for (const p of linked) {
      const b = born.get(p.id);
      if (b == null) continue;
      const r = rowYear.get(level.get(p.id)) || [0, 0];
      rowYear.set(level.get(p.id), [r[0] + b, r[1] + 1]);
    }
    const means = [...rowYear].map(([l, [s, n]]) => [l, s / n]);
    const maxLinked = linked.length ? Math.max(...linked.map((p) => level.get(p.id))) : -1;
    for (const p of loose) {
      const b = born.get(p.id);
      if (b != null && means.length) {
        let best = means[0];
        for (const m of means) if (Math.abs(m[1] - b) < Math.abs(best[1] - b)) best = m;
        level.set(p.id, best[0]);
      } else level.set(p.id, linked.length ? maxLinked + 1 : 0);
    }
    const min = people.length ? Math.min(...people.map((p) => level.get(p.id))) : 0;
    for (const p of people) level.set(p.id, level.get(p.id) - min);
    const nRows = people.length ? Math.max(...people.map((p) => level.get(p.id))) + 1 : 0;

    // 2. order within rows. Start in family order: walk down from the oldest
    // roots, each person followed by their partners and then their children,
    // so a family starts out side by side. Then sweep, and keep the order with
    // the fewest crossing lines.
    const rows = Array.from({ length: nRows }, () => []);
    const by = (a, b) => (born.get(a) ?? 1e9) - (born.get(b) ?? 1e9);
    const dfs = new Map();
    const visit = (id) => {
      const stack = [id];
      while (stack.length) {
        const v = stack.pop();
        if (dfs.has(v)) continue;
        dfs.set(v, dfs.size);
        const next = [...[...partners.get(v)].sort(by), ...children.get(v).slice().sort(by)];
        for (let i = next.length - 1; i >= 0; i--) if (!dfs.has(next[i])) stack.push(next[i]);
      }
    };
    people.map((p) => p.id).filter((id) => !parents.get(id).length).sort((a, b) => level.get(a) - level.get(b) || by(a, b)).forEach(visit);
    people.forEach((p) => visit(p.id));
    for (const p of people) rows[level.get(p.id)].push(p.id);
    const index = new Map();
    const reindex = () => rows.forEach((r) => r.forEach((id, i) => index.set(id, i)));
    const edges = [];
    for (const [c, ps] of parents) for (const p of ps) edges.push([p, c]);
    const crossings = () => {
      let n = 0;
      const byRows = new Map();
      for (const [p, c] of edges) { const k = level.get(p) + ">" + level.get(c); (byRows.get(k) || byRows.set(k, []).get(k)).push([index.get(p), index.get(c)]); }
      for (const es of byRows.values()) for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) if ((es[i][0] - es[j][0]) * (es[i][1] - es[j][1]) < 0) n++;
      return n;
    };
    const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const sweep = (r, from) => {
      const key = new Map();
      for (const id of r) {
        const rel = from(id);
        if (rel.length) key.set(id, mean(rel.map((x) => index.get(x))));
      }
      // Someone with nothing to pull toward stands beside a partner, or keeps their place.
      for (const id of r) if (!key.has(id)) {
        const mate = [...partners.get(id)].find((m) => key.has(m) && level.get(m) === level.get(id));
        key.set(id, mate ? key.get(mate) + 0.001 : index.get(id));
      }
      r.sort((a, b) => key.get(a) - key.get(b) || index.get(a) - index.get(b));
    };
    // A spouse is pulled toward both families: their own parents and their partners'.
    const famUp = (id) => {
      const out = [...parents.get(id)];
      for (const m of partners.get(id)) if (level.get(m) === level.get(id)) out.push(...parents.get(m));
      return out;
    };
    // Two starts, birth order and family order; each is swept, and the fewest crossings win.
    let best = null, bestN = Infinity;
    const keep = () => { const n = crossings(); if (n < bestN) { bestN = n; best = rows.map((r) => r.slice()); } };
    for (const start of [by, (a, b) => dfs.get(a) - dfs.get(b)]) {
      rows.forEach((r) => r.sort(start));
      reindex();
      keep();
      for (let it = 0; it < 12 && bestN > 0; it++) {
        for (let l = 1; l < nRows; l++) { sweep(rows[l], famUp); reindex(); }
        keep();
        for (let l = nRows - 2; l >= 0; l--) { sweep(rows[l], (id) => children.get(id)); reindex(); }
        keep();
      }
    }
    best.forEach((r, i) => { rows[i] = r; });
    // Partners in the same row stand together: each group of linked partners is
    // gathered at its average place, keeping its own left-to-right order.
    const groupOf = new Map();
    for (const r of rows) {
      const inRow = new Set(r);
      for (const id of r) {
        if (groupOf.has(id)) continue;
        const g = [], stack = [id];
        groupOf.set(id, g);
        while (stack.length) {
          const v = stack.pop();
          g.push(v);
          for (const m of partners.get(v)) if (inRow.has(m) && !groupOf.has(m)) { groupOf.set(m, g); stack.push(m); }
        }
      }
      const pos = new Map(r.map((id, i) => [id, i]));
      const groups = [...new Set(r.map((id) => groupOf.get(id)))];
      for (const g of groups) g.sort((x, y) => pos.get(x) - pos.get(y));
      groups.sort((g1, g2) => mean(g1.map((x) => pos.get(x))) - mean(g2.map((x) => pos.get(x))));
      r.splice(0, r.length, ...groups.flat());
    }
    reindex();

    // 3. x positions: pull toward relatives, keep a gap, average a left and a right pass.
    const x = new Map();
    rows.forEach((r) => r.forEach((id, i) => x.set(id, i * SEP)));
    const place = (r, want) => {
      const L = [], R = [];
      r.forEach((id, i) => { L[i] = i ? Math.max(want(id), L[i - 1] + SEP) : want(id); });
      for (let i = r.length - 1; i >= 0; i--) R[i] = i < r.length - 1 ? Math.min(want(r[i]), R[i + 1] - SEP) : want(r[i]);
      r.forEach((id, i) => x.set(id, (L[i] + R[i]) / 2));
    };
    const toward = (rel) => {
      const own = (id) => { const xs = rel(id).map((k) => x.get(k)); return xs.length ? mean(xs) : null; };
      return (id) => {
        // A group of partners centres on what its members want together.
        const g = groupOf.get(id), i = g.indexOf(id);
        const ws = g.map(own).filter((w) => w != null);
        const c = ws.length ? mean(ws) : mean(g.map((k) => x.get(k)));
        return c + (i - (g.length - 1) / 2) * SEP;
      };
    };
    for (let it = 0; it < 4; it++) {
      for (let l = 1; l < nRows; l++) place(rows[l], toward((id) => parents.get(id)));
      for (let l = nRows - 2; l >= 0; l--) place(rows[l], toward((id) => children.get(id)));
    }
    for (let l = 1; l < nRows; l++) place(rows[l], toward((id) => parents.get(id)));
    // Close empty bands that no line crosses (they open up between unrelated families).
    const spans = [];
    for (const [c, ps] of parents) for (const q of ps) spans.push([Math.min(x.get(q), x.get(c)), Math.max(x.get(q), x.get(c))]);
    const cols = [...new Set(x.values())].sort((a, b) => a - b);
    let shift = 0;
    const moveBy = new Map();
    for (let i = 1; i < cols.length; i++) {
      const a = cols[i - 1], b = cols[i];
      const gap = b - a;
      if (gap > 2 * SEP && !spans.some(([l, r]) => l <= a && r >= b)) shift += gap - 1.5 * SEP;
      moveBy.set(b, shift);
    }
    for (const [id, v] of x) x.set(id, v - (moveBy.get(v) || 0));
    const xs = [...x.values()];
    const x0 = xs.length ? Math.min(...xs) : 0;

    const nodes = people.map((p) => ({ id: p.id, row: level.get(p.id), x: x.get(p.id) - x0 }));
    const links = [];
    for (const [c, ps] of parents) for (const p of ps) links.push({ parent: p, child: c });
    return {
      nodes, links, rows: nRows,
      width: xs.length ? Math.max(...xs) - x0 + SEP : 0,
      parents, children,
    };
  }

  /** Everyone above and below one person: their ancestors and descendants. */
  function lineage(lay, id) {
    const out = new Set([id]);
    const walk = (next) => {
      const seen = new Set([id]), stack = [id];
      while (stack.length) for (const n of next.get(stack.pop()) || []) if (!seen.has(n)) { seen.add(n); out.add(n); stack.push(n); }
    };
    walk(lay.parents);
    walk(lay.children);
    return out;
  }

  const api = { layout, lineage };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.LM = root.LM || {}).pedigree = api;
})(typeof window !== "undefined" ? window : globalThis);

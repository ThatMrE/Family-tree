/* Sharing a whole map in a link, and reading zipped exports.
 *
 * A shared map travels in the part of the address after the #, which browsers
 * never send to a server: the link IS the data. Before a tree goes into a link,
 * anyone who may still be living is left out (no death or burial on record,
 * and born less than 100 years ago or birth unknown).
 *
 * The hash keeps to letters, digits and hyphens, because some embedding
 * viewers pass nothing else: base64url's "-" and "_" are written "-a" and "-b". */
(function (root) {
  const LIVING_YEARS = 100;
  const PREFIX = "map-";

  function isDead(p) { return (p.events || []).some((e) => e.type === "death" || e.type === "burial" || e.type === "cremation"); }
  function bornYear(p) {
    const b = (p.events || []).find((e) => e.type === "birth" || e.type === "christening" || e.type === "baptism");
    if (b && b.year != null) return b.year;
    const ys = (p.events || []).map((e) => e.year).filter((y) => y != null);
    return ys.length ? Math.min(...ys) : null;
  }
  /** Ids of people who may be living in `now` (a year). */
  function livingIds(tree, now) {
    const cut = now - LIVING_YEARS;
    const out = new Set();
    for (const p of tree.people || []) {
      if (p.living === true) { out.add(p.id); continue; }
      if (isDead(p)) continue;
      const y = bornYear(p);
      if (y == null || y > cut) out.add(p.id);
    }
    return out;
  }
  /** A copy of the tree without the people in `drop`, and without links to them. */
  function without(tree, drop) {
    const t = JSON.parse(JSON.stringify(tree));
    t.people = (t.people || []).filter((p) => !drop.has(p.id));
    for (const p of t.people) p.parents = (p.parents || []).filter((x) => !drop.has(x));
    if (t.meta && drop.has(t.meta.homePersonId)) delete t.meta.homePersonId;
    return t;
  }

  // ------------------------------------------------------------ bytes <-> hash text
  function b64url(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const b = typeof btoa === "function" ? btoa(s) : Buffer.from(s, "binary").toString("base64");
    return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64url(str) {
    const b = str.replace(/-/g, "+").replace(/_/g, "/");
    const s = typeof atob === "function" ? atob(b + "===".slice((b.length + 3) % 4)) : Buffer.from(b, "base64").toString("binary");
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  const toHash = (s) => s.replace(/-/g, "-a").replace(/_/g, "-b");
  const fromHash = (s) => s.replace(/-(a|b)/g, (m, c) => (c === "a" ? "-" : "_"));

  async function pipe(bytes, stream) {
    const r = new Blob([bytes]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(r).arrayBuffer());
  }
  const canZip = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

  /** Object -> hash text (without "#"). */
  async function encode(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (canZip()) return PREFIX + "z" + toHash(b64url(await pipe(raw, new CompressionStream("deflate-raw"))));
    return PREFIX + "u" + toHash(b64url(raw));
  }
  function isShared(hash) { return String(hash || "").replace(/^#/, "").startsWith(PREFIX); }
  /** Hash text -> object, or throws. */
  async function decode(hash) {
    const h = String(hash || "").replace(/^#/, "");
    if (!h.startsWith(PREFIX)) throw new Error("not a shared map");
    const kind = h[PREFIX.length], body = h.slice(PREFIX.length + 1);
    if (!/^[A-Za-z0-9-]*$/.test(body)) throw new Error("the link was changed or cut short");
    let bytes = unb64url(fromHash(body));
    if (kind === "z") {
      if (!canZip()) throw new Error("this browser can't open compressed links");
      bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
    } else if (kind !== "u") throw new Error("unknown link format");
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  // ------------------------------------------------------------ zip files
  /** Text files inside a .zip (stored or deflated entries). Returns [{name, text}]. */
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("not a zip file");
    const count = dv.getUint16(eocd + 10, true);
    let at = dv.getUint32(eocd + 16, true);
    const out = [], dec = new TextDecoder();
    for (let n = 0; n < count && dv.getUint32(at, true) === 0x02014b50; n++) {
      const method = dv.getUint16(at + 10, true), size = dv.getUint32(at + 20, true);
      const nameLen = dv.getUint16(at + 28, true), extra = dv.getUint16(at + 30, true), comment = dv.getUint16(at + 32, true);
      const local = dv.getUint32(at + 42, true);
      const name = dec.decode(u8.subarray(at + 46, at + 46 + nameLen));
      at += 46 + nameLen + extra + comment;
      if (name.endsWith("/") || /(^|\/)(__MACOSX|\.)/.test(name)) continue;
      if (!/\.(ged|gedcom|csv|json|txt|tsv)$/i.test(name)) continue;
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = u8.subarray(start, start + size);
      let bytes;
      if (method === 0) bytes = data;
      else if (method === 8 && canZip()) bytes = await pipe(data, new DecompressionStream("deflate-raw"));
      else continue;
      out.push({ name: name.split("/").pop(), text: dec.decode(bytes) });
    }
    return out;
  }

  /** A 23andMe "family tree" download: relatives with names, no places or dates. */
  function is23andMeTree(j) {
    return !!(j && Array.isArray(j.trees) && j.trees.some((t) => t && Array.isArray(t.nodes) && t.nodes.some((n) => n && "relationship_id" in n)));
  }

  const api = { livingIds, without, encode, decode, isShared, unzip, is23andMeTree, LIVING_YEARS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.LM = root.LM || {}).share = api;
})(typeof window !== "undefined" ? window : globalThis);

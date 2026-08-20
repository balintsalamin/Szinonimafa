// lexicon.js
// Tiszta, DOM-tól és D3-tól független logika.
// Ez a fájl nem nyúl a képernyőhöz - csak adatot alakít adattá,
// ezért egyszerűen tesztelhető sima Node.js-ből (lásd tests/lexicon.test.mjs).

const ACCENT_MAP = {
  á: "a", é: "e", í: "i",
  ó: "o", ö: "o", ő: "o",
  ú: "u", ü: "u", ű: "u",
};

/**
 * Kisbetűssé alakít és leveszi a magyar ékezeteket (pl. "Őrült" -> "orult").
 * Arra kell, hogy ékezet nélkül gépelt szavakra is találjunk egyezést.
 */
export function foldAccents(word) {
  return word
    .toLowerCase()
    .replace(/[áéíóöőúüű]/g, (ch) => ACCENT_MAP[ch] ?? ch);
}

/** Levágja a szóköröket, kisbetűssé alakít - a pontos (ékezethelyes) kulcshoz. */
export function normalizeKey(word) {
  return word.trim().toLowerCase();
}

/**
 * Előfeldolgozza a nyers { szó: [szinonimák...] } szótárat, hogy gyors,
 * kis/nagybetű- és ékezet-független keresést tegyen lehetővé.
 *
 * @param {Record<string, string[]>} rawData
 */
export function buildIndex(rawData) {
  const byKey = new Map(); // "orias" -> "óriás" (az eredeti, kanonikus alak)
  const byFolded = new Map(); // "orias" (ékezet nélkül) -> "óriás"

  for (const word of Object.keys(rawData)) {
    const key = normalizeKey(word);
    if (!byKey.has(key)) byKey.set(key, word);

    const folded = foldAccents(word);
    if (!byFolded.has(folded)) byFolded.set(folded, word);
  }

  /** Egy beírt szóhoz megkeresi a szótárban szereplő kanonikus alakot. */
  function resolve(input) {
    if (!input) return undefined;
    const key = normalizeKey(input);
    if (byKey.has(key)) return byKey.get(key);
    const folded = foldAccents(input);
    if (byFolded.has(folded)) return byFolded.get(folded);
    return undefined;
  }

  /** A beírt szó szinonimái (vagy undefined, ha nincs ilyen címszó). */
  function lookup(input) {
    const canonical = resolve(input);
    return canonical ? rawData[canonical] : undefined;
  }

  /** Címszavak kis/nagybetű-független "kezdődik ezzel" kereséshez (javaslatokhoz). */
  function suggest(prefix, limit = 8) {
    const key = normalizeKey(prefix);
    if (!key) return [];
    const out = [];
    for (const word of Object.keys(rawData)) {
      if (normalizeKey(word).startsWith(key)) {
        out.push(word);
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  return { resolve, lookup, suggest, words: Object.keys(rawData) };
}

/**
 * Felépíti egy gyökérszóból kiinduló szinonimafát `maxDepth` szintig.
 * Egy szó csak egyszer szerepelhet a fában (ciklusvédelem + átláthatóság),
 * ezt a `visited` halmaz tartja nyilván.
 *
 * @param {(word: string) => string[] | undefined} lookup
 * @param {string} rootWord
 * @param {{maxDepth?: number, maxChildren?: number, visited?: Set<string>}} [options]
 * @returns {{word: string, children: object[], hasMore: boolean, notFound: boolean}}
 */
export function buildTree(lookup, rootWord, options = {}) {
  const maxDepth = options.maxDepth ?? 1;
  const maxChildren = options.maxChildren ?? 10;
  const visited = options.visited ?? new Set([rootWord]);

  function buildNode(word, depth, syns) {
    const node = { word, children: [], hasMore: false, notFound: syns === undefined };
    if (!syns || depth >= maxDepth) {
      if (syns && syns.length > 0) node.hasMore = true;
      return node;
    }
    let shown = 0;
    for (const syn of syns) {
      if (visited.has(syn)) continue;
      if (shown >= maxChildren) {
        node.hasMore = true;
        break;
      }
      visited.add(syn);
      shown++;
      node.children.push(buildNode(syn, depth + 1, lookup(syn)));
    }
    return node;
  }

  return buildNode(rootWord, 0, lookup(rootWord));
}

/**
 * Egy meglévő csomópont kibontása (rákattintásra hívjuk).
 * Ugyanazt a `visited` halmazt kell átadni, amit a fa többi része is használ,
 * hogy egy szó ne jelenhessen meg kétszer a fa különböző ágain.
 *
 * @param {(word: string) => string[] | undefined} lookup
 * @param {string} word
 * @param {Set<string>} visited
 * @param {number} [maxChildren=10]
 * @returns {{children: object[], hasMore: boolean}}
 */
export function expandNode(lookup, word, visited, maxChildren = 10) {
  const syns = lookup(word) || [];
  const children = [];
  let hasMore = false;
  let shown = 0;
  for (const syn of syns) {
    if (visited.has(syn)) continue;
    if (shown >= maxChildren) {
      hasMore = true;
      break;
    }
    visited.add(syn);
    shown++;
    children.push({ word: syn, children: [], hasMore: false, notFound: lookup(syn) === undefined });
  }
  return { children, hasMore };
}

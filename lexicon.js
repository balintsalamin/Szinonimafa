// lexicon.js
// Tiszta, DOM-tól és D3-tól független logika.
// Ez a fájl nem nyúl a képernyőhöz - csak adatot alakít adattá,
// ezért egyszerűen tesztelhető sima Node.js-ből (lásd tests/lexicon.test.mjs).
//
// A szótár egy IRÁNYÍTATLAN gráfként van kezelve: ha "nagy" szinonimája
// "óriás", azt úgy tekintjük, mintha "óriás" is "nagy" felé mutatna, még ha
// a nyers szótárban ez csak egyirányúan van rögzítve. Ez teszi lehetővé a
// legrövidebb út keresést és a teljes háló bejárását.

const ACCENT_MAP = {
  á: "a", é: "e", í: "i",
  ó: "o", ö: "o", ő: "o",
  ú: "u", ü: "u", ű: "u",
};

/** Kisbetűssé alakít és leveszi a magyar ékezeteket (pl. "Őrült" -> "orult"). */
export function foldAccents(word) {
  return word
    .toLowerCase()
    .replace(/[áéíóöőúüű]/g, (ch) => ACCENT_MAP[ch] ?? ch);
}

/** Levágja a szóközöket, kisbetűssé alakít - a pontos (ékezethelyes) kulcshoz. */
export function normalizeKey(word) {
  return word.trim().toLowerCase();
}

/**
 * Előfeldolgozza a nyers { szó: [szinonimák...] } szótárat:
 *  - gyors, kis/nagybetű- és ékezet-független kereséshez (resolve/lookup/suggest)
 *  - egy irányítatlan szomszédsági gráfhoz (neighbors) a legrövidebb úthoz és
 *    a teljes háló bejárásához.
 *
 * @param {Record<string, string[]>} rawData
 */
export function buildIndex(rawData) {
  const byKey = new Map(); // "orias" -> "óriás" (eredeti, kanonikus alak)
  const byFolded = new Map(); // "orias" (ékezet nélkül) -> "óriás"

  for (const word of Object.keys(rawData)) {
    const key = normalizeKey(word);
    if (!byKey.has(key)) byKey.set(key, word);
    const folded = foldAccents(word);
    if (!byFolded.has(folded)) byFolded.set(folded, word);
  }

  /** Egy FELHASZNÁLÓ ÁLTAL BEÍRT szóhoz megkeresi a szótári kanonikus alakot. */
  function resolve(input) {
    if (!input) return undefined;
    const key = normalizeKey(input);
    if (byKey.has(key)) return byKey.get(key);
    const folded = foldAccents(input);
    if (byFolded.has(folded)) return byFolded.get(folded);
    return undefined;
  }

  /** A beírt szó (nyers, egyirányú) szótári szinonimalistája. */
  function lookup(input) {
    const canonical = resolve(input);
    return canonical ? rawData[canonical] : undefined;
  }

  /** Címszavak "kezdődik ezzel" kereséshez (javaslatokhoz, ill. útvonal-végpontokhoz). */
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

  // ---- irányítatlan szomszédsági gráf ----
  const adjacency = new Map();
  function addEdge(a, b) {
    let set = adjacency.get(a);
    if (!set) {
      set = new Set();
      adjacency.set(a, set);
    }
    set.add(b);
  }
  for (const [word, syns] of Object.entries(rawData)) {
    for (const raw of syns) {
      const target = resolve(raw) ?? raw; // ha maga is címszó, a kanonikus alakját használjuk
      if (target === word) continue;
      addEdge(word, target);
      addEdge(target, word);
    }
  }

  /**
   * Egy MÁR KANONIKUS/GRÁFBELI szó közvetlen szomszédai (nem fuzzy - a
   * felhasználói bevitelt előbb `resolve`-olni kell).
   */
  function neighbors(word) {
    const set = adjacency.get(word);
    return set ? Array.from(set) : [];
  }

  /** Mint a `neighbors(word).length`, de tömb-allokáció nélkül. */
  function neighborCount(word) {
    const set = adjacency.get(word);
    return set ? set.size : 0;
  }

  return { resolve, lookup, suggest, neighbors, neighborCount, words: Object.keys(rawData) };
}

/**
 * Legrövidebb út két (már kanonikus) szó között, szélességi kereséssel.
 * @param {(word: string) => string[]} neighborsFn
 * @returns {string[] | null} a szavak sorozata start-tól end-ig, vagy null, ha nincs út
 */
export function shortestPath(neighborsFn, start, end) {
  if (start === end) return [start];
  const visited = new Set([start]);
  const parent = new Map();
  const queue = [start];
  let qi = 0;
  while (qi < queue.length) {
    const current = queue[qi++];
    for (const next of neighborsFn(current)) {
      if (visited.has(next)) continue;
      visited.add(next);
      parent.set(next, current);
      if (next === end) {
        const path = [end];
        let cur = end;
        while (cur !== start) {
          cur = parent.get(cur);
          path.push(cur);
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

/**
 * Egy szó eddig fel nem fedezett szomszédainak felfedése (kattintásra hívjuk).
 * Mutálja a `revealed` halmazt.
 *
 * @returns {{word: string, from: string}[]} az újonnan felfedezett szavak, és hogy melyik szóból bukkantak elő
 */
export function revealNeighbors(neighborsFn, word, revealed, maxNew = 10) {
  const added = [];
  for (const next of neighborsFn(word)) {
    if (revealed.has(next)) continue;
    if (added.length >= maxNew) break;
    revealed.add(next);
    added.push({ word: next, from: word });
  }
  return added;
}

/**
 * Az induló szóból elérhető ÖSSZES szó felfedése szélességi kereséssel,
 * opcionális felső korláttal (teljesítmény-védelem nagy, sűrű komponensek ellen).
 * Mutálja a `revealed` halmazt.
 *
 * @returns {{word: string, from: string | null}[]}
 */
export function revealAll(neighborsFn, startWord, revealed, maxTotal = Infinity) {
  const added = [];
  if (!revealed.has(startWord)) {
    revealed.add(startWord);
    added.push({ word: startWord, from: null });
  }
  const queue = [startWord];
  let qi = 0;
  while (qi < queue.length && revealed.size < maxTotal) {
    const current = queue[qi++];
    for (const next of neighborsFn(current)) {
      if (revealed.has(next)) continue;
      if (revealed.size >= maxTotal) break;
      revealed.add(next);
      added.push({ word: next, from: current });
      queue.push(next);
    }
  }
  return added;
}

/**
 * Az összes él, aminek MINDKÉT végpontja szerepel a `revealed` halmazban -
 * ez adja a "hálót": nemcsak a felfedezés-fa élei, hanem minden valódi
 * szótári kapcsolat a jelenleg látható szavak között.
 *
 * @returns {{id: string, source: string, target: string}[]}
 */
export function computeEdges(neighborsFn, revealed) {
  const edges = [];
  const seen = new Set();
  for (const word of revealed) {
    for (const next of neighborsFn(word)) {
      if (next === word || !revealed.has(next)) continue;
      const a = word < next ? word : next;
      const b = word < next ? next : word;
      const key = `${a}\u0001${b}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ id: key, source: a, target: b });
    }
  }
  return edges;
}

/** Stabil kulcs egy (rendezetlen) élpárhoz - ugyanaz, mint a computeEdges belső kulcsa. */
export function edgeId(a, b) {
  return a < b ? `${a}\u0001${b}` : `${b}\u0001${a}`;
}

/**
 * "Zsákutcák" (legfeljebb 1 megmaradó kapcsolattal rendelkező szavak)
 * iteratív eltávolítása: ha egy szónak csak 1 (vagy 0) szomszédja marad a
 * MÉG EL NEM TÁVOLÍTOTT csúcsok közt, az is zsákutcának számít - így egy
 * teljes, sehova sem vezető lánc egyszerre lekopik, nem csak a legvégén lévő
 * szó. A `protectedIds`-ben szereplő szavak (pl. a gyökér, vagy egy kiemelt
 * legrövidebb út csúcsai) sosem kerülnek eltávolításra.
 *
 * @param {string[]} nodeIds
 * @param {{source: string, target: string}[]} edges
 * @param {Set<string>} protectedIds
 * @returns {Set<string>} az eltávolítandó szavak halmaza
 */
export function computeDeadEnds(nodeIds, edges, protectedIds) {
  const adjacency = new Map();
  for (const id of nodeIds) adjacency.set(id, new Set());
  for (const e of edges) {
    if (adjacency.has(e.source)) adjacency.get(e.source).add(e.target);
    if (adjacency.has(e.target)) adjacency.get(e.target).add(e.source);
  }

  const degree = new Map();
  for (const [id, nbs] of adjacency) degree.set(id, nbs.size);

  const removed = new Set();
  const queue = [];
  for (const [id, d] of degree) {
    if (d <= 1 && !protectedIds.has(id)) queue.push(id);
  }

  let qi = 0;
  while (qi < queue.length) {
    const id = queue[qi++];
    if (removed.has(id)) continue;
    removed.add(id);
    for (const nb of adjacency.get(id)) {
      if (removed.has(nb) || protectedIds.has(nb)) continue;
      degree.set(nb, degree.get(nb) - 1);
      if (degree.get(nb) <= 1) queue.push(nb);
    }
  }
  return removed;
}

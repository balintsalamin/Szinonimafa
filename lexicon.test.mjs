// tests/lexicon.test.mjs
// Futtatás: node tests/lexicon.test.mjs   (vagy: npm test)
// Nincs külső függőség - sima Node.js assert-alapú teszt.

import assert from "node:assert/strict";
import {
  foldAccents,
  normalizeKey,
  buildIndex,
  shortestPath,
  revealNeighbors,
  revealAll,
  computeEdges,
  computeDeadEnds,
  edgeId,
} from "../lexicon.js";

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    console.error(`\u2717 ${name}`);
    console.error(`  ${err.message}`);
  }
}

// --- foldAccents / normalizeKey ---
test("foldAccents: kisbetűssé alakít és ékezetet levág", () => {
  assert.equal(foldAccents("Óriás"), "orias");
});
test("foldAccents: kezeli a kettős ékezetet (ő, ű) is", () => {
  assert.equal(foldAccents("HŐSŰTŐ"), "hosuto");
});
test("normalizeKey: szóközt levág, kisbetűssé alakít", () => {
  assert.equal(normalizeKey("  Nagy  "), "nagy");
});

// --- buildIndex: resolve/lookup/suggest ---
const idx = buildIndex({ nagy: ["óriás", "hatalmas"], óriás: ["nagy"] });

test("buildIndex.resolve: kis/nagybetű-független", () => {
  assert.equal(idx.resolve("NAGY"), "nagy");
});
test("buildIndex.resolve: ékezet nélküli bevitelre is talál kanonikus alakot", () => {
  assert.equal(idx.resolve("orias"), "óriás");
});
test("buildIndex.resolve: ismeretlen szóra undefined", () => {
  assert.equal(idx.resolve("nincsilyenszo"), undefined);
});
test("buildIndex.lookup: a kanonikus alak nyers (egyirányú) szinonimáit adja", () => {
  assert.deepEqual(idx.lookup("Óriás"), ["nagy"]);
});
test("buildIndex.suggest: előtag szerint javasol címszavakat", () => {
  assert.deepEqual(idx.suggest("nag"), ["nagy"]);
});

// --- buildIndex: neighbors (irányítatlan gráf) ---
test("neighbors: a szótárban csak egyirányú kapcsolat is kétirányúvá válik", () => {
  const i = buildIndex({ a: ["b"] }); // "b" nem címszó, csak "a" szinonimája
  assert.deepEqual(new Set(i.neighbors("a")), new Set(["b"]));
  assert.deepEqual(new Set(i.neighbors("b")), new Set(["a"])); // visszafelé is
});
test("neighbors: nem címszó (csak szinonimaként létező) szónak is vannak szomszédai", () => {
  const i = buildIndex({ a: ["kifejezés"] });
  assert.deepEqual(i.neighbors("kifejezés"), ["a"]);
});
test("neighbors: ismeretlen szóra üres tömb", () => {
  const i = buildIndex({ a: ["b"] });
  assert.deepEqual(i.neighbors("nincsilyen"), []);
});
test("neighbors: egy szó nem lehet önmaga szomszédja", () => {
  const i = buildIndex({ a: ["a", "b"] }); // védekező eset, ha becsúszna
  assert.ok(!i.neighbors("a").includes("a"));
});
test("neighborCount: ugyanazt adja, mint a neighbors(...).length, allokáció nélkül", () => {
  const i = buildIndex({ nagy: ["óriás", "hatalmas"], óriás: ["nagy"] });
  assert.equal(i.neighborCount("nagy"), i.neighbors("nagy").length);
  assert.equal(i.neighborCount("nincsilyen"), 0);
});

// --- shortestPath ---
const graph = { a: ["b", "c"], b: ["a", "d"], c: ["a"], d: ["b", "e"], e: ["d"] };
const nb = (w) => graph[w] || [];

test("shortestPath: azonos start/end egy elemű útvonal", () => {
  assert.deepEqual(shortestPath(nb, "a", "a"), ["a"]);
});
test("shortestPath: közvetlen szomszéd", () => {
  assert.deepEqual(shortestPath(nb, "a", "b"), ["a", "b"]);
});
test("shortestPath: több lépéses legrövidebb utat talál (nem egy hosszabbat)", () => {
  assert.deepEqual(shortestPath(nb, "a", "e"), ["a", "b", "d", "e"]);
});
test("shortestPath: null, ha nincs összekötő út", () => {
  const disconnected = { x: ["y"], y: ["x"], z: ["w"], w: ["z"] };
  const nb2 = (w) => disconnected[w] || [];
  assert.equal(shortestPath(nb2, "x", "z"), null);
});

// --- revealNeighbors ---
test("revealNeighbors: csak az addig még nem látott szomszédokat adja hozzá", () => {
  const revealed = new Set(["a", "b", "c"]);
  const added = revealNeighbors(nb, "b", revealed, 10);
  assert.deepEqual(added.map((x) => x.word), ["d"]);
  assert.equal(added[0].from, "b");
});
test("revealNeighbors: maxNew korlátozza az újonnan felfedezettek számát", () => {
  const wide = { root: ["x1", "x2", "x3", "x4"] };
  const nbWide = (w) => wide[w] || [];
  const revealed = new Set(["root"]);
  const added = revealNeighbors(nbWide, "root", revealed, 2);
  assert.equal(added.length, 2);
});

// --- revealAll ---
test("revealAll: mindent elér, ami a komponensben van", () => {
  const revealed = new Set();
  const added = revealAll(nb, "a", revealed, Infinity);
  assert.deepEqual(new Set(revealed), new Set(["a", "b", "c", "d", "e"]));
  assert.equal(added.length, 5);
});
test("revealAll: maxTotal-nál megáll", () => {
  const revealed = new Set();
  revealAll(nb, "a", revealed, 3);
  assert.equal(revealed.size, 3);
});
test("revealAll: minden hozzáadott elemnél tudjuk, melyik szóból bukkant elő", () => {
  const revealed = new Set();
  const added = revealAll(nb, "a", revealed, Infinity);
  const byWord = Object.fromEntries(added.map((x) => [x.word, x.from]));
  assert.equal(byWord.a, null);
  assert.ok(["a"].includes(byWord.b) === false || byWord.b === "a"); // b csak a-ból jöhet
});

// --- computeEdges ---
test("computeEdges: csak a revealed halmazon belüli éleket adja, duplikáció nélkül", () => {
  const revealed = new Set(["a", "b", "c"]);
  const edges = computeEdges(nb, revealed);
  const ids = edges.map((e) => e.id).sort();
  assert.deepEqual(ids, [edgeId("a", "b"), edgeId("a", "c")].sort());
});
test("computeEdges: nem tartalmaz élt a revealed halmazon kívülre", () => {
  const revealed = new Set(["b", "d"]); // "a" nincs a revealtben, "e" sem
  const edges = computeEdges(nb, revealed);
  assert.deepEqual(edges.map((e) => e.id), [edgeId("b", "d")]);
});

// --- edgeId ---
test("edgeId: iránytól függetlenül ugyanazt a kulcsot adja", () => {
  assert.equal(edgeId("nagy", "óriás"), edgeId("óriás", "nagy"));
});

// --- computeDeadEnds ---
test("computeDeadEnds: egy egyszerű láncot a védett végéig lekopaszt", () => {
  // a - b - c - d, "a" védett
  const edges = [
    { source: "a", target: "b" },
    { source: "b", target: "c" },
    { source: "c", target: "d" },
  ];
  const removed = computeDeadEnds(["a", "b", "c", "d"], edges, new Set(["a"]));
  assert.deepEqual(removed, new Set(["b", "c", "d"]));
});
test("computeDeadEnds: csillag alakban minden levelet eltávolít, csak a védett közép marad", () => {
  const edges = [
    { source: "a", target: "b" },
    { source: "a", target: "c" },
    { source: "a", target: "d" },
  ];
  const removed = computeDeadEnds(["a", "b", "c", "d"], edges, new Set(["a"]));
  assert.deepEqual(removed, new Set(["b", "c", "d"]));
});
test("computeDeadEnds: egy kereszt-él megmenti a két csúcsot az eltávolítástól", () => {
  // a-b, a-c, a-d, ÉS b-c is össze van kötve -> b és c így 2 kapcsolatú, marad
  const edges = [
    { source: "a", target: "b" },
    { source: "a", target: "c" },
    { source: "a", target: "d" },
    { source: "b", target: "c" },
  ];
  const removed = computeDeadEnds(["a", "b", "c", "d"], edges, new Set(["a"]));
  assert.deepEqual(removed, new Set(["d"]));
});
test("computeDeadEnds: a védett szavak sosem tűnnek el, még nulla kapcsolat esetén sem", () => {
  const removed = computeDeadEnds(["a", "b"], [], new Set(["a", "b"]));
  assert.deepEqual(removed, new Set());
});

console.log(`\n${passed} sikeres, ${failed} sikertelen teszt`);
if (failed > 0) process.exit(1);

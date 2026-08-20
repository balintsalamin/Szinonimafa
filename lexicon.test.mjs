// tests/lexicon.test.mjs
// Futtatás: node tests/lexicon.test.mjs   (vagy: npm test)
// Nincs külső függőség - sima Node.js assert-alapú teszt.

import assert from "node:assert/strict";
import { foldAccents, normalizeKey, buildIndex, buildTree, expandNode } from "../lexicon.js";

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

// --- foldAccents ---
test("foldAccents: kisbetűssé alakít és ékezetet levág", () => {
  assert.equal(foldAccents("Óriás"), "orias");
});
test("foldAccents: kezeli a kettős ékezetet (ő, ű) is", () => {
  assert.equal(foldAccents("HŐSŰTŐ"), "hosuto");
});

// --- normalizeKey ---
test("normalizeKey: szóközt levág, kisbetűssé alakít", () => {
  assert.equal(normalizeKey("  Nagy  "), "nagy");
});

// --- buildIndex ---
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
test("buildIndex.lookup: a kanonikus alak szinonimáit adja vissza", () => {
  assert.deepEqual(idx.lookup("Óriás"), ["nagy"]);
});
test("buildIndex.suggest: előtag szerint javasol címszavakat", () => {
  assert.deepEqual(idx.suggest("nag"), ["nagy"]);
});

// --- buildTree ---
const data = {
  nagy: ["óriás", "hatalmas", "jókora"],
  óriás: ["nagy", "gigantikus"],
  hatalmas: ["nagy"],
};
const lookup = (w) => data[w];

test("buildTree: a gyökér szava helyes", () => {
  const t = buildTree(lookup, "nagy", { maxDepth: 1, maxChildren: 10 });
  assert.equal(t.word, "nagy");
});
test("buildTree: 1 mélységben minden szinonima megjelenik, ha a limit elég nagy", () => {
  const t = buildTree(lookup, "nagy", { maxDepth: 1, maxChildren: 10 });
  assert.deepEqual(t.children.map((c) => c.word), ["óriás", "hatalmas", "jókora"]);
});
test("buildTree: maxDepth=1 esetén a gyerekeknek nincs saját gyerekük", () => {
  const t = buildTree(lookup, "nagy", { maxDepth: 1, maxChildren: 10 });
  assert.ok(t.children.every((c) => c.children.length === 0));
});
test("buildTree: ciklusvédelem - a gyökér nem jelenik meg újra mélyebb szinten", () => {
  const t = buildTree(lookup, "nagy", { maxDepth: 2, maxChildren: 10 });
  const oriasNode = t.children.find((c) => c.word === "óriás");
  assert.ok(oriasNode.children.every((c) => c.word !== "nagy"));
});
test("buildTree: maxChildren korlátozza a gyerekek számát, és jelzi ha volt levágás", () => {
  const t = buildTree(lookup, "nagy", { maxDepth: 1, maxChildren: 2 });
  assert.equal(t.children.length, 2);
  assert.equal(t.hasMore, true);
});
test("buildTree: nincs adat esetén notFound=true és üres gyereklista", () => {
  const t = buildTree(lookup, "ismeretlenszo", { maxDepth: 1 });
  assert.equal(t.notFound, true);
  assert.deepEqual(t.children, []);
});

// --- expandNode ---
test("expandNode: csak az addig még nem látott szinonimákat adja hozzá", () => {
  const visited = new Set(["nagy", "óriás", "hatalmas", "jókora"]);
  const result = expandNode(lookup, "óriás", visited, 10);
  assert.deepEqual(result.children.map((c) => c.word), ["gigantikus"]);
});
test("expandNode: a visited halmazt bővíti (mellékhatás), hogy máshol ne ismétlődjön", () => {
  const visited = new Set(["nagy"]);
  expandNode(lookup, "nagy", visited, 10);
  assert.ok(visited.has("óriás") && visited.has("hatalmas") && visited.has("jókora"));
});
test("expandNode: maxChildren-nél többet nem ad vissza, és jelzi a hasMore-t", () => {
  const visited = new Set(["nagy"]);
  const result = expandNode(lookup, "nagy", visited, 1);
  assert.equal(result.children.length, 1);
  assert.equal(result.hasMore, true);
});

console.log(`\n${passed} sikeres, ${failed} sikertelen teszt`);
if (failed > 0) process.exit(1);

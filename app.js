// app.js
// A böngészőhöz, a DOM-hoz és a D3-hoz kötött réteg.
// A tényleges fa-logika a lexicon.js-ben van (DOM-mentes, tesztelt),
// ez a fájl csak "bekapcsolja a villanyt": adatbetöltés, esemény-bekötés,
// és a radiális fa kirajzolása D3-mal.

import { buildIndex, buildTree, expandNode } from "./lexicon.js";

const DEFAULT_MAX_CHILDREN = 10;
const MIN_MAX_CHILDREN = 4;
const MAX_MAX_CHILDREN = 16;
const SEED_WORDS = ["nagy", "szép", "gyors", "boldog", "okos"];

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const DURATION = reduceMotion ? 1 : 550;
const DURATION_FAST = reduceMotion ? 1 : 260;

const els = {
  searchForm: document.getElementById("search-form"),
  searchInput: document.getElementById("search-input"),
  searchBtn: document.getElementById("search-btn"),
  suggestions: document.getElementById("suggestions"),
  seedRow: document.getElementById("seed-row"),
  settingsBtn: document.getElementById("settings-btn"),
  settingsPanel: document.getElementById("settings-panel"),
  breadthRange: document.getElementById("breadth-range"),
  breadthValue: document.getElementById("breadth-value"),
  resetBtn: document.getElementById("reset-btn"),
  canvasWrap: document.getElementById("canvas-wrap"),
  svg: document.getElementById("tree-canvas"),
  message: document.getElementById("canvas-message"),
  messageTitle: document.getElementById("canvas-message-title"),
  messageBody: document.getElementById("canvas-message-body"),
};

const state = {
  index: null,
  visited: new Set(),
  root: null, // sima (nem D3) fa-objektum, lásd lexicon.js buildTree/expandNode
  maxChildren: DEFAULT_MAX_CHILDREN,
  needsCenter: false,
};

let gLinks, gNodes, zoomG, zoomBehavior;
let nodeUid = 0;
let resizeTimer = null;

// ============================================================
// Indítás
// ============================================================

function init() {
  buildSeedChips();
  setupSvgSkeleton();
  wireSearchInput();
  wireSettings();
  showMessage("loading", "Szótár betöltése\u2026", "Egy pillanat - a magyar szinonimaszótárat olvassuk be.");
  loadData();
}

async function loadData() {
  try {
    const res = await fetch("./synonyms.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    state.index = buildIndex(raw);
    els.searchInput.disabled = false;
    els.searchInput.placeholder = "Írj be egy magyar szót\u2026";
    els.searchBtn.disabled = false;
    showMessage("empty", "Kezdj egy szóval", "Írj be egy magyar szót fent, vagy indulj ki egy példából.");
  } catch (err) {
    console.error(err);
    showMessage(
      "error",
      "Nem sikerült betölteni a szótárat",
      "Ellenőrizd, hogy a synonyms.json a többi fájl mellett van-e, és hogy nem közvetlenül file://-ként nyitottad-e meg - ehhez helyi szerver kell (lásd README.md)."
    );
  }
}

// ============================================================
// Keresés + javaslatok + chipek
// ============================================================

function buildSeedChips() {
  for (const word of SEED_WORDS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.textContent = word;
    btn.addEventListener("click", () => runSearch(word));
    els.seedRow.appendChild(btn);
  }
}

function runSearch(rawWord) {
  els.suggestions.replaceChildren();
  if (!state.index) return;
  const canonical = state.index.resolve(rawWord);
  els.searchInput.value = rawWord;
  if (!canonical) {
    state.root = null;
    clearTree();
    showMessage(
      "error",
      `\u201E${rawWord.trim()}\u201D nem szerepel a szótárban`,
      "A szótárban főleg alapszavak (szótövek) vannak, ragozott alakok nem mindig. Próbálj egy másik szót, vagy nézd meg a javaslatokat gépelés közben."
    );
    return;
  }
  els.seedRow.classList.add("hidden");
  hideMessage();
  state.visited = new Set([canonical]);
  state.root = buildTree(state.index.lookup, canonical, {
    maxDepth: 1,
    maxChildren: state.maxChildren,
    visited: state.visited,
  });
  state.root.isRoot = true;
  state.needsCenter = true;
  render(null);
}

function wireSearchInput() {
  els.searchForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const value = els.searchInput.value.trim();
    if (value) runSearch(value);
  });

  els.searchInput.addEventListener("input", () => {
    const value = els.searchInput.value.trim();
    els.suggestions.replaceChildren();
    if (!state.index || value.length === 0) return;
    const matches = state.index.suggest(value, 8);
    for (const word of matches) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = word;
      btn.addEventListener("click", () => {
        els.suggestions.replaceChildren();
        runSearch(word);
      });
      els.suggestions.appendChild(btn);
    }
  });

  document.addEventListener("click", (ev) => {
    if (!els.searchForm.contains(ev.target)) els.suggestions.replaceChildren();
  });
}

// ============================================================
// Beállítások
// ============================================================

function wireSettings() {
  els.settingsBtn.addEventListener("click", () => {
    els.settingsPanel.toggleAttribute("hidden");
  });

  document.addEventListener("click", (ev) => {
    const panelOpen = !els.settingsPanel.hasAttribute("hidden");
    if (panelOpen && !els.settingsPanel.contains(ev.target) && ev.target !== els.settingsBtn) {
      els.settingsPanel.setAttribute("hidden", "");
    }
  });

  els.breadthRange.min = String(MIN_MAX_CHILDREN);
  els.breadthRange.max = String(MAX_MAX_CHILDREN);
  els.breadthRange.value = String(state.maxChildren);
  els.breadthValue.textContent = String(state.maxChildren);

  els.breadthRange.addEventListener("input", () => {
    state.maxChildren = Number(els.breadthRange.value);
    els.breadthValue.textContent = String(state.maxChildren);
  });

  els.resetBtn.addEventListener("click", () => {
    state.root = null;
    state.visited = new Set();
    clearTree();
    els.seedRow.classList.remove("hidden");
    els.searchInput.value = "";
    els.searchInput.focus();
    showMessage("empty", "Kezdj egy szóval", "Írj be egy magyar szót fent, vagy indulj ki egy példából.");
  });
}

// ============================================================
// Üzenetek a vászon fölött
// ============================================================

function showMessage(kind, title, body) {
  els.message.classList.toggle("error", kind === "error");
  els.messageTitle.textContent = title;
  els.messageBody.textContent = body;
  els.message.removeAttribute("hidden");
}

function hideMessage() {
  els.message.setAttribute("hidden", "");
}

function clearTree() {
  if (gNodes) gNodes.selectAll("*").remove();
  if (gLinks) gLinks.selectAll("*").remove();
}

// ============================================================
// SVG váz + zoom/pan
// ============================================================

function setupSvgSkeleton() {
  const svg = d3.select(els.svg);
  zoomG = svg.append("g").attr("class", "viewport");
  gLinks = zoomG.append("g").attr("class", "links");
  gNodes = zoomG.append("g").attr("class", "nodes");

  zoomBehavior = d3
    .zoom()
    .scaleExtent([0.3, 2.5])
    .on("zoom", (event) => zoomG.attr("transform", event.transform));

  svg.call(zoomBehavior);

  // kiinduló középre-igazítás, mielőtt bármilyen fa létezne
  const rect = els.canvasWrap.getBoundingClientRect();
  svg.call(zoomBehavior.transform, d3.zoomIdentity.translate(rect.width / 2, rect.height / 2));

  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.root) render(null);
    }, 120);
  });
}

function centerView(animated) {
  const rect = els.canvasWrap.getBoundingClientRect();
  const svg = d3.select(els.svg);
  const t = d3.zoomIdentity.translate(rect.width / 2, rect.height / 2).scale(0.9);
  if (animated) svg.transition().duration(DURATION).call(zoomBehavior.transform, t);
  else svg.call(zoomBehavior.transform, t);
}

// ============================================================
// Csomópont keresés szó szerint (az animáció kiindulópontjához)
// ============================================================

function findNode(node, word) {
  if (!node) return null;
  if (node.word === word) return node;
  for (const child of node.children) {
    const found = findNode(child, word);
    if (found) return found;
  }
  return null;
}

// ============================================================
// Kattintás egy csomóponton / a "+N" jelvényen
// ============================================================

function remainingSynonyms(word) {
  const syns = state.index.lookup(word) || [];
  return syns.filter((s) => !state.visited.has(s)).length;
}

function activateNode(node) {
  if (node.notFound) return;
  if (node.isRoot) return; // a gyökér mindig nyitva marad - bővítéshez lásd a "+N" jelvényt
  if (node.children.length > 0) {
    node.collapsed = !node.collapsed;
    render(node.word);
    return;
  }
  if (remainingSynonyms(node.word) === 0) return;
  const result = expandNode(state.index.lookup, node.word, state.visited, state.maxChildren);
  node.children = result.children;
  node.collapsed = false;
  render(node.word);
}

function loadMore(node) {
  const result = expandNode(state.index.lookup, node.word, state.visited, state.maxChildren);
  node.children.push(...result.children);
  node.collapsed = false;
  render(node.word);
}

// ============================================================
// Renderelés (D3 radiális fa)
// ============================================================

function classifyNode(d) {
  const data = d.data;
  if (data.notFound) return "leaf";
  if (data.children.length > 0 && !data.collapsed) return "expanded";
  if (data.children.length > 0 && data.collapsed) return "expandable";
  return remainingSynonyms(data.word) > 0 ? "expandable" : "leaf";
}

function badgeText(d) {
  if (d.data.children.length === 0 || d.data.collapsed) return "";
  const remaining = remainingSynonyms(d.data.word);
  return remaining > 0 ? `+${remaining}` : "";
}

function ariaLabelFor(d) {
  const cls = classifyNode(d);
  if (cls === "leaf") return `${d.data.word}, nincs több szinonima`;
  if (cls === "expanded") return `${d.data.word}, kattints az összecsukáshoz`;
  return `${d.data.word}, kattints a bővítéshez`;
}

// x/y itt szándékosan szög/sugár (nem kartéziánus) - így közvetlenül
// átadható a radialGen(...).angle(p=>p.x).radius(p=>p.y) generátornak.
function cartesianToPolar(px, py) {
  return { x: Math.atan2(py, px) + Math.PI / 2, y: Math.hypot(px, py) };
}

/** @param {string|null} originWord - melyik szóból induljon az új elemek animációja (null = gyökér/középpont) */
function render(originWord) {
  if (!state.root) return;
  const rect = els.canvasWrap.getBoundingClientRect();
  const width = Math.max(rect.width, 240);
  const height = Math.max(rect.height, 240);
  const radius = Math.max(Math.min(width, height) / 2 - 56, 60);

  d3.select(els.svg).attr("viewBox", [0, 0, width, height]);

  const hierarchyRoot = d3.hierarchy(state.root, (d) => (d.collapsed ? null : d.children));
  const layout = d3
    .tree()
    .size([2 * Math.PI, radius])
    .separation((a, b) => ((a.parent === b.parent ? 1.4 : 2.6) / Math.max(a.depth, 1)));
  layout(hierarchyRoot);

  const nodes = hierarchyRoot.descendants();
  const links = hierarchyRoot.links();

  for (const d of nodes) {
    if (d.data._uid === undefined) d.data._uid = ++nodeUid;
    const [px, py] = d3.pointRadial(d.x, d.y);
    d._px = px;
    d._py = py;
  }

  const originNode = originWord ? findNode(state.root, originWord) : null;
  const origin =
    originNode && originNode._px0 !== undefined ? { x: originNode._px0, y: originNode._py0 } : { x: 0, y: 0 };
  const originPolar = cartesianToPolar(origin.x, origin.y);
  const radialGen = d3.linkRadial().angle((p) => p.x).radius((p) => p.y);

  // ---------------- linkek ----------------
  gLinks
    .selectAll("path")
    .data(links, (d) => d.target.data._uid)
    .join(
      (enter) =>
        enter
          .append("path")
          .attr("class", "link")
          .attr("d", radialGen({ source: originPolar, target: originPolar }))
          .transition()
          .duration(DURATION)
          .attr("d", (d) => radialGen({ source: { x: d.source.x, y: d.source.y }, target: { x: d.target.x, y: d.target.y } })),
      (update) =>
        update
          .transition()
          .duration(DURATION)
          .attr("d", (d) => radialGen({ source: { x: d.source.x, y: d.source.y }, target: { x: d.target.x, y: d.target.y } })),
      (exit) => exit.transition().duration(DURATION_FAST).style("opacity", 0).remove()
    );

  // ---------------- csomópontok ----------------
  const nodeSel = gNodes
    .selectAll("g.node")
    .data(nodes, (d) => d.data._uid)
    .join(
      (enter) => {
        const g = enter.append("g").attr("transform", `translate(${origin.x},${origin.y})`).style("opacity", 0);
        g.append("circle").attr("r", 1e-6);
        g.append("text").attr("class", "label");
        g.append("text").attr("class", "more-badge");
        return g;
      },
      (update) => update,
      (exit) =>
        exit
          .transition()
          .duration(DURATION_FAST)
          .style("opacity", 0)
          .attr("transform", `translate(${origin.x},${origin.y})`)
          .remove()
    );

  nodeSel
    .attr("class", (d) => `node ${classifyNode(d)}${d.data.isRoot ? " root" : ""}`)
    .attr("tabindex", (d) => (classifyNode(d) === "leaf" ? -1 : 0))
    .attr("role", "button")
    .attr("aria-label", ariaLabelFor)
    .on("click", (event, d) => {
      event.stopPropagation();
      activateNode(d.data);
    })
    .on("keydown", (event, d) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activateNode(d.data);
      }
    })
    .transition()
    .duration(DURATION)
    .style("opacity", 1)
    .attr("transform", (d) => `translate(${d._px},${d._py})`);

  nodeSel
    .select("circle")
    .transition()
    .duration(DURATION)
    .attr("r", (d) => (d.data.isRoot ? 10 : 6));

  nodeSel
    .select("text.label")
    .attr("dy", "0.31em")
    .attr("text-anchor", (d) => (d.depth === 0 ? "middle" : d.x < Math.PI ? "start" : "end"))
    .attr("x", (d) => (d.depth === 0 ? 0 : d.x < Math.PI ? 10 : -10))
    .attr("y", (d) => (d.depth === 0 ? -18 : 0))
    .text((d) => d.data.word);

  nodeSel
    .select("text.more-badge")
    .attr("text-anchor", (d) => (d.depth === 0 ? "middle" : d.x < Math.PI ? "start" : "end"))
    .attr("x", (d) => (d.depth === 0 ? 0 : d.x < Math.PI ? 10 : -10))
    .attr("dy", (d) => (d.depth === 0 ? "2.3em" : "1.5em"))
    .text(badgeText)
    .style("display", (d) => (badgeText(d) ? null : "none"))
    .on("click", (event, d) => {
      event.stopPropagation();
      loadMore(d.data);
    });

  for (const d of nodes) {
    d.data._px0 = d._px;
    d.data._py0 = d._py;
  }

  if (state.needsCenter) {
    centerView(true);
    state.needsCenter = false;
  }
}

init();

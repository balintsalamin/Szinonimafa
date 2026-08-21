// app.js
// A böngészőhöz, a DOM-hoz és a D3-hoz kötött réteg.
// A tényleges gráf-logika a lexicon.js-ben van (DOM-mentes, tesztelt), ez a
// fájl adatot tölt be, eseményeket köt be, és egy erő-alapú (force-directed)
// hálóként rajzolja ki a felfedezett szavakat és kapcsolataikat.

import {
  buildIndex,
  shortestPath,
  revealNeighbors,
  revealAll,
  computeEdges,
  computeDeadEnds,
  edgeId,
} from "./lexicon.js";

const DEFAULT_MAX_CHILDREN = 10;
const MIN_MAX_CHILDREN = 4;
const MAX_MAX_CHILDREN = 16;
const SEED_WORDS = ["nagy", "szép", "gyors", "boldog", "okos"];
const EXPAND_ALL_CAP = 600;

// pontméret a szinonimák száma szerint (ha a toggle be van kapcsolva) -
// gyökvonás-skála, mert a KÖR TERÜLETE (nem a sugara) fejezze ki arányosan
// a fokszámot, ez a helyes érzékelési megfeleltetés
const DEGREE_DOMAIN_MAX = 80;
const RADIUS_RANGE = [5, 20];
const FIXED_RADIUS = { root: 10, normal: 6 };

// zoom-szint küszöbök a felirat-áttetszőséghez (szemantikus zoom)
const LOD_LOW = 0.7; // ez alatt: csak pontok
const LOD_HIGH = 1.4; // e fölött: teljesen látható felirat

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const DURATION = reduceMotion ? 1 : 600;
const DURATION_FAST = reduceMotion ? 1 : 260;

const els = {
  searchForm: document.getElementById("search-form"),
  searchInput: document.getElementById("search-input"),
  searchBtn: document.getElementById("search-btn"),
  suggestions: document.getElementById("suggestions"),
  seedRow: document.getElementById("seed-row"),

  pathBtn: document.getElementById("path-btn"),
  pathPanel: document.getElementById("path-panel"),
  pathInputA: document.getElementById("path-input-a"),
  pathInputB: document.getElementById("path-input-b"),
  pathBtnSubmit: document.getElementById("path-btn-submit"),
  pathStatus: document.getElementById("path-status"),

  settingsBtn: document.getElementById("settings-btn"),
  settingsPanel: document.getElementById("settings-panel"),
  breadthRange: document.getElementById("breadth-range"),
  breadthValue: document.getElementById("breadth-value"),
  sizeByDegreeToggle: document.getElementById("size-by-degree-toggle"),
  hideDeadEndsToggle: document.getElementById("hide-dead-ends-toggle"),
  expandAllBtn: document.getElementById("expand-all-btn"),
  expandAllHint: document.getElementById("expand-all-hint"),
  resetBtn: document.getElementById("reset-btn"),

  canvasWrap: document.getElementById("canvas-wrap"),
  svg: document.getElementById("tree-canvas"),
  message: document.getElementById("canvas-message"),
  messageTitle: document.getElementById("canvas-message-title"),
  messageBody: document.getElementById("canvas-message-body"),
  zoomHint: document.getElementById("zoom-hint"),
};

const DEFAULT_EXPAND_ALL_HINT = els.expandAllHint.textContent;

const state = {
  index: null,
  revealed: new Set(), // felfedezett szavak
  nodeById: new Map(), // szó -> csomópont-objektum (a szimuláció mutálja)
  nodes: [], // TELJES felfedezett halmaz
  edges: [], // TELJES felfedezett halmaz
  visibleNodes: [], // a "zsákutcák elrejtése" szűrő UTÁN - ez kerül renderelésre/szimulálásra
  visibleEdges: [],
  rootWord: null,
  highlightNodes: null, // Set<szó> | null - kiemelt (legrövidebb út) csúcsok
  highlightEdgeIds: null,
  maxChildren: DEFAULT_MAX_CHILDREN,
  sizeByDegree: false,
  hideDeadEnds: false,
};

let simulation, gLinks, gNodes, zoomG, zoomBehavior, linkSel, nodeSel;
let currentK = 1;
let resizeTimer = null;

// ============================================================
// Indítás
// ============================================================

function init() {
  buildSeedChips();
  createSimulation();
  setupSvgSkeleton();
  wireSearchInput();
  wirePathPanel();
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
    resetGraph();
    showMessage(
      "error",
      `\u201E${rawWord.trim()}\u201D nem szerepel a szótárban`,
      "A szótárban főleg alapszavak (szótövek) vannak, ragozott alakok nem mindig. Próbálj egy másik szót, vagy nézd meg a javaslatokat gépelés közben."
    );
    return;
  }
  els.seedRow.classList.add("hidden");
  hideMessage();
  startGraph(canonical);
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
// Legrövidebb út panel
// ============================================================

function wirePathPanel() {
  els.pathBtn.addEventListener("click", () => {
    els.settingsPanel.setAttribute("hidden", "");
    els.pathPanel.toggleAttribute("hidden");
  });

  els.pathBtnSubmit.addEventListener("click", onPathSubmit);
  for (const input of [els.pathInputA, els.pathInputB]) {
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        onPathSubmit();
      }
    });
  }

  document.addEventListener("click", (ev) => {
    const open = !els.pathPanel.hasAttribute("hidden");
    if (open && !els.pathPanel.contains(ev.target) && ev.target !== els.pathBtn) {
      els.pathPanel.setAttribute("hidden", "");
    }
  });
}

function setPathStatus(text) {
  els.pathStatus.textContent = text;
}

async function onPathSubmit() {
  if (!state.index) return;
  const rawA = els.pathInputA.value.trim();
  const rawB = els.pathInputB.value.trim();
  if (!rawA || !rawB) {
    setPathStatus("Adj meg mindkét szót.");
    return;
  }
  const a = state.index.resolve(rawA);
  const b = state.index.resolve(rawB);
  if (!a || !b) {
    const missing = !a && !b ? `\u201E${rawA}\u201D és \u201E${rawB}\u201D` : !a ? `\u201E${rawA}\u201D` : `\u201E${rawB}\u201D`;
    setPathStatus(`${missing} nem szerepel a szótárban.`);
    return;
  }

  setPathStatus("Keresés\u2026");
  await new Promise(requestAnimationFrame);

  const path = shortestPath(state.index.neighbors, a, b);
  if (!path) {
    setPathStatus(`Nincs összekötő út \u201E${a}\u201D és \u201E${b}\u201D között.`);
    return;
  }

  resetGraph();
  els.seedRow.classList.add("hidden");
  hideMessage();

  state.rootWord = a;
  state.revealed = new Set(path);
  state.highlightNodes = new Set(path);
  state.highlightEdgeIds = new Set(path.slice(0, -1).map((w, i) => edgeId(w, path[i + 1])));

  path.forEach((word, i) => {
    const prevWord = i > 0 ? path[i - 1] : null;
    const node = seedNode(word, prevWord);
    if (i === 0) {
      node.isRoot = true;
      node.isPinned = true;
      node.fx = path.length > 1 ? -140 : 0;
      node.fy = 0;
      node.x = node.fx;
      node.y = 0;
    }
    if (i === path.length - 1 && path.length > 1) {
      node.isPinned = true;
      node.fx = 140;
      node.fy = 0;
      node.x = 140;
      node.y = 0;
    }
  });

  syncGraph(false);
  fitToBounds(true);

  els.expandAllBtn.disabled = false;
  els.expandAllHint.textContent = DEFAULT_EXPAND_ALL_HINT;

  setPathStatus(
    path.length === 1
      ? `\u201E${a}\u201D - ugyanaz a szó mindkét mezőben.`
      : `${path.length - 1} lépés: ${path.join(" \u2192 ")}`
  );
  els.pathPanel.setAttribute("hidden", "");
}

// ============================================================
// Beállítások
// ============================================================

function wireSettings() {
  els.settingsBtn.addEventListener("click", () => {
    els.pathPanel.setAttribute("hidden", "");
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

  els.sizeByDegreeToggle.addEventListener("change", () => {
    state.sizeByDegree = els.sizeByDegreeToggle.checked;
    if (!state.index || state.nodeById.size === 0) return;
    syncGraph(false);
  });

  els.hideDeadEndsToggle.addEventListener("change", () => {
    state.hideDeadEnds = els.hideDeadEndsToggle.checked;
    if (!state.index || state.nodeById.size === 0) return;
    syncGraph(false);
  });

  els.expandAllBtn.disabled = true;
  els.expandAllBtn.addEventListener("click", onExpandAll);

  els.resetBtn.addEventListener("click", () => {
    resetGraph();
    els.seedRow.classList.remove("hidden");
    els.searchInput.value = "";
    els.searchInput.focus();
    els.pathInputA.value = "";
    els.pathInputB.value = "";
    els.expandAllHint.textContent = DEFAULT_EXPAND_ALL_HINT;
    setPathStatus("");
    showMessage("empty", "Kezdj egy szóval", "Írj be egy magyar szót fent, vagy indulj ki egy példából.");
    els.settingsPanel.setAttribute("hidden", "");
  });
}

async function onExpandAll() {
  if (!state.rootWord) return;
  els.expandAllBtn.disabled = true;
  const originalLabel = els.expandAllBtn.textContent;
  els.expandAllBtn.textContent = "Építés\u2026";
  await new Promise(requestAnimationFrame);

  const added = revealAll(state.index.neighbors, state.rootWord, state.revealed, EXPAND_ALL_CAP);
  for (const { word, from } of added) {
    if (!state.nodeById.has(word)) seedNode(word, from);
  }
  syncGraph(true);
  fitToBounds(true);

  const capped = state.revealed.size >= EXPAND_ALL_CAP;
  els.expandAllHint.textContent = capped
    ? `${state.revealed.size} szó felfedve - a teljes háló ennél is nagyobb lehet, a teljesítmény miatt itt megálltunk.`
    : `A(z) \u201E${state.rootWord}\u201D szóból elérhető teljes háló felfedve: ${state.revealed.size} szó.`;

  els.expandAllBtn.disabled = false;
  els.expandAllBtn.textContent = originalLabel;
  els.settingsPanel.setAttribute("hidden", "");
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

// ============================================================
// A gráf állapota
// ============================================================

function resetGraph() {
  state.revealed = new Set();
  state.nodeById = new Map();
  state.nodes = [];
  state.edges = [];
  state.visibleNodes = [];
  state.visibleEdges = [];
  state.rootWord = null;
  state.highlightNodes = null;
  state.highlightEdgeIds = null;

  if (simulation) {
    simulation.stop();
    simulation.nodes([]);
    simulation.force("link").links([]);
  }
  if (gNodes) gNodes.selectAll("*").remove();
  if (gLinks) gLinks.selectAll("*").remove();
  nodeSel = null;
  linkSel = null;
  els.expandAllBtn.disabled = true;
}

function seedNode(word, fromWord) {
  const from = fromWord ? state.nodeById.get(fromWord) : null;
  const angle = Math.random() * Math.PI * 2;
  const jitter = 26;
  const node = {
    id: word,
    isRoot: false,
    isPinned: false,
    x: from ? from.x + Math.cos(angle) * jitter : (Math.random() - 0.5) * 10,
    y: from ? from.y + Math.sin(angle) * jitter : (Math.random() - 0.5) * 10,
  };
  state.nodeById.set(word, node);
  return node;
}

// gyökvonás-skála: a kör TERÜLETE arányos a fokszámmal (nem a sugara),
// ez a helyes érzékelési megfeleltetés kör alakú jelöléseknél
const degreeRadiusScale = d3.scaleSqrt().domain([1, DEGREE_DOMAIN_MAX]).range(RADIUS_RANGE).clamp(true);

function radiusFor(word, isRoot) {
  if (!state.sizeByDegree) return isRoot ? FIXED_RADIUS.root : FIXED_RADIUS.normal;
  return degreeRadiusScale(Math.max(state.index.neighborCount(word), 1));
}

/**
 * A "zsákutcák elrejtése" kapcsoló hatását alkalmazza: ha be van kapcsolva,
 * kiszűri azokat a szavakat (és a hozzájuk tartozó éleket), amiknek a
 * JELENLEG LÁTHATÓ hálóban legfeljebb 1 kapcsolatuk van - a gyökér és egy
 * esetleges kiemelt legrövidebb út csúcsai kivételével, azok sosem tűnnek el.
 */
function applyDeadEndFilter(nodes, edges) {
  if (!state.hideDeadEnds) return { nodes, edges };
  const protectedIds = new Set(state.rootWord ? [state.rootWord] : []);
  if (state.highlightNodes) for (const w of state.highlightNodes) protectedIds.add(w);

  const removed = computeDeadEnds(
    nodes.map((n) => n.id),
    edges,
    protectedIds
  );
  if (removed.size === 0) return { nodes, edges };

  return {
    nodes: nodes.filter((n) => !removed.has(n.id)),
    edges: edges.filter((e) => !removed.has(e.source) && !removed.has(e.target)),
  };
}

/** Újraszámolja a teljes és a látható (szűrt) csúcs-/élhalmazt, és kirajzolja. */
function syncGraph(bulk) {
  state.nodes = Array.from(state.nodeById.values());
  state.edges = computeEdges(state.index.neighbors, state.revealed);
  const filtered = applyDeadEndFilter(state.nodes, state.edges);
  state.visibleNodes = filtered.nodes;
  state.visibleEdges = filtered.edges;
  updateSimulation(bulk);
  renderStructure();
}

function startGraph(canonical) {
  resetGraph();
  state.rootWord = canonical;
  state.revealed.add(canonical);
  const root = seedNode(canonical, null);
  root.isRoot = true;
  root.isPinned = true;
  root.fx = 0;
  root.fy = 0;
  root.x = 0;
  root.y = 0;

  const added = revealNeighbors(state.index.neighbors, canonical, state.revealed, state.maxChildren);
  for (const { word, from } of added) {
    if (!state.nodeById.has(word)) seedNode(word, from);
  }
  syncGraph(false);
  fitToBounds(true);

  els.expandAllBtn.disabled = false;
  els.expandAllHint.textContent = DEFAULT_EXPAND_ALL_HINT;
}

function remainingCount(word) {
  return state.index.neighbors(word).filter((n) => !state.revealed.has(n)).length;
}

function onNodeActivate(word) {
  const added = revealNeighbors(state.index.neighbors, word, state.revealed, state.maxChildren);
  if (added.length === 0) return;
  for (const { word: w, from } of added) {
    if (!state.nodeById.has(w)) seedNode(w, from);
  }
  syncGraph(false);
}

// ============================================================
// Erő-szimuláció (force-directed graph)
// ============================================================

function createSimulation() {
  simulation = d3
    .forceSimulation([])
    .force("link", d3.forceLink([]).id((d) => d.id).distance(55).strength(0.55))
    .force("charge", d3.forceManyBody().strength(-150).distanceMax(650))
    .force("collide", d3.forceCollide((d) => radiusFor(d.id, d.isRoot) + 2))
    .force("x", d3.forceX(0).strength(0.02))
    .force("y", d3.forceY(0).strength(0.02))
    .on("tick", ticked)
    .stop();
}

function updateSimulation(bulk) {
  simulation.nodes(state.visibleNodes);
  simulation.force("link").links(state.visibleEdges);
  if (bulk) {
    simulation.stop();
    simulation.alpha(1);
    let i = 0;
    while (simulation.alpha() > simulation.alphaMin() && i < 500) {
      simulation.tick();
      i++;
    }
  } else {
    simulation.alpha(Math.max(simulation.alpha(), 0.6)).restart();
  }
}

function ticked() {
  if (linkSel) {
    linkSel
      .attr("x1", (d) => d.source.x)
      .attr("y1", (d) => d.source.y)
      .attr("x2", (d) => d.target.x)
      .attr("y2", (d) => d.target.y);
  }
  if (nodeSel) {
    nodeSel.attr("transform", (d) => `translate(${d.x},${d.y})`);
  }
}

function dragBehavior() {
  return d3
    .drag()
    .on("start", (event, d) => {
      if (!event.active) simulation.alphaTarget(0.2).restart();
      d.fx = d.x;
      d.fy = d.y;
    })
    .on("drag", (event, d) => {
      d.fx = event.x;
      d.fy = event.y;
    })
    .on("end", (event, d) => {
      if (!event.active) simulation.alphaTarget(0);
      if (!d.isPinned) {
        d.fx = null;
        d.fy = null;
      }
    });
}

// ============================================================
// Renderelés (D3 join)
// ============================================================

function isHighlightEdge(edge) {
  return !!(state.highlightEdgeIds && state.highlightEdgeIds.has(edge.id));
}

function nodeClass(d) {
  const classes = ["node"];
  if (d.isRoot) classes.push("root");
  if (state.highlightNodes && state.highlightNodes.has(d.id)) classes.push("highlight");
  classes.push(remainingCount(d.id) > 0 ? "expandable" : "exhausted");
  return classes.join(" ");
}

function badgeText(word) {
  const remaining = remainingCount(word);
  return remaining > 0 ? `+${remaining}` : "";
}

function ariaLabelFor(d) {
  const remaining = remainingCount(d.id);
  return remaining > 0
    ? `${d.id}, kattints ${remaining} további szó megjelenítéséhez`
    : `${d.id}, nincs több felfedezetlen kapcsolata`;
}

function renderStructure() {
  linkSel = gLinks
    .selectAll("line.link")
    .data(state.visibleEdges, (d) => d.id)
    .join(
      (enter) =>
        enter
          .append("line")
          .attr("class", (d) => `link${isHighlightEdge(d) ? " highlight" : ""}`)
          .attr("vector-effect", "non-scaling-stroke")
          .attr("x1", (d) => d.source.x)
          .attr("y1", (d) => d.source.y)
          .attr("x2", (d) => d.target.x)
          .attr("y2", (d) => d.target.y)
          .style("opacity", 0)
          .call((enter) => enter.transition().duration(DURATION_FAST).style("opacity", 1)),
      (update) => update.attr("class", (d) => `link${isHighlightEdge(d) ? " highlight" : ""}`),
      (exit) => exit.transition().duration(DURATION_FAST).style("opacity", 0).remove()
    );

  nodeSel = gNodes
    .selectAll("g.node")
    .data(state.visibleNodes, (d) => d.id)
    .join(
      (enter) => {
        const g = enter
          .append("g")
          .attr("transform", (d) => `translate(${d.x},${d.y})`)
          .style("opacity", 0)
          .attr("tabindex", 0)
          .attr("role", "button")
          .on("click", (event, d) => {
            event.stopPropagation();
            onNodeActivate(d.id);
          })
          .on("keydown", (event, d) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onNodeActivate(d.id);
            }
          })
          .call(dragBehavior());

        const inner = g.append("g").attr("class", "node-inner");
        inner.append("circle");
        inner.append("text").attr("class", "label").attr("dy", "0.31em");
        inner.append("text").attr("class", "more-badge").attr("dy", "0.31em");

        g.transition().duration(DURATION_FAST).style("opacity", 1);
        return g;
      },
      (update) => update,
      (exit) => exit.transition().duration(DURATION_FAST).style("opacity", 0).remove()
    );

  nodeSel.attr("class", nodeClass).attr("aria-label", ariaLabelFor);
  nodeSel.select("circle").attr("r", (d) => radiusFor(d.id, d.isRoot));
  nodeSel.select("text.label").attr("y", (d) => -(radiusFor(d.id, d.isRoot) + 8)).text((d) => d.id);
  nodeSel
    .select("text.more-badge")
    .attr("y", (d) => radiusFor(d.id, d.isRoot) + 8)
    .text((d) => badgeText(d.id))
    .style("display", (d) => (badgeText(d.id) ? null : "none"));

  applyZoomLOD(currentK);
}

// ============================================================
// Zoom / pan + szemantikus zoom (LOD)
// ============================================================

function setupSvgSkeleton() {
  const svg = d3.select(els.svg);
  zoomG = svg.append("g").attr("class", "viewport");
  gLinks = zoomG.append("g").attr("class", "links");
  gNodes = zoomG.append("g").attr("class", "nodes");

  zoomBehavior = d3
    .zoom()
    .scaleExtent([0.15, 4])
    .on("zoom", (event) => {
      currentK = event.transform.k;
      zoomG.attr("transform", event.transform);
      applyZoomLOD(currentK);
    });

  svg.call(zoomBehavior);

  const rect = els.canvasWrap.getBoundingClientRect();
  svg.call(zoomBehavior.transform, d3.zoomIdentity.translate(rect.width / 2, rect.height / 2));

  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.visibleNodes.length) fitToBounds(false);
    }, 150);
  });
}

function labelOpacityFor(k) {
  if (k <= LOD_LOW) return 0;
  if (k >= LOD_HIGH) return 1;
  return (k - LOD_LOW) / (LOD_HIGH - LOD_LOW);
}

function applyZoomLOD(k) {
  const inv = 1 / k;
  if (nodeSel) {
    nodeSel.select(".node-inner").attr("transform", `scale(${inv})`);
    const opacity = labelOpacityFor(k);
    nodeSel.selectAll("text").style("opacity", opacity);
    els.zoomHint.hidden = !(state.visibleNodes.length > 0 && opacity < 0.15);
  } else {
    els.zoomHint.hidden = true;
  }
}

function fitToBounds(animated) {
  if (state.visibleNodes.length === 0) return;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of state.visibleNodes) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.y > maxY) maxY = n.y;
  }
  const w = Math.max(maxX - minX, 40);
  const h = Math.max(maxY - minY, 40);
  const rect = els.canvasWrap.getBoundingClientRect();
  const pad = 70;
  const scale = Math.min((rect.width - pad * 2) / w, (rect.height - pad * 2) / h, 2.2);
  const clampedScale = Math.max(scale, 0.12);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const t = d3.zoomIdentity
    .translate(rect.width / 2 - clampedScale * cx, rect.height / 2 - clampedScale * cy)
    .scale(clampedScale);
  const svg = d3.select(els.svg);
  if (animated) svg.transition().duration(DURATION).call(zoomBehavior.transform, t);
  else svg.call(zoomBehavior.transform, t);
}

init();

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const YT_ID_REGEX = /^https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})(?:[&?#].*)?$/;

async function checkOembed(url) {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
    return res.status;
  } catch (err) {
    return `ERR:${err.message}`;
  }
}

async function auditUrlList(items) {
  const uniqueUrls = [...new Set(items.filter(i => i.url && YT_ID_REGEX.test(i.url)).map(i => i.url))];
  const statusMap = new Map();

  for (let i = 0; i < uniqueUrls.length; i += 8) {
    const batch = uniqueUrls.slice(i, i + 8);
    const results = await Promise.all(batch.map(async u => [u, await checkOembed(u)]));
    for (const [u, st] of results) statusMap.set(u, st);
  }

  return items.map(item => {
    if (!item.url) return { ...item, state: "missing", httpStatus: null };
    if (!YT_ID_REGEX.test(item.url)) return { ...item, state: "malformed", httpStatus: null };
    const httpStatus = statusMap.get(item.url);
    return {
      ...item,
      state: httpStatus === 200 ? "valid" : "broken",
      httpStatus,
    };
  });
}

function readOrthoTests() {
  const kbFile = fs.existsSync(path.join(ROOT, "src/data/orthoKnowledgeBase.js"))
    ? "src/data/orthoKnowledgeBase.js"
    : "src/ProductionApp.jsx";
  const text = fs.readFileSync(path.join(ROOT, kbFile), "utf8");
  const start = text.indexOf("const KB = {");
  const end = text.indexOf("function generateCIF", start);
  const block = start >= 0 && end > start ? text.slice(start, end) : text;

  const items = [];
  for (const m of block.matchAll(/\{name:"([^"]+)"([^}]*)\}/g)) {
    const videoMatch = m[2].match(/video:"([^"]+)"/);
    items.push({ source: "Ortopedia (KB)", label: m[1], url: videoMatch?.[1] || null });
  }
  return items;
}

function readExercises() {
  const text = fs.readFileSync(path.join(ROOT, "src/data/exercises.js"), "utf8");
  const items = [];
  for (const m of text.matchAll(/\{\s*id:"([^"]+)",\s*nome:"([^"]+)"([\s\S]*?)\}/g)) {
    const videoMatch = m[3].match(/videoUrl:"([^"]*)"/);
    items.push({ source: "exercises.js", label: `${m[1]} (${m[2]})`, url: videoMatch?.[1] || null });
  }
  return items;
}

function readScreenTests(relPath, sourceName) {
  const text = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  const items = [];
  for (const m of text.matchAll(/(?:nome|name):\s*"([^"]+)"([^}]*)\}/g)) {
    const v = m[2].match(/video(?:Url)?:\s*"([^"]*)"/);
    items.push({ source: sourceName, label: m[1], url: v?.[1] || null });
  }
  return items;
}

async function main() {
  const allItems = [
    ...readOrthoTests(),
    ...readExercises(),
    ...readScreenTests("src/screens/Neuro.jsx", "Neurofuncional"),
    ...readScreenTests("src/screens/CardioRespiratory.jsx", "Cardiorrespiratória"),
  ];

  const audited = await auditUrlList(allItems);
  const bySource = {};
  for (const row of audited) {
    if (!bySource[row.source]) {
      bySource[row.source] = { total: 0, valid: 0, broken: 0, malformed: 0, missing: 0, brokenItems: [], missingItems: [] };
    }
    const s = bySource[row.source];
    s.total++;
    s[row.state]++;
    if (row.state === "broken" || row.state === "malformed") {
      s.brokenItems.push({ label: row.label, url: row.url, httpStatus: row.httpStatus });
    }
    if (row.state === "missing") {
      s.missingItems.push(row.label);
    }
  }

  console.log("=== AUDITORIA DE VÍDEOS SASYRA ===");
  console.log(JSON.stringify(bySource, null, 2));
}

main();

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildEmbeddedFontCss } from "./lib/font.mjs";
import { renderIcon24 } from "./lib/icons.mjs";
import { textToPixelGrid } from "./lib/pixel-font.mjs";
import { buildSevenShades, extractPortraitGrid } from "./lib/portrait.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(__dirname, "config.json");
const DATA_PATH = path.join(__dirname, "data", "github.json");
const CARDS_DIR = path.join(__dirname, "cards");
const README_PATH = path.join(ROOT, "README.md");

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function shortHash(text) {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 7);
}

function seededRand(seed) {
  let x = seed % 2147483647;
  if (x <= 0) x += 2147483646;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

function wrapText(text, maxChars = 46, maxLines = 2) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length <= maxChars) {
      current = (current + " " + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, maxChars - 3).trimEnd() + "...";
  }
  return lines;
}

function buildSampleData(username) {
  const rand = seededRand(42);
  const weeks = [];
  const today = new Date("2026-12-21T00:00:00Z");
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 52 * 7 - start.getUTCDay());

  let totalContributions = 0;
  for (let w = 0; w < 53; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      const cur = new Date(start);
      cur.setUTCDate(start.getUTCDate() + w * 7 + d);
      const date = cur.toISOString().slice(0, 10);
      if (cur > today) {
        contributionDays.push({ date, contributionCount: 0, contributionLevel: "NONE" });
        continue;
      }
      // Create a realistic 21-day streak around weeks 34-37 and active recent days
      const inStreak = (w === 34 && d >= 2) || w === 35 || w === 36 || (w === 37 && d <= 4);
      const r = rand();
      let count = 0;
      if (inStreak) {
        count = Math.floor(r * 8) + 2;
      } else if (w >= 50) {
        count = Math.floor(r * 6) + 1;
      } else if (r > 0.35) {
        count = Math.floor(Math.pow(r, 2) * 10) + 1;
      }
      totalContributions += count;
      const contributionLevel =
        count === 0
          ? "NONE"
          : count <= 2
            ? "FIRST_QUARTILE"
            : count <= 5
              ? "SECOND_QUARTILE"
              : count <= 8
                ? "THIRD_QUARTILE"
                : "FOURTH_QUARTILE";
      contributionDays.push({ date, contributionCount: count, contributionLevel });
    }
    weeks.push({ contributionDays });
  }

  return {
    isSample: true,
    username,
    followers: 128,
    commits: 842,
    prs: 64,
    issues: 29,
    stars: 318,
    repos: 24,
    totalContributions,
    weeks,
    languages: [
      { name: "TypeScript", size: 420000 },
      { name: "Rust", size: 230000 },
      { name: "JavaScript", size: 170000 },
      { name: "CSS", size: 100000 },
      { name: "Python", size: 80000 },
    ],
  };
}

function computeStreaks(weeks) {
  const days = [];
  for (const w of weeks || []) {
    for (const d of w.contributionDays || []) {
      days.push(d);
    }
  }
  let longest = 0;
  let longestStart = "";
  let longestEnd = "";
  let curLen = 0;
  let curStart = "";

  for (const d of days) {
    if ((d.contributionCount ?? 0) > 0) {
      if (curLen === 0) curStart = d.date;
      curLen++;
      if (curLen > longest) {
        longest = curLen;
        longestStart = curStart;
        longestEnd = d.date;
      }
    } else {
      curLen = 0;
    }
  }

  // Current streak from the end (allow today=0 if yesterday>0)
  let current = 0;
  let currentStart = "";
  let currentEnd = "";
  let idx = days.length - 1;
  while (idx >= 0 && (days[idx].contributionCount ?? 0) === 0 && idx >= days.length - 2) {
    idx--;
  }
  if (idx >= 0 && (days[idx].contributionCount ?? 0) > 0) {
    currentEnd = days[idx].date;
    while (idx >= 0 && (days[idx].contributionCount ?? 0) > 0) {
      current++;
      currentStart = days[idx].date;
      idx--;
    }
  }

  return {
    longest,
    longestStart,
    longestEnd,
    current,
    currentStart,
    currentEnd,
    days,
  };
}

function baseCss(fontCss, cycleSec = 12) {
  return `
    ${fontCss}
    text { font-family: 'JetBrains Mono', monospace; }
    .sq {
      opacity: 1;
      transform: scale(1);
      transform-box: fill-box;
      transform-origin: center;
      animation: popCycle ${cycleSec}s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    @keyframes popCycle {
      0%, 54% { opacity: 1; transform: scale(1); }
      60%, 67% { opacity: 0; transform: scale(0.35); }
      72% { opacity: 1; transform: scale(1.08); }
      76%, 100% { opacity: 1; transform: scale(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  `;
}

function wrapSvg(width, height, palette, css, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <style>${css}</style>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${palette.card}" stroke="${palette.border}" stroke-width="2"/>
  ${body}
</svg>\n`;
}

function sampleBadge(x, y, palette) {
  return `<g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="94" height="22" rx="4" fill="${palette.shades[0]}" stroke="${palette.border}" stroke-width="1"/>
    <text x="47" y="15" text-anchor="middle" font-size="10" font-weight="500" fill="${palette.secondary}">Sample data</text>
  </g>`;
}

// 1. HEADER CARD (1280x420)
async function renderHeader(config, palette, mode, portraitGrid) {
  const W = 1280;
  const H = 420;
  const sevenShades = buildSevenShades(palette.shades);
  // Flip shades between light and dark mode so face always reads naturally
  const orderedShades = mode === "light" ? [...sevenShades].reverse() : sevenShades;

  const pSize = 40;
  const cell = 7;
  const gap = 1.5;
  const px0 = 42;
  const py0 = 41;

  const portraitRects = [];
  for (let r = 0; r < pSize; r++) {
    for (let c = 0; c < pSize; c++) {
      const level = portraitGrid[r][c];
      const x = (px0 + c * (cell + gap)).toFixed(1);
      const y = (py0 + r * (cell + gap)).toFixed(1);
      if (level === 0) {
        portraitRects.push(
          `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.5" fill="${palette.shades[0]}" opacity="0.32"/>`
        );
      } else {
        const fill = orderedShades[level - 1];
        const delay = ((r + c) * 0.022).toFixed(3);
        portraitRects.push(
          `<rect class="sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.5" fill="${fill}"/>`
        );
      }
    }
  }

  // Right side: 5x7 pixel font on a background contribution grid
  const pixelRows = textToPixelGrid(config.shortName);
  const nameCols = pixelRows[0].length;
  const gridCols = Math.max(nameCols + 4, 41);
  const gridRows = 9;
  const gCell = 15;
  const gGap = 3;
  const gx0 = 430;
  const gy0 = 78;
  const colOffset = Math.floor((gridCols - nameCols) / 2);
  const rowOffset = 1;

  const rand = seededRand(101);
  const gridRects = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const nr = r - rowOffset;
      const nc = c - colOffset;
      const isName =
        nr >= 0 && nr < 7 && nc >= 0 && nc < nameCols && pixelRows[nr][nc];
      const x = gx0 + c * (gCell + gGap);
      const y = gy0 + r * (gCell + gGap);
      if (isName) {
        const delay = (c * 0.045).toFixed(3);
        gridRects.push(
          `<rect class="name-sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${palette.shades[3]}"/>`
        );
      } else {
        const dimColor = rand() > 0.65 ? palette.shades[1] : palette.shades[0];
        const op = (0.35 + rand() * 0.35).toFixed(2);
        gridRects.push(
          `<rect x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${dimColor}" opacity="${op}"/>`
        );
      }
    }
  }

  const handleText = `@${config.username}`;
  const roleText = config.role;
  const locText = config.location;
  const textContent = `${handleText} ${roleText} ${locText}`;
  const fontCss = await buildEmbeddedFontCss(textContent);

  const css = `
    ${baseCss(fontCss, 12)}
    .name-sq {
      opacity: 1;
      transform: scale(1);
      transform-box: fill-box;
      transform-origin: center;
      animation: nameSweep 12s ease-in-out infinite;
    }
    @keyframes nameSweep {
      0%, 42% { opacity: 1; transform: scale(1); fill: ${palette.shades[3]}; }
      48% { fill: ${palette.shades[4]}; transform: scale(1.08); }
      54% { fill: ${palette.shades[3]}; transform: scale(1); }
      60%, 67% { opacity: 0.15; transform: scale(0.45); }
      74% { opacity: 1; transform: scale(1.1); fill: ${palette.shades[4]}; }
      80%, 100% { opacity: 1; transform: scale(1); fill: ${palette.shades[3]}; }
    }
  `;

  const roleLines = wrapText(config.role, 54, 2);
  const roleSvg = roleLines
    .map(
      (line, idx) =>
        `<text x="${gx0}" y="${282 + idx * 24}" font-size="17" font-weight="700" fill="${palette.text}">${esc(line)}</text>`
    )
    .join("");
  const locY = roleLines.length > 1 ? 332 : 312;

  const body = `
    <g>${portraitRects.join("")}</g>
    <g>${gridRects.join("")}</g>
    ${roleSvg}
    <g transform="translate(${gx0}, ${locY})">
      <rect x="0" y="3" width="12" height="12" rx="2" fill="${palette.shades[3]}"/>
      <text x="22" y="14" font-size="14" font-weight="500" fill="${palette.secondary}">${esc(handleText)}  ·  ${esc(locText)}</text>
    </g>
  `;

  return wrapSvg(W, H, palette, css, body);
}

// 2. ABOUT CARD (1280x270) — git log --graph
async function renderAbout(config, palette) {
  const W = 1280;
  const H = 270;
  const commits = (config.about || []).slice(0, 4);
  const items = commits.map((c, i) => ({
    hash: shortHash(`${c.message}:${c.date}:${i}`),
    message: c.message,
    date: c.date,
    isHead: i === 0,
  }));

  const allText =
    "git log --graph --oneline (HEAD -> main) " +
    items.map((it) => `${it.hash} ${it.message} ${it.date}`).join(" ");
  const fontCss = await buildEmbeddedFontCss(allText);

  const css = `
    ${baseCss(fontCss, 12)}
    .branch-line {
      stroke-dasharray: 200;
      stroke-dashoffset: 0;
      animation: drawBranch 12s ease-in-out infinite;
    }
    @keyframes drawBranch {
      0%, 54% { stroke-dashoffset: 0; }
      60%, 67% { stroke-dashoffset: 200; }
      78%, 100% { stroke-dashoffset: 0; }
    }
  `;

  const rows = items
    .map((it, i) => {
      const y = 92 + i * 44;
      const delay = (i * 0.25).toFixed(2);
      const nodeColor = it.isHead ? palette.shades[3] : palette.shades[2];
      const headBadge = it.isHead
        ? `<tspan fill="${palette.shades[3]}" font-weight="700"> (HEAD -&gt; main)</tspan>`
        : "";
      return `
        <g class="sq" style="animation-delay:${delay}s">
          <rect x="40" y="${y - 11}" width="12" height="12" rx="3" fill="${nodeColor}"/>
          <text x="72" y="${y}" font-size="14" font-weight="700" fill="${palette.shades[3]}">${esc(it.hash)}</text>
          <text x="148" y="${y}" font-size="14" font-weight="400" fill="${palette.text}">${esc(it.message)}${headBadge}</text>
          <text x="1236" y="${y}" text-anchor="end" font-size="13" font-weight="400" fill="${palette.secondary}">${esc(it.date)}</text>
        </g>
      `;
    })
    .join("");

  const body = `
    <text x="40" y="42" font-size="13" font-weight="700" fill="${palette.secondary}">$ git log --graph --oneline</text>
    <line class="branch-line" x1="46" y1="88" x2="46" y2="${92 + (items.length - 1) * 44 - 4}" stroke="${palette.shades[2]}" stroke-width="2.5" stroke-linecap="round"/>
    ${rows}
  `;

  return wrapSvg(W, H, palette, css, body);
}

// 3. STACK CARD (1280x310) — 8 square tiles per row, flipping in
async function renderStack(config, palette) {
  const W = 1280;
  const H = 310;
  const stack = (config.stack || []).slice(0, 16);
  const allText = "TECH STACK " + stack.map((s) => s.name).join(" ");
  const fontCss = await buildEmbeddedFontCss(allText);

  const css = `
    ${baseCss(fontCss, 12)}
    .tile {
      opacity: 1;
      transform: perspective(400px) rotateY(0deg) scale(1);
      transform-box: fill-box;
      transform-origin: center;
      animation: flipCycle 12s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    @keyframes flipCycle {
      0%, 54% { opacity: 1; transform: perspective(400px) rotateY(0deg) scale(1); }
      60%, 67% { opacity: 0; transform: perspective(400px) rotateY(90deg) scale(0.8); }
      74%, 100% { opacity: 1; transform: perspective(400px) rotateY(0deg) scale(1); }
    }
  `;

  const cols = 8;
  const tileW = 136;
  const tileH = 102;
  const gapX = 16;
  const gapY = 16;
  const startX = 40;
  const startY = 66;

  const tiles = stack
    .map((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = startX + c * (tileW + gapX);
      const y = startY + r * (tileH + gapY);
      const delay = ((r * 4 + c) * 0.08).toFixed(2);
      const iconSvg = renderIcon24(item.icon, palette.shades[3]);
      return `
        <g transform="translate(${x}, ${y})">
          <g class="tile" style="animation-delay:${delay}s">
            <rect x="0" y="0" width="${tileW}" height="${tileH}" rx="10" fill="${palette.shades[0]}" stroke="${palette.border}" stroke-width="1.5"/>
            <g transform="translate(${(tileW - 28) / 2}, 20) scale(1.16)">${iconSvg}</g>
            <text x="${tileW / 2}" y="82" text-anchor="middle" font-size="12" font-weight="600" fill="${palette.text}">${esc(item.name)}</text>
          </g>
        </g>
      `;
    })
    .join("");

  const body = `
    <text x="40" y="42" font-size="13" font-weight="700" fill="${palette.secondary}">// STACK</text>
    ${tiles}
  `;

  return wrapSvg(W, H, palette, css, body);
}

// 4. STATS CARD (630x320) — towers of stacked blocks (log scale)
async function renderStats(data, palette) {
  const W = 630;
  const H = 320;
  const metrics = [
    { label: "Commits", value: data.commits },
    { label: "PRs", value: data.prs },
    { label: "Issues", value: data.issues },
    { label: "Stars", value: data.stars },
    { label: "Repos", value: data.repos },
  ];

  const allText =
    "// STATS Sample data " +
    metrics.map((m) => `${m.label} ${m.value}`).join(" ");
  const fontCss = await buildEmbeddedFontCss(allText);

  const css = `
    ${baseCss(fontCss, 12)}
    .drop-sq {
      opacity: 1;
      transform: translateY(0px);
      animation: dropCycle 12s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    @keyframes dropCycle {
      0%, 54% { opacity: 1; transform: translateY(0px); }
      60%, 67% { opacity: 0; transform: translateY(-18px); }
      74%, 100% { opacity: 1; transform: translateY(0px); }
    }
  `;

  const maxLog = Math.log10(Math.max(...metrics.map((m) => m.value), 10) + 1);
  const maxBlocks = 10;
  const blockW = 44;
  const blockH = 14;
  const blockGap = 4;
  const baseY = 266;
  const colStep = 110;
  const startX = 72;

  const towers = metrics
    .map((m, ci) => {
      const cx = startX + ci * colStep;
      const ratio = Math.log10(Math.max(0, m.value) + 1) / maxLog;
      const count = m.value > 0 ? Math.max(1, Math.min(maxBlocks, Math.round(ratio * maxBlocks))) : 1;

      const blocks = [];
      for (let b = 0; b < maxBlocks; b++) {
        const y = baseY - (b + 1) * (blockH + blockGap);
        if (b < count) {
          const shadeIdx = Math.min(4, 1 + Math.floor((b / maxBlocks) * 4));
          const delay = (ci * 0.14 + b * 0.06).toFixed(2);
          blocks.push(
            `<rect class="drop-sq" style="animation-delay:${delay}s" x="${cx}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${palette.shades[shadeIdx]}"/>`
          );
        } else {
          blocks.push(
            `<rect x="${cx}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${palette.shades[0]}" opacity="0.35"/>`
          );
        }
      }

      const topY = baseY - count * (blockH + blockGap) - 8;
      return `
        ${blocks.join("")}
        <text class="drop-sq" style="animation-delay:${(ci * 0.14 + count * 0.06).toFixed(2)}s" x="${cx + blockW / 2}" y="${topY}" text-anchor="middle" font-size="14" font-weight="700" fill="${palette.text}">${m.value}</text>
        <text x="${cx + blockW / 2}" y="290" text-anchor="middle" font-size="12" font-weight="500" fill="${palette.secondary}">${esc(m.label)}</text>
      `;
    })
    .join("");

  const body = `
    <text x="34" y="40" font-size="13" font-weight="700" fill="${palette.secondary}">// STATS (LOG SCALE)</text>
    ${data.isSample ? sampleBadge(508, 22, palette) : ""}
    ${towers}
  `;

  return wrapSvg(W, H, palette, css, body);
}

// 5. LANGUAGES CARD (630x320) — 10x10 grid (1% per square) + legend
async function renderLanguages(data, palette) {
  const W = 630;
  const H = 320;
  const rawLangs = data.languages?.length ? data.languages : [{ name: "Code", size: 1 }];
  const totalSize = rawLangs.reduce((s, l) => s + l.size, 0) || 1;

  // Take top 5, group remainder into Other if needed, allocate exact 100 squares
  const top = rawLangs.slice(0, 4);
  const restSize = rawLangs.slice(4).reduce((s, l) => s + l.size, 0);
  const entries = restSize > 0 ? [...top, { name: "Other", size: restSize }] : top;

  let allocated = 0;
  const pctList = entries.map((l, idx) => {
    const pct =
      idx === entries.length - 1
        ? Math.max(0, 100 - allocated)
        : Math.max(1, Math.round((l.size / totalSize) * 100));
    allocated += pct;
    return {
      name: l.name,
      pct,
      color: palette.shades[4 - (idx % 4)],
    };
  });

  // Flatten into 100 squares
  const squares = [];
  for (const item of pctList) {
    for (let k = 0; k < item.pct && squares.length < 100; k++) {
      squares.push(item.color);
    }
  }
  while (squares.length < 100) {
    squares.push(palette.shades[0]);
  }

  const allText =
    "// LANGUAGES 1% = 1 square Sample data " +
    pctList.map((p) => `${p.name} ${p.pct}%`).join(" ");
  const fontCss = await buildEmbeddedFontCss(allText);
  const css = baseCss(fontCss, 12);

  const cell = 18;
  const gap = 3;
  const gx0 = 36;
  const gy0 = 72;

  const gridRects = squares
    .map((color, idx) => {
      const r = Math.floor(idx / 10);
      const c = idx % 10;
      const x = gx0 + c * (cell + gap);
      const y = gy0 + r * (cell + gap);
      const delay = (idx * 0.018).toFixed(3);
      return `<rect class="sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${color}"/>`;
    })
    .join("");

  const legend = pctList
    .map((item, idx) => {
      const y = 94 + idx * 38;
      return `
        <g transform="translate(290, ${y})">
          <rect x="0" y="-12" width="14" height="14" rx="3" fill="${item.color}"/>
          <text x="24" y="0" font-size="14" font-weight="600" fill="${palette.text}">${esc(item.name)}</text>
          <text x="304" y="0" text-anchor="end" font-size="14" font-weight="700" fill="${palette.secondary}">${item.pct}%</text>
        </g>
      `;
    })
    .join("");

  const body = `
    <text x="34" y="40" font-size="13" font-weight="700" fill="${palette.secondary}">// LANGUAGES (1 SQUARE = 1%)</text>
    ${data.isSample ? sampleBadge(508, 22, palette) : ""}
    ${gridRects}
    ${legend}
  `;

  return wrapSvg(W, H, palette, css, body);
}

// 6. STREAK CARD (1280x285) — full year graph + longest streak highlight
async function renderStreak(data, palette) {
  const W = 1280;
  const H = 285;
  const weeks = (data.weeks || []).slice(-53);
  const { longest, longestStart, longestEnd, current, currentStart, currentEnd } =
    computeStreaks(weeks);

  const longestSet = new Set();
  if (longestStart && longestEnd) {
    for (const w of weeks) {
      for (const d of w.contributionDays || []) {
        if (d.date >= longestStart && d.date <= longestEnd) {
          longestSet.add(d.date);
        }
      }
    }
  }

  const totalText = `${data.totalContributions} contributions`;
  const curText = `${current}d current (${currentStart || "—"} .. ${currentEnd || "—"})`;
  const longText = `${longest}d longest (${longestStart || "—"} .. ${longestEnd || "—"})`;
  const allText = `// STREAK Sample data Total Current Longest ${totalText} ${curText} ${longText}`;
  const fontCss = await buildEmbeddedFontCss(allText);

  const css = `
    ${baseCss(fontCss, 13)}
    .streak-sq {
      opacity: 1;
      transform: scale(1);
      transform-box: fill-box;
      transform-origin: center;
      animation: streakGlow 13s ease-in-out infinite;
    }
    @keyframes streakGlow {
      0%, 48% { opacity: 1; transform: scale(1); fill: ${palette.shades[4]}; }
      56%, 64% { opacity: 0.15; transform: scale(0.4); fill: ${palette.shades[1]}; }
      72% { opacity: 1; transform: scale(1.18); fill: ${palette.shades[4]}; }
      80%, 100% { opacity: 1; transform: scale(1); fill: ${palette.shades[4]}; }
    }
  `;

  const levelMap = {
    NONE: palette.shades[0],
    FIRST_QUARTILE: palette.shades[1],
    SECOND_QUARTILE: palette.shades[2],
    THIRD_QUARTILE: palette.shades[3],
    FOURTH_QUARTILE: palette.shades[4],
  };

  const cell = 17;
  const gap = 5;
  const gx0 = 58;
  const gy0 = 98;
  let streakIndex = 0;

  const graphRects = [];
  weeks.forEach((w, wi) => {
    (w.contributionDays || []).forEach((d, di) => {
      const x = gx0 + wi * (cell + gap);
      const y = gy0 + di * (cell + gap);
      const isLongest = longestSet.has(d.date);
      if (isLongest) {
        const delay = (1.1 + streakIndex * 0.045).toFixed(3);
        streakIndex++;
        graphRects.push(
          `<rect class="streak-sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${palette.shades[4]}"/>`
        );
      } else {
        const fill = levelMap[d.contributionLevel] || palette.shades[0];
        const delay = (wi * 0.018 + di * 0.01).toFixed(3);
        graphRects.push(
          `<rect class="sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${fill}"/>`
        );
      }
    });
  });

  const body = `
    <text x="58" y="42" font-size="13" font-weight="700" fill="${palette.secondary}">// CONTRIBUTIONS &amp; STREAK</text>
    ${data.isSample ? sampleBadge(1148, 22, palette) : ""}
    <g transform="translate(58, 72)">
      <text x="0" y="0" font-size="14" font-weight="700" fill="${palette.text}">Total: ${data.totalContributions}</text>
      <text x="220" y="0" font-size="14" font-weight="600" fill="${palette.secondary}">Current: <tspan fill="${palette.text}">${current}d</tspan> (${esc(currentStart || "—")} → ${esc(currentEnd || "—")})</text>
      <text x="660" y="0" font-size="14" font-weight="600" fill="${palette.secondary}">Longest: <tspan fill="${palette.shades[3]}">${longest}d</tspan> (${esc(longestStart || "—")} → ${esc(longestEnd || "—")})</text>
    </g>
    ${graphRects.join("")}
  `;

  return wrapSvg(W, H, palette, css, body);
}

// 7a. PROJECTS HEADING CARD (1280x78)
async function renderProjectsHeading(palette) {
  const W = 1280;
  const H = 78;
  const fontCss = await buildEmbeddedFontCss("// FEATURED PROJECTS");
  const css = baseCss(fontCss, 12);
  const squares = [0, 1, 2, 3, 4]
    .map((i) => {
      const x = 1136 + i * 22;
      return `<rect class="sq" style="animation-delay:${(i * 0.1).toFixed(2)}s" x="${x}" y="30" width="16" height="16" rx="3" fill="${palette.shades[i]}"/>`;
    })
    .join("");

  return wrapSvg(
    W,
    H,
    palette,
    css,
    `<text x="40" y="45" font-size="15" font-weight="700" fill="${palette.text}">// FEATURED PROJECTS</text>${squares}`
  );
}

// 7b. PROJECT CARD (630x220)
async function renderProjectCard(project, index, palette) {
  const W = 630;
  const H = 220;
  const lines = wrapText(project.description, 52, 2);
  const tags = (project.tags || []).slice(0, 3);
  const allText = `${project.name} ${lines.join(" ")} ${project.language} ${tags.join(" ")} ->`;
  const fontCss = await buildEmbeddedFontCss(allText);
  const css = baseCss(fontCss, 12);

  let tagX = 36;
  const tagNodes = tags
    .map((tag, ti) => {
      const tw = tag.length * 8 + 20;
      const delay = (index * 0.12 + ti * 0.08).toFixed(2);
      const node = `
        <g transform="translate(${tagX}, 164)">
          <g class="sq" style="animation-delay:${delay}s">
            <rect x="0" y="0" width="${tw}" height="26" rx="4" fill="${palette.shades[0]}" stroke="${palette.border}" stroke-width="1"/>
            <text x="${tw / 2}" y="17" text-anchor="middle" font-size="12" font-weight="500" fill="${palette.secondary}">${esc(tag)}</text>
          </g>
        </g>
      `;
      tagX += tw + 10;
      return node;
    })
    .join("");

  const body = `
    <rect class="sq" style="animation-delay:${(index * 0.08).toFixed(2)}s" x="36" y="34" width="14" height="14" rx="3" fill="${palette.shades[3]}"/>
    <text x="62" y="46" font-size="18" font-weight="700" fill="${palette.text}">${esc(project.name)}</text>
    <text x="594" y="46" text-anchor="end" font-size="13" font-weight="600" fill="${palette.secondary}">-&gt;</text>
    <text x="36" y="88" font-size="14" font-weight="400" fill="${palette.secondary}">${esc(lines[0] || "")}</text>
    ${lines[1] ? `<text x="36" y="110" font-size="14" font-weight="400" fill="${palette.secondary}">${esc(lines[1])}</text>` : ""}
    ${tagNodes}
    <g transform="translate(594, 181)">
      <rect x="-110" y="-11" width="10" height="10" rx="2" fill="${palette.shades[3]}"/>
      <text x="0" y="-1" text-anchor="end" font-size="12" font-weight="600" fill="${palette.text}">${esc(project.language)}</text>
    </g>
  `;

  return wrapSvg(W, H, palette, css, body);
}

// 8. LINK BUTTON CARD (295x104)
async function renderLinkCard(link, index, palette) {
  const W = 295;
  const H = 104;
  const fontCss = await buildEmbeddedFontCss(`${link.label} ${link.handle}`);
  const css = baseCss(fontCss, 12);
  const iconSvg = renderIcon24(link.icon, palette.shades[3]);
  const delay = (index * 0.12).toFixed(2);

  const body = `
    <g class="sq" style="animation-delay:${delay}s">
      <rect x="20" y="24" width="54" height="54" rx="10" fill="${palette.shades[0]}" stroke="${palette.border}" stroke-width="1.5"/>
      <g transform="translate(35, 39)">${iconSvg}</g>
      <text x="90" y="46" font-size="15" font-weight="700" fill="${palette.text}">${esc(link.label)}</text>
      <text x="90" y="68" font-size="12" font-weight="400" fill="${palette.secondary}">${esc(link.handle.slice(0, 22))}</text>
    </g>
  `;

  return wrapSvg(W, H, palette, css, body);
}

// 9. FOOTER CARD (1280x104) — git push origin main + progress squares
async function renderFooter(palette) {
  const W = 1280;
  const H = 104;
  const fontCss = await buildEmbeddedFontCss("$ git push origin main Everything up-to-date");
  const css = `
    ${baseCss(fontCss, 12)}
    .status-text {
      opacity: 1;
      animation: statusCycle 12s ease-in-out infinite;
    }
    @keyframes statusCycle {
      0%, 54% { opacity: 1; }
      60%, 78% { opacity: 0; }
      84%, 100% { opacity: 1; }
    }
  `;

  const barCount = 28;
  const barX0 = 310;
  const barSquares = Array.from({ length: barCount }, (_, i) => {
    const x = barX0 + i * 24;
    const shadeIdx = Math.min(4, 1 + Math.floor((i / barCount) * 4));
    const delay = (i * 0.045).toFixed(3);
    return `<rect class="sq" style="animation-delay:${delay}s" x="${x}" y="44" width="18" height="18" rx="3" fill="${palette.shades[shadeIdx]}"/>`;
  }).join("");

  const body = `
    <text x="40" y="58" font-size="15" font-weight="700" fill="${palette.text}">$ git push origin main</text>
    ${barSquares}
    <text class="status-text" x="1240" y="58" text-anchor="end" font-size="14" font-weight="600" fill="${palette.shades[3]}">Everything up-to-date</text>
  `;

  return wrapSvg(W, H, palette, css, body);
}

function buildReadme(config) {
  const pic = (name, alt, width) => `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg" />
  <img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${width}" />
</picture>`;

  const picInline = (name, alt, width) =>
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg" /><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${width}" /></picture>`;

  const projectPairs = [];
  const projects = (config.projects || []).slice(0, 4);
  for (let i = 0; i < projects.length; i += 2) {
    const row = projects
      .slice(i, i + 2)
      .map(
        (p, j) =>
          `<a href="${esc(p.url)}">${picInline(`project-${i + j + 1}`, `${p.name} — ${p.description}`, "49%")}</a>`
      )
      .join(" ");
    projectPairs.push(`<p align="center">\n  ${row}\n</p>`);
  }

  const linkButtons = (config.links || [])
    .slice(0, 4)
    .map(
      (l, i) =>
        `<a href="${esc(l.url)}">${picInline(`link-${i + 1}`, `${l.label}: ${l.handle}`, "23%")}</a>`
    )
    .join(" ");

  return `<p align="center">
  ${pic("header", `${config.shortName} — ${config.role}`, "100%")}
</p>

<p align="center">
  ${pic("about", "About me git log", "100%")}
</p>

<p align="center">
  ${pic("stack", "Tech stack", "100%")}
</p>

<p align="center">
  ${picInline("stats", "GitHub statistics", "49%")} ${picInline("languages", "Top languages", "49%")}
</p>

<p align="center">
  ${pic("streak", "Contribution graph and streak", "100%")}
</p>

<p align="center">
  ${pic("projects-heading", "Featured projects", "100%")}
</p>

${projectPairs.join("\n\n")}

<p align="center">
  ${linkButtons}
</p>

<p align="center">
  ${pic("footer", "git push origin main — Everything up-to-date", "100%")}
</p>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
  let data;
  try {
    data = JSON.parse(await fs.readFile(DATA_PATH, "utf8"));
    data.isSample = false;
  } catch {
    data = buildSampleData(config.username);
  }

  const photoPath = path.resolve(ROOT, config.photo || "profile/photo.jpg");
  const portraitGrid = await extractPortraitGrid(photoPath, 40);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const themes = ["light", "dark"];
  for (const mode of themes) {
    const palette = config.colors[mode];
    const writes = [
      ["header", await renderHeader(config, palette, mode, portraitGrid)],
      ["about", await renderAbout(config, palette)],
      ["stack", await renderStack(config, palette)],
      ["stats", await renderStats(data, palette)],
      ["languages", await renderLanguages(data, palette)],
      ["streak", await renderStreak(data, palette)],
      ["projects-heading", await renderProjectsHeading(palette)],
      ["footer", await renderFooter(palette)],
    ];

    for (let i = 0; i < Math.min(4, (config.projects || []).length); i++) {
      writes.push([`project-${i + 1}`, await renderProjectCard(config.projects[i], i, palette)]);
    }
    for (let i = 0; i < Math.min(4, (config.links || []).length); i++) {
      writes.push([`link-${i + 1}`, await renderLinkCard(config.links[i], i, palette)]);
    }

    await Promise.all(
      writes.map(([name, svg]) =>
        fs.writeFile(path.join(CARDS_DIR, `${name}-${mode}.svg`), svg, "utf8")
      )
    );
  }

  await fs.writeFile(README_PATH, buildReadme(config), "utf8");
  console.log(
    `Rendered ${themes.length * 16} SVG cards to profile/cards/ and updated README.md (${data.isSample ? "sample data" : "live GitHub data"}).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

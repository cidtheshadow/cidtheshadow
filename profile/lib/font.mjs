import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.resolve(
  __dirname,
  "../../node_modules/@fontsource/jetbrains-mono/files"
);

let regularBuf = null;
let boldBuf = null;

async function loadFonts() {
  if (!regularBuf) {
    regularBuf = await fs.readFile(
      path.join(FONT_DIR, "jetbrains-mono-latin-400-normal.woff2")
    );
  }
  if (!boldBuf) {
    boldBuf = await fs.readFile(
      path.join(FONT_DIR, "jetbrains-mono-latin-700-normal.woff2")
    );
  }
}

/**
 * Subset JetBrains Mono (400 & 700) to only the characters used in a card
 * and return a CSS @font-face block with base64-encoded woff2 data URIs.
 */
export async function buildEmbeddedFontCss(text, { needBold = true } = {}) {
  await loadFonts();
  const uniqueChars = [...new Set(text + " ")].join("");

  const regSubset = await subsetFont(regularBuf, uniqueChars, {
    targetFormat: "woff2",
  });
  const regB64 = Buffer.from(regSubset).toString("base64");

  let css = `
    @font-face {
      font-family: 'JetBrains Mono';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,${regB64}) format('woff2');
    }`;

  if (needBold) {
    const boldSubset = await subsetFont(boldBuf, uniqueChars, {
      targetFormat: "woff2",
    });
    const boldB64 = Buffer.from(boldSubset).toString("base64");
    css += `
    @font-face {
      font-family: 'JetBrains Mono';
      font-style: normal;
      font-weight: 700;
      src: url(data:font/woff2;base64,${boldB64}) format('woff2');
    }`;
  }

  return css;
}

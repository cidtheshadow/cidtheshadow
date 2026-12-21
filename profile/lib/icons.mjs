import * as simpleIcons from "simple-icons";

const iconsBySlug = new Map();
for (const value of Object.values(simpleIcons)) {
  if (value && typeof value === "object" && value.slug && value.path) {
    iconsBySlug.set(value.slug.toLowerCase(), value);
  }
}

const FALLBACK_LINE_ICONS = {
  mail: {
    type: "stroke",
    elements: `<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2 6l10 7 10-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  linkedin: {
    type: "stroke",
    elements: `<rect x="2" y="2" width="20" height="20" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 10v7M7 7v.01M11 17v-4a3 3 0 0 1 6 0v4M11 10v7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  aws: {
    type: "stroke",
    elements: `<path d="M6.5 18h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.6 8.6 3.8 3.8 0 0 0 6.5 18Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 20.5c3.5 1.5 6.5 1.5 10 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  },
  terminal: {
    type: "stroke",
    elements: `<rect x="2" y="3" width="20" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 9l4 3-4 3M12 15h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
};

/**
 * Returns an SVG <g> or <path> snippet inside a 24x24 viewBox for the given icon slug.
 * Falls back to a simple line icon when simple-icons does not include the slug.
 */
export function renderIcon24(slug, color) {
  const key = (slug || "").toLowerCase().trim();
  const si = iconsBySlug.get(key);
  if (si) {
    return `<path d="${si.path}" fill="${color}"/>`;
  }
  const fallback = FALLBACK_LINE_ICONS[key] ?? FALLBACK_LINE_ICONS.terminal;
  return `<g color="${color}">${fallback.elements}</g>`;
}

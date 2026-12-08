// The browser build lets a person pick Light or Dark whatever their system says (src/web/backend.ts sets
// <html data-theme>). Every rule written for a dark system has to follow that choice too, or a forced theme mixes
// the two (cream notes with pale words on them). This rewrites each `@media (prefers-color-scheme: dark)` block so
// that it holds only while the person has not picked Light, and adds a copy of it for when they have picked Dark.
// The copies add no specificity (`:where`), so the cascade is the one written; a `:root` rule takes the attribute
// itself, as the theme's colours must outrank the light ones written on `:root`.
const DARK = /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{/g;

/** The index just past the brace that closes the one opened at `open`. */
function close(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return i + 1;
  }
  throw new Error('themed-css: a dark block is never closed');
}

/** Each selector in a list, with the theme in front of it. */
function scope(selectors, root, where) {
  return selectors.split(',').map(s => s.trim()).filter(Boolean)
    .map(s => /^:root\b/.test(s) ? s.replace(/^:root/, ':root' + root) : `${where} ${s}`).join(', ');
}

/** The rules inside a block, each scoped; nested at-rules are scoped inside in the same way. */
function scoped(body, root, where) {
  let out = '', i = 0;
  while (i < body.length) {
    const open = body.indexOf('{', i);
    if (open < 0) { out += body.slice(i); break; }
    const head = body.slice(i, open), end = close(body, open), inner = body.slice(open + 1, end - 1);
    out += head.trim().startsWith('@') ? `${head.trim()} {${scoped(inner, root, where)}}` : `${scope(head, root, where)} {${inner}}`;
    i = end;
  }
  return out;
}

export function forcedThemes(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '', i = 0;
  for (const m of css.matchAll(DARK)) {
    if (m.index < i) continue;
    const open = m.index + m[0].length - 1, end = close(css, open), body = css.slice(open + 1, end - 1);
    out += css.slice(i, m.index);
    out += `@media (prefers-color-scheme: dark) {${scoped(body, ':not([data-theme="light"])', ':where(:root:not([data-theme="light"]))')}}`;
    out += scoped(body, '[data-theme="dark"]', ':where(:root[data-theme="dark"])');
    i = end;
  }
  return out + css.slice(i);
}

// Craft-matched starter works for onboarding: when someone says they design
// interfaces, type, brands, posters, spaces, films, or a digital garden, the
// references offered on step 2 match what they actually make — not the same
// 19th-century prints for everyone. Drawn as crisp, self-contained SVG studies
// that render offline everywhere and convert to PNG when kept in the archive.

export type CraftID = 'posters' | 'interfaces' | 'type' | 'brand' | 'art' | 'garden' | 'spaces' | 'film';

export interface StarterWork {
  id: string;
  craft: CraftID;
  title: string;
  /** Quiet suggestion placeholder for "Why this?", never filled in automatically. */
  hint: string;
  w: number;
  h: number;
  svg: string;
  src: string;
}

const enc = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const frame = (w: number, h: number, bg: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`;

function item(id: string, craft: CraftID, title: string, hint: string, w: number, h: number, bg: string, body: string): StarterWork {
  const svg = frame(w, h, bg, body);
  return { id, craft, title, hint, w, h, svg, src: enc(svg) };
}

const SANS = 'system-ui, -apple-system, Helvetica Neue, Arial, sans-serif';
const SERIF = 'Georgia, Times New Roman, serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

const BY_CRAFT: Record<CraftID, StarterWork[]> = {
  interfaces: [
    item('ui-palette', 'interfaces', 'Command palette rhythm', 'Notice how little chrome sits around the search field.', 800, 620, '#f5f4f0', `
      <rect x="110" y="96" width="580" height="428" rx="14" fill="#ffffff" stroke="#e4e2dc" stroke-width="2"/>
      <circle cx="154" cy="144" r="10" fill="none" stroke="#8a8880" stroke-width="2.5"/>
      <line x1="162" y1="152" x2="170" y2="160" stroke="#8a8880" stroke-width="2.5" stroke-linecap="round"/>
      <text x="188" y="152" font-family="${SANS}" font-size="22" fill="#181816">Jump to project or principle…</text>
      <rect x="612" y="128" width="52" height="30" rx="6" fill="#f2f1ec"/>
      <text x="638" y="149" text-anchor="middle" font-family="${MONO}" font-size="14" fill="#6d6b64">⌘K</text>
      <line x1="110" y1="184" x2="690" y2="184" stroke="#eceae4" stroke-width="1.5"/>
      <rect x="126" y="202" width="548" height="58" rx="8" fill="#edf6f2"/>
      <circle cx="156" cy="231" r="7" fill="#0c7a57"/>
      <text x="180" y="238" font-family="${SANS}" font-size="19" font-weight="600" fill="#121210">Navigation architecture</text>
      <text x="648" y="237" text-anchor="end" font-family="${MONO}" font-size="14" fill="#0c7a57">Open ↵</text>
      <text x="180" y="298" font-family="${SANS}" font-size="18" fill="#3a3935">Typography scale study</text>
      <text x="648" y="298" text-anchor="end" font-family="${SANS}" font-size="14" fill="#8a8880">14 refs</text>
      <text x="180" y="352" font-family="${SANS}" font-size="18" fill="#3a3935">Empty states &amp; copy</text>
      <text x="648" y="352" text-anchor="end" font-family="${SANS}" font-size="14" fill="#8a8880">9 refs</text>
      <text x="180" y="406" font-family="${SANS}" font-size="18" fill="#3a3935">Dark paper contrast audit</text>
      <text x="648" y="406" text-anchor="end" font-family="${SANS}" font-size="14" fill="#8a8880">6 refs</text>
      <line x1="110" y1="456" x2="690" y2="456" stroke="#eceae4" stroke-width="1.5"/>
      <text x="140" y="492" font-family="${MONO}" font-size="13" fill="#8a8880">↑↓ MOVE   ↵ OPEN   ESC CLOSE</text>
    `),
    item('ui-sheet', 'interfaces', 'Quiet inspector layout', 'Two columns, hairlines instead of heavy boxes.', 800, 620, '#131416', `
      <rect x="72" y="64" width="656" height="492" rx="14" fill="#1b1c1f" stroke="#2d2f34" stroke-width="1.5"/>
      <rect x="72" y="64" width="196" height="492" rx="14" fill="#16171a"/>
      <line x1="268" y1="64" x2="268" y2="556" stroke="#2a2c31" stroke-width="1.5"/>
      <text x="104" y="122" font-family="${SANS}" font-size="13" font-weight="600" fill="#7c808a">INSPECTOR</text>
      <rect x="92" y="144" width="156" height="38" rx="8" fill="#25272c"/>
      <text x="108" y="168" font-family="${SANS}" font-size="16" font-weight="500" fill="#f3f3ef">Spacing</text>
      <text x="108" y="218" font-family="${SANS}" font-size="16" fill="#9a9da6">Type scale</text>
      <text x="108" y="264" font-family="${SANS}" font-size="16" fill="#9a9da6">Motion</text>
      <text x="108" y="310" font-family="${SANS}" font-size="16" fill="#9a9da6">Surface</text>
      <text x="312" y="132" font-family="${SANS}" font-size="28" font-weight="600" fill="#f3f3ef">Spacing tokens</text>
      <text x="312" y="166" font-family="${SANS}" font-size="15" fill="#8f939c">One rhythm from 4px to 48px. No arbitrary nudges.</text>
      <line x1="312" y1="202" x2="684" y2="202" stroke="#2a2c31" stroke-width="1.5"/>
      <text x="312" y="246" font-family="${MONO}" font-size="15" fill="#3ddba4">--s2</text>
      <rect x="388" y="232" width="32" height="16" rx="4" fill="#3ddba4"/>
      <text x="684" y="246" text-anchor="end" font-family="${MONO}" font-size="15" fill="#9a9da6">8px</text>
      <text x="312" y="302" font-family="${MONO}" font-size="15" fill="#3ddba4">--s4</text>
      <rect x="388" y="288" width="64" height="16" rx="4" fill="#3ddba4"/>
      <text x="684" y="302" text-anchor="end" font-family="${MONO}" font-size="15" fill="#9a9da6">16px</text>
      <text x="312" y="358" font-family="${MONO}" font-size="15" fill="#3ddba4">--s6</text>
      <rect x="388" y="344" width="128" height="16" rx="4" fill="#3ddba4"/>
      <text x="684" y="358" text-anchor="end" font-family="${MONO}" font-size="15" fill="#9a9da6">32px</text>
      <text x="312" y="414" font-family="${MONO}" font-size="15" fill="#3ddba4">--s8</text>
      <rect x="388" y="400" width="192" height="16" rx="4" fill="#3ddba4"/>
      <text x="684" y="414" text-anchor="end" font-family="${MONO}" font-size="15" fill="#9a9da6">48px</text>
    `),
    item('ui-mobile', 'interfaces', 'Thumb-zone mobile bar', 'Four clear destinations, primary action within thumb reach.', 800, 620, '#eef1f6', `
      <rect x="245" y="40" width="310" height="540" rx="34" fill="#ffffff" stroke="#d5dce6" stroke-width="2.5"/>
      <rect x="355" y="62" width="90" height="8" rx="4" fill="#e6eaf0"/>
      <text x="275" y="122" font-family="${SANS}" font-size="30" font-weight="700" fill="#111318">library</text>
      <rect x="275" y="148" width="120" height="132" rx="10" fill="#1d4ed8"/>
      <rect x="407" y="148" width="120" height="132" rx="10" fill="#f3f5f8"/>
      <rect x="275" y="294" width="120" height="132" rx="10" fill="#fef3c7"/>
      <rect x="407" y="294" width="120" height="132" rx="10" fill="#dcfce7"/>
      <line x1="245" y1="494" x2="555" y2="494" stroke="#e8ecf2" stroke-width="1.5"/>
      <circle cx="290" cy="534" r="10" fill="#111318"/>
      <circle cx="350" cy="534" r="9" fill="none" stroke="#8c94a3" stroke-width="2"/>
      <circle cx="400" cy="526" r="22" fill="#0c7a57"/>
      <line x1="400" y1="516" x2="400" y2="536" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="390" y1="526" x2="410" y2="526" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="450" cy="534" r="9" fill="none" stroke="#8c94a3" stroke-width="2"/>
      <circle cx="510" cy="534" r="9" fill="none" stroke="#8c94a3" stroke-width="2"/>
    `),
    item('ui-table', 'interfaces', 'Tabular data density', 'Aligned numerals and generous row height keep dense views readable.', 800, 620, '#fafaf8', `
      <text x="80" y="114" font-family="${SANS}" font-size="28" font-weight="600" fill="#141413">Release log</text>
      <line x1="80" y1="146" x2="720" y2="146" stroke="#141413" stroke-width="2"/>
      <text x="80" y="182" font-family="${MONO}" font-size="13" fill="#777670">VERSION</text>
      <text x="230" y="182" font-family="${MONO}" font-size="13" fill="#777670">FOCUS</text>
      <text x="720" y="182" text-anchor="end" font-family="${MONO}" font-size="13" fill="#777670">LATENCY</text>
      <line x1="80" y1="202" x2="720" y2="202" stroke="#e4e3dc" stroke-width="1.5"/>
      <text x="80" y="252" font-family="${MONO}" font-size="17" fill="#141413">v2.4.0</text>
      <text x="230" y="252" font-family="${SANS}" font-size="18" fill="#141413">Inline save sheet &amp; keyboard nav</text>
      <text x="720" y="252" text-anchor="end" font-family="${MONO}" font-size="17" fill="#0c7a57">14ms</text>
      <line x1="80" y1="280" x2="720" y2="280" stroke="#ecebe5" stroke-width="1.5"/>
      <text x="80" y="330" font-family="${MONO}" font-size="17" fill="#141413">v2.3.2</text>
      <text x="230" y="330" font-family="${SANS}" font-size="18" fill="#141413">Optimistic edits &amp; offline queue</text>
      <text x="720" y="330" text-anchor="end" font-family="${MONO}" font-size="17" fill="#0c7a57">18ms</text>
      <line x1="80" y1="358" x2="720" y2="358" stroke="#ecebe5" stroke-width="1.5"/>
      <text x="80" y="408" font-family="${MONO}" font-size="17" fill="#141413">v2.3.0</text>
      <text x="230" y="408" font-family="${SANS}" font-size="18" fill="#141413">Free canvas layout &amp; frames</text>
      <text x="720" y="408" text-anchor="end" font-family="${MONO}" font-size="17" fill="#5b5a54">22ms</text>
      <line x1="80" y1="436" x2="720" y2="436" stroke="#ecebe5" stroke-width="1.5"/>
      <text x="80" y="486" font-family="${MONO}" font-size="17" fill="#141413">v2.2.0</text>
      <text x="230" y="486" font-family="${SANS}" font-size="18" fill="#141413">Zero-spinner skeleton state</text>
      <text x="720" y="486" text-anchor="end" font-family="${MONO}" font-size="17" fill="#5b5a54">29ms</text>
    `),
    item('ui-states', 'interfaces', 'Focus & state clarity', 'Clear focus rings and calm active states without noisy gradients.', 800, 620, '#f4efe6', `
      <rect x="96" y="106" width="608" height="408" rx="16" fill="#fcfbf8" stroke="#e2dacd" stroke-width="1.5"/>
      <text x="148" y="176" font-family="${SANS}" font-size="14" font-weight="600" fill="#7c7366">INTERACTION STATES</text>
      <rect x="148" y="214" width="210" height="58" rx="999" fill="#181715"/>
      <text x="253" y="250" text-anchor="middle" font-family="${SANS}" font-size="18" font-weight="500" fill="#fcfbf8">Primary action</text>
      <rect x="394" y="208" width="222" height="70" rx="999" fill="none" stroke="#1d4ed8" stroke-width="3"/>
      <rect x="400" y="214" width="210" height="58" rx="999" fill="#181715"/>
      <text x="505" y="250" text-anchor="middle" font-family="${SANS}" font-size="18" font-weight="500" fill="#fcfbf8">Keyboard focus</text>
      <rect x="148" y="324" width="210" height="58" rx="999" fill="#efeae0"/>
      <text x="253" y="360" text-anchor="middle" font-family="${SANS}" font-size="18" font-weight="500" fill="#2c2924">Secondary</text>
      <rect x="400" y="324" width="210" height="58" rx="999" fill="#e6f4ee" stroke="#0c7a57" stroke-width="1.5"/>
      <text x="505" y="360" text-anchor="middle" font-family="${SANS}" font-size="18" font-weight="500" fill="#0c7a57">Saved ✓</text>
      <text x="148" y="454" font-family="${SERIF}" font-style="italic" font-size="22" fill="#524c42">Every state speaks once, then gets out of the way.</text>
    `),
    item('ui-empty', 'interfaces', 'Actionable empty state', 'Three concrete starting cards instead of an empty blank void.', 800, 620, '#f7f7f4', `
      <text x="90" y="138" font-family="${SANS}" font-size="38" font-weight="700" fill="#121210">onboarding flow</text>
      <text x="90" y="176" font-family="${SANS}" font-size="17" fill="#6f6e68">Start with one screen, a link, or a rough note.</text>
      <rect x="90" y="220" width="192" height="240" fill="#ffffff" stroke="#ddddd7" stroke-width="1.5"/>
      <text x="114" y="380" font-family="${SANS}" font-size="19" font-weight="600" fill="#121210">Drop a screen</text>
      <text x="114" y="410" font-family="${SANS}" font-size="14" fill="#777670">PNG, WebP or clip</text>
      <rect x="304" y="220" width="192" height="240" fill="#ffffff" stroke="#ddddd7" stroke-width="1.5"/>
      <text x="328" y="380" font-family="${SANS}" font-size="19" font-weight="600" fill="#121210">Paste a link</text>
      <text x="328" y="410" font-family="${SANS}" font-size="14" fill="#777670">Live preview + why</text>
      <rect x="518" y="220" width="192" height="240" fill="#ffffff" stroke="#ddddd7" stroke-width="1.5"/>
      <text x="542" y="380" font-family="${SANS}" font-size="19" font-weight="600" fill="#121210">Write a note</text>
      <text x="542" y="410" font-family="${SANS}" font-size="14" fill="#777670">Decision or hunch</text>
    `),
  ],

  posters: [
    item('pos-swiss', 'posters', 'Swiss exhibition grid', 'Asymmetric red block anchoring tight grotesque type.', 640, 820, '#f4efe4', `
      <rect x="48" y="48" width="544" height="390" fill="#d9381e"/>
      <circle cx="430" cy="242" r="144" fill="#141413"/>
      <text x="48" y="544" font-family="${SANS}" font-size="88" font-weight="800" letter-spacing="-4" fill="#141413">KUNST</text>
      <text x="48" y="624" font-family="${SANS}" font-size="88" font-weight="800" letter-spacing="-4" fill="#141413">HALLE</text>
      <line x1="48" y1="664" x2="592" y2="664" stroke="#141413" stroke-width="3"/>
      <text x="48" y="712" font-family="${SANS}" font-size="22" font-weight="600" fill="#141413">14 MAI – 28 JUNI</text>
      <text x="592" y="712" text-anchor="end" font-family="${MONO}" font-size="18" fill="#4f4d47">ZÜRICH 04</text>
    `),
    item('pos-riso', 'posters', 'Two-ink risograph overprint', 'Cobalt and fluorescent vermilion meeting in clean geometric overlap.', 640, 820, '#faf6ec', `
      <rect x="64" y="90" width="330" height="440" fill="#1b4fd6" opacity="0.88"/>
      <circle cx="410" cy="430" r="185" fill="#f05a28" opacity="0.82"/>
      <text x="72" y="716" font-family="${SANS}" font-size="52" font-weight="700" letter-spacing="-2" fill="#161616">NIGHT PRESS</text>
      <text x="72" y="758" font-family="${MONO}" font-size="17" fill="#524f47">EDITION OF 120 · SOY INK ON 170GSM UNCOATED</text>
    `),
    item('pos-editorial', 'posters', 'Quiet lecture broadsheet', 'Generous warm margins letting one italic headline breathe.', 640, 820, '#ece8de', `
      <line x1="72" y1="96" x2="568" y2="96" stroke="#1f1e1b" stroke-width="1.5"/>
      <text x="72" y="132" font-family="${MONO}" font-size="15" fill="#5c5951">AUTUMN LECTURE SERIES · ROOM 4B</text>
      <text x="72" y="340" font-family="${SERIF}" font-style="italic" font-size="78" fill="#1a1917">Paper,</text>
      <text x="72" y="424" font-family="${SERIF}" font-style="italic" font-size="78" fill="#1a1917">proportion</text>
      <text x="72" y="508" font-family="${SERIF}" font-style="italic" font-size="78" fill="#1a1917">&amp; silence.</text>
      <rect x="72" y="594" width="120" height="12" fill="#0c7a57"/>
      <text x="72" y="730" font-family="${SANS}" font-size="20" fill="#2d2b27">Thursday, 19:00 · Open to all students</text>
    `),
    item('pos-mono', 'posters', 'High-contrast diagonal cut', 'Tension between stark black void and sharp yellow wedge.', 640, 820, '#111110', `
      <polygon points="0,480 640,180 640,820 0,820" fill="#f2c94c"/>
      <text x="54" y="130" font-family="${SANS}" font-size="68" font-weight="800" letter-spacing="-3" fill="#f8f7f2">FORM</text>
      <text x="54" y="202" font-family="${SANS}" font-size="68" font-weight="800" letter-spacing="-3" fill="#f8f7f2">STUDY</text>
      <text x="54" y="746" font-family="${MONO}" font-size="20" font-weight="700" fill="#111110">NO. 09 / PRINT ARCHIVE</text>
    `),
    item('pos-type', 'posters', 'Stacked wood-type specimen', 'Tight leading where letterforms lock together into texture.', 640, 820, '#1e352f', `
      <text x="48" y="210" font-family="${SANS}" font-size="152" font-weight="800" letter-spacing="-7" fill="#f3ede0">ECHO</text>
      <text x="48" y="348" font-family="${SANS}" font-size="152" font-weight="800" letter-spacing="-7" fill="#e8985e">ECHO</text>
      <text x="48" y="486" font-family="${SANS}" font-size="152" font-weight="800" letter-spacing="-7" fill="#f3ede0">ECHO</text>
      <line x1="48" y1="548" x2="592" y2="548" stroke="#f3ede0" stroke-width="2" opacity="0.4"/>
      <text x="48" y="610" font-family="${SANS}" font-size="24" fill="#f3ede0">Sound &amp; print workshop · Saturday</text>
      <text x="48" y="746" font-family="${MONO}" font-size="16" fill="#d4ccb9">SILKSCREEN · 50 × 70 CM</text>
    `),
    item('pos-margin', 'posters', 'Botanical index sheet', 'Warm ink plate with crisp archival numbering below.', 640, 820, '#f7f3ea', `
      <rect x="86" y="76" width="468" height="510" fill="#2a3d34"/>
      <ellipse cx="320" cy="330" rx="116" ry="188" fill="#d9cbb0" opacity="0.92"/>
      <line x1="320" y1="142" x2="320" y2="518" stroke="#2a3d34" stroke-width="5"/>
      <text x="86" y="654" font-family="${SERIF}" font-size="34" fill="#1c1b18">Plate IV · Leaf Study</text>
      <text x="86" y="698" font-family="${MONO}" font-size="15" fill="#6f6a5f">FIG. 14 — PRESSED SPECIMEN ON RAG PAPER</text>
    `),
  ],

  type: [
    item('typ-pair', 'type', 'Editorial serif & sans pairing', 'Crisp grotesque headlines paired with warm italic voice.', 800, 620, '#faf8f3', `
      <text x="72" y="132" font-family="${MONO}" font-size="14" fill="#7c786e">PAIRING STUDY · 01</text>
      <text x="72" y="254" font-family="${SANS}" font-size="88" font-weight="700" letter-spacing="-4" fill="#151513">Aa Bb Gg</text>
      <text x="72" y="366" font-family="${SERIF}" font-style="italic" font-size="56" fill="#3a3832">“Letters hold the tone before a word is read.”</text>
      <line x1="72" y1="432" x2="728" y2="432" stroke="#e2dfd6" stroke-width="1.5"/>
      <text x="72" y="486" font-family="${SANS}" font-size="18" fill="#5e5b53">Display: -0.04em tracking · Body: 1.55 leading · Italic reserved for notes</text>
    `),
    item('typ-num', 'type', 'Tabular figures & proportions', 'Monospace numbers aligned cleanly for dates and measurements.', 800, 620, '#141514', `
      <text x="72" y="128" font-family="${MONO}" font-size="14" fill="#888a84">TABULAR NUMERALS</text>
      <text x="72" y="276" font-family="${MONO}" font-size="108" font-weight="600" fill="#f2f1ec">012345</text>
      <text x="72" y="408" font-family="${MONO}" font-size="108" font-weight="600" fill="#e6a253">6789:.</text>
      <line x1="72" y1="468" x2="728" y2="468" stroke="#2c2e2c" stroke-width="1.5"/>
      <text x="72" y="520" font-family="${MONO}" font-size="16" fill="#9a9c95">2026-12-10   ·   14.5pt / 21pt   ·   #E6A253</text>
    `),
    item('typ-optical', 'type', 'Optical margin alignment', 'Hanging quotes and tight display kerning on warm stock.', 800, 620, '#f4ede1', `
      <line x1="128" y1="64" x2="128" y2="556" stroke="#c2410c" stroke-width="1.5" stroke-dasharray="6 6"/>
      <text x="88" y="236" font-family="${SERIF}" font-size="112" fill="#c2410c">“</text>
      <text x="128" y="236" font-family="${SERIF}" font-size="68" fill="#1e1b17">The eye trusts</text>
      <text x="128" y="318" font-family="${SERIF}" font-size="68" fill="#1e1b17">a straight left edge</text>
      <text x="128" y="400" font-family="${SERIF}" font-size="68" fill="#1e1b17">more than math.”</text>
      <text x="128" y="502" font-family="${MONO}" font-size="14" fill="#7a6f62">OPTICAL HANG · -0.45EM</text>
    `),
    item('typ-scale', 'type', 'Modular type ramp', 'Clear contrast between title, argument, body, and label.', 800, 620, '#ffffff', `
      <text x="72" y="168" font-family="${SANS}" font-size="76" font-weight="700" letter-spacing="-3" fill="#121212">Display 76</text>
      <text x="72" y="256" font-family="${SERIF}" font-size="40" fill="#2b2b29">Section statement at 40px</text>
      <text x="72" y="330" font-family="${SANS}" font-size="22" fill="#4f4f4b">Running copy set calm and legible at 22px with air.</text>
      <text x="72" y="396" font-family="${SERIF}" font-style="italic" font-size="26" fill="#0c7a57">Personal note in italic serif, never bold.</text>
      <text x="72" y="460" font-family="${MONO}" font-size="14" fill="#767671">LABEL · 14PX MONO · DATES &amp; HEX ONLY</text>
    `),
    item('typ-anatomy', 'type', 'Cap height & x-height study', 'Generous x-height keeps small interface labels effortless to scan.', 800, 620, '#f3f2ee', `
      <line x1="64" y1="192" x2="736" y2="192" stroke="#1d4ed8" stroke-width="1.5" opacity="0.5"/>
      <line x1="64" y1="274" x2="736" y2="274" stroke="#0c7a57" stroke-width="1.5" opacity="0.6"/>
      <line x1="64" y1="430" x2="736" y2="430" stroke="#141413" stroke-width="2"/>
      <text x="90" y="430" font-family="${SANS}" font-size="240" font-weight="600" letter-spacing="-8" fill="#141413">Hxgp</text>
      <text x="64" y="520" font-family="${MONO}" font-size="14" fill="#5e5c56">CAP 720  ·  X-HEIGHT 538  ·  BASELINE 0</text>
    `),
    item('typ-spread', 'type', 'Book spread measure', '62 characters per line with deep inner gutter.', 800, 620, '#eae6dc', `
      <rect x="76" y="76" width="320" height="468" fill="#fcfaf5"/>
      <rect x="404" y="76" width="320" height="468" fill="#fcfaf5"/>
      <line x1="400" y1="76" x2="400" y2="544" stroke="#d4cfc2" stroke-width="2"/>
      <text x="112" y="156" font-family="${SERIF}" font-size="30" fill="#1c1b18">Chapter II</text>
      <text x="112" y="206" font-family="${SERIF}" font-style="italic" font-size="18" fill="#6b675e">On holding a line still</text>
      <rect x="440" y="144" width="236" height="9" rx="2" fill="#2c2b28" opacity="0.75"/>
      <rect x="440" y="170" width="248" height="9" rx="2" fill="#2c2b28" opacity="0.75"/>
      <rect x="440" y="196" width="228" height="9" rx="2" fill="#2c2b28" opacity="0.75"/>
      <rect x="440" y="222" width="242" height="9" rx="2" fill="#2c2b28" opacity="0.75"/>
      <rect x="440" y="248" width="176" height="9" rx="2" fill="#2c2b28" opacity="0.75"/>
      <rect x="440" y="296" width="244" height="9" rx="2" fill="#2c2b28" opacity="0.55"/>
      <rect x="440" y="322" width="232" height="9" rx="2" fill="#2c2b28" opacity="0.55"/>
      <rect x="440" y="348" width="212" height="9" rx="2" fill="#2c2b28" opacity="0.55"/>
    `),
  ],

  brand: [
    item('brd-palette', 'brand', 'Material palette & ink', 'Warm uncoated paper, charcoal ink, and one deep botanical green.', 800, 620, '#faf8f3', `
      <rect x="64" y="64" width="210" height="360" rx="12" fill="#0c7a57"/>
      <rect x="295" y="64" width="210" height="360" rx="12" fill="#181816"/>
      <rect x="526" y="64" width="210" height="360" rx="12" fill="#e6a253"/>
      <text x="64" y="472" font-family="${MONO}" font-size="18" fill="#181816">#0C7A57</text>
      <text x="64" y="502" font-family="${SANS}" font-size="15" fill="#6f6d66">Signal green</text>
      <text x="295" y="472" font-family="${MONO}" font-size="18" fill="#181816">#181816</text>
      <text x="295" y="502" font-family="${SANS}" font-size="15" fill="#6f6d66">Lampblack ink</text>
      <text x="526" y="472" font-family="${MONO}" font-size="18" fill="#181816">#E6A253</text>
      <text x="526" y="502" font-family="${SANS}" font-size="15" fill="#6f6d66">Ochre accent</text>
    `),
    item('brd-mark', 'brand', 'Geometric mark & clearspace', 'Simple diamond monogram that stays legible at 16px.', 800, 620, '#131614', `
      <rect x="240" y="140" width="320" height="320" fill="none" stroke="#2c3530" stroke-width="1.5" stroke-dasharray="6 6"/>
      <polygon points="400,190 510,300 400,410 290,300" fill="#3ddba4"/>
      <circle cx="400" cy="300" r="34" fill="#131614"/>
      <text x="400" y="528" text-anchor="middle" font-family="${MONO}" font-size="15" fill="#92a199">CLEARSPACE 1× · MIN SIZE 16PX</text>
    `),
    item('brd-pack', 'brand', 'Apothecary label hierarchy', 'Honest ingredient typography with zero decorative flourishes.', 800, 620, '#ebe5d8', `
      <rect x="210" y="68" width="380" height="484" fill="#fbf9f4" stroke="#cfc6b4" stroke-width="1.5"/>
      <text x="248" y="136" font-family="${SANS}" font-size="14" font-weight="600" letter-spacing="2" fill="#5e584d">NORTHERN PRESS</text>
      <line x1="248" y1="158" x2="552" y2="158" stroke="#1f1d1a" stroke-width="2"/>
      <text x="248" y="256" font-family="${SERIF}" font-size="56" fill="#1f1d1a">Cedar</text>
      <text x="248" y="316" font-family="${SERIF}" font-size="56" fill="#1f1d1a">Hand Balm</text>
      <text x="248" y="388" font-family="${SANS}" font-size="17" fill="#5e584d">Cold-pressed resin, oat oil &amp; beeswax.</text>
      <line x1="248" y1="466" x2="552" y2="466" stroke="#ddd6c8" stroke-width="1.5"/>
      <text x="248" y="508" font-family="${MONO}" font-size="14" fill="#5e584d">120ML / BATCH 019</text>
    `),
    item('brd-voice', 'brand', 'Voice & tone principles', 'Short plain sentences instead of inflated marketing adjectives.', 800, 620, '#ffffff', `
      <text x="80" y="128" font-family="${MONO}" font-size="14" fill="#0c7a57">VOICE GUIDELINES</text>
      <text x="80" y="232" font-family="${SANS}" font-size="44" font-weight="700" letter-spacing="-1.5" fill="#141413">Say what it does,</text>
      <text x="80" y="288" font-family="${SANS}" font-size="44" font-weight="700" letter-spacing="-1.5" fill="#141413">not how magical it is.</text>
      <line x1="80" y1="340" x2="720" y2="340" stroke="#e8e8e4" stroke-width="1.5"/>
      <text x="80" y="402" font-family="${SANS}" font-size="22" fill="#9a9892" text-decoration="line-through">Supercharge your creative workflow</text>
      <text x="80" y="464" font-family="${SERIF}" font-style="italic" font-size="30" fill="#141413">Keep what you made, and why.</text>
    `),
    item('brd-sign', 'brand', 'Wayfinding & signage grid', 'High-contrast directional typography readable from twenty metres.', 800, 620, '#1b3a2d', `
      <text x="84" y="164" font-family="${SANS}" font-size="88" font-weight="700" letter-spacing="-3" fill="#f7f4ec">→ Gallery 2</text>
      <line x1="84" y1="214" x2="716" y2="214" stroke="#f7f4ec" stroke-width="2" opacity="0.35"/>
      <text x="84" y="316" font-family="${SANS}" font-size="56" font-weight="500" fill="#d9e5de">↑ Reading Room</text>
      <text x="84" y="410" font-family="${SANS}" font-size="56" font-weight="500" fill="#d9e5de">↓ Courtyard</text>
      <text x="84" y="526" font-family="${MONO}" font-size="16" fill="#9cb5a8">ENAMEL ON ALUMINIUM · MATTE FINISH</text>
    `),
    item('brd-card', 'brand', 'Stationery & proportion', 'One bold accent edge on heavy cotton board.', 800, 620, '#e5e2db', `
      <rect x="130" y="142" width="540" height="336" fill="#fcfbf7" stroke="#d1cdc3" stroke-width="1.5"/>
      <rect x="130" y="142" width="16" height="336" fill="#c2410c"/>
      <text x="192" y="236" font-family="${SANS}" font-size="34" font-weight="700" letter-spacing="-1" fill="#161614">Atelier North</text>
      <text x="192" y="278" font-family="${SERIF}" font-style="italic" font-size="22" fill="#635f57">Identity &amp; editorial design</text>
      <text x="192" y="418" font-family="${MONO}" font-size="15" fill="#635f57">hello@ateliernorth.studio · Dublin</text>
    `),
  ],

  art: [
    item('art-colour', 'art', 'Chromatic weight study', 'Deep ochre suspended inside quiet slate grey.', 760, 640, '#2a2e33', `
      <rect x="86" y="76" width="588" height="488" fill="#3a4047"/>
      <rect x="150" y="146" width="460" height="214" fill="#d97a32"/>
      <rect x="150" y="378" width="460" height="120" fill="#1e2226"/>
    `),
    item('art-horizon', 'art', 'Dawn horizon study', 'Two washes of warm pigment divided by a faint ink line.', 800, 600, '#efe7da', `
      <rect x="0" y="0" width="800" height="340" fill="#e8d8c3"/>
      <rect x="0" y="340" width="800" height="260" fill="#2e3f47"/>
      <circle cx="540" cy="240" r="64" fill="#d95d39"/>
      <line x1="0" y1="340" x2="800" y2="340" stroke="#1c272d" stroke-width="2"/>
    `),
    item('art-ink', 'art', 'Ink & negative space', 'One confident stroke balancing an open paper field.', 640, 800, '#f7f3e8', `
      <circle cx="320" cy="360" r="176" fill="none" stroke="#181715" stroke-width="34" stroke-dasharray="840 160" stroke-linecap="round"/>
      <circle cx="486" cy="540" r="18" fill="#be185d"/>
    `),
    item('art-grid', 'art', 'Primary proportion study', 'Asymmetric planes held in tension by four black bars.', 720, 720, '#faf8f2', `
      <rect x="48" y="48" width="280" height="380" fill="#d9381e"/>
      <rect x="348" y="448" width="324" height="224" fill="#1d4ed8"/>
      <rect x="48" y="448" width="280" height="224" fill="#f2c94c"/>
      <rect x="328" y="48" width="20" height="624" fill="#141413"/>
      <rect x="48" y="428" width="624" height="20" fill="#141413"/>
    `),
    item('art-botan', 'art', 'Pressed stem & shadow', 'Quiet silhouette studies in charcoal and olive.', 640, 800, '#f2eee4', `
      <path d="M320 690 C318 520, 326 320, 344 130" stroke="#22241f" stroke-width="8" fill="none" stroke-linecap="round"/>
      <ellipse cx="240" cy="480" rx="84" ry="38" transform="rotate(-26 240 480)" fill="#4a5d47"/>
      <ellipse cx="412" cy="390" rx="84" ry="38" transform="rotate(24 412 390)" fill="#4a5d47"/>
      <ellipse cx="256" cy="292" rx="68" ry="30" transform="rotate(-22 256 292)" fill="#6f8266"/>
      <ellipse cx="404" cy="224" rx="58" ry="26" transform="rotate(20 404 224)" fill="#6f8266"/>
    `),
    item('art-terracotta', 'art', 'Terracotta & chalk vessels', 'Simple vessel profiles arranged for silhouette contrast.', 800, 620, '#f4efe6', `
      <rect x="0" y="444" width="800" height="176" fill="#e5dccb"/>
      <path d="M180 444 L210 250 L290 250 L320 444 Z" fill="#b85234"/>
      <ellipse cx="460" cy="340" rx="92" ry="104" fill="#1f2428"/>
      <rect x="430" y="198" width="60" height="46" fill="#1f2428"/>
      <rect x="596" y="294" width="96" height="150" rx="48" fill="#d9a45b"/>
    `),
  ],

  garden: [
    item('grd-note', 'garden', 'Commonplace reading note', 'One quoted sentence, one honest reaction beneath it.', 800, 620, '#faf8f2', `
      <rect x="86" y="76" width="628" height="468" rx="12" fill="#ffffff" stroke="#e4e0d5" stroke-width="1.5"/>
      <text x="136" y="146" font-family="${MONO}" font-size="13" fill="#15803d">NOTE · LINKED TO 3 REFERENCES</text>
      <text x="136" y="232" font-family="${SERIF}" font-size="36" fill="#191917">“A garden is never finished;</text>
      <text x="136" y="284" font-family="${SERIF}" font-size="36" fill="#191917">you tend what keeps returning.”</text>
      <line x1="136" y1="336" x2="664" y2="336" stroke="#ece9df" stroke-width="1.5"/>
      <text x="136" y="398" font-family="${SERIF}" font-style="italic" font-size="25" fill="#4f4c45">Keep fragments small enough to rearrange on a board later.</text>
      <text x="136" y="486" font-family="${SANS}" font-size="15" fill="#827e74">[[Spatial notes]]   ·   [[Slow web]]</text>
    `),
    item('grd-board', 'garden', 'Freeform board cluster', 'Arranging links, notes and pictures spatially instead of in a folder.', 800, 620, '#f3f2ed', `
      <rect x="74" y="88" width="210" height="240" fill="#ffffff" stroke="#dddcd5" stroke-width="1.5"/>
      <rect x="90" y="104" width="178" height="150" fill="#2c5e4f"/>
      <text x="90" y="290" font-family="${SANS}" font-size="16" font-weight="600" fill="#191917">Greenhouse notes</text>
      <text x="330" y="196" font-family="${SANS}" font-size="52" font-weight="700" letter-spacing="-2" fill="#191917">make it your</text>
      <text x="330" y="254" font-family="${SANS}" font-size="52" font-weight="700" letter-spacing="-2" fill="#191917">own desk.</text>
      <rect x="330" y="308" width="386" height="218" rx="10" fill="none" stroke="#c8c6bc" stroke-width="1.5" stroke-dasharray="6 6"/>
      <text x="350" y="340" font-family="${SANS}" font-size="14" font-weight="600" fill="#6f6d66">ESSAY FRAGMENTS</text>
      <rect x="350" y="362" width="164" height="140" fill="#fef9e7" stroke="#e8dfb8" stroke-width="1.5"/>
      <rect x="532" y="362" width="164" height="140" fill="#ffffff" stroke="#dddcd5" stroke-width="1.5"/>
    `),
    item('grd-index', 'garden', 'Curated link index', 'Plain links grouped by why you saved them, not by date.', 800, 620, '#ffffff', `
      <text x="80" y="128" font-family="${SANS}" font-size="34" font-weight="700" fill="#141413">small web reading</text>
      <line x1="80" y1="164" x2="720" y2="164" stroke="#e6e6e1" stroke-width="1.5"/>
      <text x="80" y="220" font-family="${SANS}" font-size="22" font-weight="600" fill="#141413">A Brief History &amp; Ethos of the Digital Garden</text>
      <text x="80" y="252" font-family="${SERIF}" font-style="italic" font-size="18" fill="#5e5c55">Good reminder that unfinished thoughts belong in public too.</text>
      <text x="80" y="330" font-family="${SANS}" font-size="22" font-weight="600" fill="#141413">My Website is a Shifting House Next to a River</text>
      <text x="80" y="362" font-family="${SERIF}" font-style="italic" font-size="18" fill="#5e5c55">The house metaphor makes personal pages feel alive.</text>
      <text x="80" y="440" font-family="${SANS}" font-size="22" font-weight="600" fill="#141413">Tools for Thought as Cultural Practices</text>
      <text x="80" y="472" font-family="${SERIF}" font-style="italic" font-size="18" fill="#5e5c55">Notes only matter when they change what you make next.</text>
    `),
    item('grd-margin', 'garden', 'Marginalia & citations', 'Keeping the original quote right beside your own annotation.', 800, 620, '#f5f0e4', `
      <rect x="76" y="80" width="388" height="460" fill="#fcfaf5" stroke="#dfd8c8" stroke-width="1.5"/>
      <rect x="116" y="144" width="300" height="10" rx="2" fill="#2c2a26" opacity="0.22"/>
      <rect x="116" y="174" width="308" height="10" rx="2" fill="#2c2a26" opacity="0.22"/>
      <rect x="112" y="200" width="316" height="44" rx="4" fill="#ffe270"/>
      <rect x="116" y="218" width="286" height="10" rx="2" fill="#2c2a26" opacity="0.8"/>
      <rect x="116" y="266" width="290" height="10" rx="2" fill="#2c2a26" opacity="0.22"/>
      <rect x="116" y="296" width="250" height="10" rx="2" fill="#2c2a26" opacity="0.22"/>
      <line x1="464" y1="222" x2="508" y2="222" stroke="#15803d" stroke-width="2"/>
      <text x="520" y="214" font-family="${SERIF}" font-style="italic" font-size="24" fill="#1c1b18">This is the exact</text>
      <text x="520" y="246" font-family="${SERIF}" font-style="italic" font-size="24" fill="#1c1b18">idea behind our</text>
      <text x="520" y="278" font-family="${SERIF}" font-style="italic" font-size="24" fill="#1c1b18">quiet library.</text>
    `),
    item('grd-archive', 'garden', 'Personal desk snapshot', 'Objects, clippings and half-finished thoughts kept together.', 800, 620, '#222624', `
      <rect x="92" y="84" width="260" height="200" rx="8" fill="#f7f4ec"/>
      <text x="120" y="156" font-family="${SERIF}" font-style="italic" font-size="28" fill="#181816">Keep less,</text>
      <text x="120" y="196" font-family="${SERIF}" font-style="italic" font-size="28" fill="#181816">revisit more.</text>
      <rect x="386" y="84" width="322" height="304" rx="8" fill="#32463d"/>
      <circle cx="547" cy="236" r="88" fill="#e6c88a"/>
      <rect x="92" y="318" width="260" height="218" rx="8" fill="#2e3330"/>
      <text x="120" y="384" font-family="${MONO}" font-size="14" fill="#9fb0a7">2026 · WINTER</text>
      <text x="120" y="432" font-family="${SANS}" font-size="24" fill="#f2f1ec">18 notes · 6 essays</text>
    `),
    item('grd-essay', 'garden', 'Outline & throughline', 'Tracing how three scattered clippings turn into one essay.', 800, 620, '#fafaf8', `
      <circle cx="144" cy="180" r="22" fill="#dcfce7" stroke="#15803d" stroke-width="2"/>
      <circle cx="144" cy="310" r="22" fill="#dcfce7" stroke="#15803d" stroke-width="2"/>
      <circle cx="144" cy="440" r="22" fill="#15803d"/>
      <line x1="144" y1="202" x2="144" y2="288" stroke="#15803d" stroke-width="2"/>
      <line x1="144" y1="332" x2="144" y2="418" stroke="#15803d" stroke-width="2"/>
      <text x="196" y="188" font-family="${SANS}" font-size="24" fill="#181816">1. Collect references without forcing folders</text>
      <text x="196" y="318" font-family="${SANS}" font-size="24" fill="#181816">2. Notice what you keep repeating in your whys</text>
      <text x="196" y="448" font-family="${SANS}" font-size="24" font-weight="600" fill="#15803d">3. Publish the arrangement as a living page</text>
    `),
  ],

  spaces: [
    item('spc-light', 'spaces', 'North-light concrete gallery', 'High clerestory light washing smoothly down raw plaster.', 800, 620, '#d8d4cb', `
      <polygon points="0,0 800,0 800,470 0,470" fill="#e8e4dc"/>
      <polygon points="180,0 640,0 490,470 70,470" fill="#fbf9f4" opacity="0.88"/>
      <rect x="0" y="470" width="800" height="150" fill="#bcb6aa"/>
      <rect x="520" y="388" width="180" height="82" fill="#7c634a"/>
    `),
    item('spc-mat', 'spaces', 'Material board: oak, lime, felt', 'Tactile muted materials that age gracefully together.', 800, 620, '#f4f1ea', `
      <rect x="64" y="74" width="214" height="350" fill="#c79e6e"/>
      <rect x="293" y="74" width="214" height="350" fill="#e6e1d6" stroke="#d4cec0" stroke-width="1.5"/>
      <rect x="522" y="74" width="214" height="350" fill="#475569"/>
      <text x="64" y="474" font-family="${SANS}" font-size="20" font-weight="600" fill="#1f1d1a">Quarter-sawn oak</text>
      <text x="293" y="474" font-family="${SANS}" font-size="20" font-weight="600" fill="#1f1d1a">Lime plaster</text>
      <text x="522" y="474" font-family="${SANS}" font-size="20" font-weight="600" fill="#1f1d1a">Acoustic wool</text>
      <text x="64" y="508" font-family="${MONO}" font-size="14" fill="#6f6a5f">MATTE OIL · 24MM</text>
      <text x="293" y="508" font-family="${MONO}" font-size="14" fill="#6f6a5f">HAND TROWEL</text>
      <text x="522" y="508" font-family="${MONO}" font-size="14" fill="#6f6a5f">SLATE 400GSM</text>
    `),
    item('spc-arch', 'spaces', 'Threshold & shadow elevation', 'Deep recessed opening creating calm transition from street to room.', 640, 800, '#eae4d8', `
      <rect x="110" y="96" width="420" height="608" fill="#cfc7b8"/>
      <path d="M180 704 L180 340 A140 140 0 0 1 460 340 L460 704 Z" fill="#2c3035"/>
      <path d="M240 704 L240 360 A110 110 0 0 1 460 360 L460 704 Z" fill="#1b1e21"/>
    `),
    item('spc-plan', 'spaces', 'Courtyard studio plan', 'All desks oriented toward the planted central lightwell.', 800, 620, '#faf9f5', `
      <rect x="110" y="84" width="580" height="452" fill="none" stroke="#1e1e1c" stroke-width="5"/>
      <rect x="296" y="186" width="208" height="248" fill="#e6f0e8" stroke="#1e1e1c" stroke-width="2"/>
      <circle cx="372" cy="288" r="36" fill="#4f7a5c" opacity="0.8"/>
      <circle cx="436" cy="346" r="26" fill="#6c9477" opacity="0.8"/>
      <rect x="136" y="136" width="124" height="58" fill="#e8e4da"/>
      <rect x="136" y="230" width="124" height="58" fill="#e8e4da"/>
      <rect x="540" y="136" width="124" height="184" fill="#e8e4da"/>
      <text x="400" y="578" text-anchor="middle" font-family="${MONO}" font-size="14" fill="#6d6b64">SCALE 1:100 · COURTYARD LIGHTWELL</text>
    `),
    item('spc-joinery', 'spaces', 'Flush timber shelving', 'Zero visible brackets; shadow gap aligns with door lintel.', 800, 620, '#f3eee4', `
      <rect x="88" y="92" width="624" height="436" fill="#e7dfd0"/>
      <rect x="88" y="176" width="624" height="18" fill="#8b6542"/>
      <rect x="88" y="308" width="624" height="18" fill="#8b6542"/>
      <rect x="88" y="440" width="624" height="18" fill="#8b6542"/>
      <rect x="148" y="118" width="26" height="58" fill="#2d3a3a"/>
      <rect x="180" y="128" width="22" height="48" fill="#b85234"/>
      <rect x="520" y="242" width="110" height="66" fill="#3a434d"/>
    `),
    item('spc-stone', 'spaces', 'Steps & proportion section', 'Broad low treads invite pausing rather than rushing.', 800, 620, '#202428', `
      <polygon points="80,490 80,420 210,420 210,350 350,350 350,280 490,280 490,210 720,210 720,490" fill="#d4cfc4"/>
      <text x="80" y="136" font-family="${SANS}" font-size="30" font-weight="600" fill="#f3f2ed">Section BB · Entry steps</text>
      <text x="80" y="172" font-family="${MONO}" font-size="15" fill="#9da3ab">140MM RISE / 420MM GOING · HONED LIMESTONE</text>
    `),
  ],

  film: [
    item('flm-wide', 'film', '2.39:1 wide framing study', 'Tiny subject anchored on the lower right third against twilight sky.', 800, 560, '#0d0e12', `
      <rect x="40" y="114" width="720" height="302" fill="#263248"/>
      <rect x="40" y="328" width="720" height="88" fill="#141821"/>
      <circle cx="566" cy="306" r="14" fill="#f2b866"/>
      <rect x="558" y="320" width="16" height="36" fill="#111319"/>
      <text x="40" y="472" font-family="${MONO}" font-size="14" fill="#8b909e">SCENE 14 · 35MM ANAMORPHIC · HOLD 6 SECONDS</text>
    `),
    item('flm-script', 'film', 'Three-act colour script', 'Shift from cool daylight blue to warm tungsten amber at the turn.', 800, 560, '#121316', `
      <rect x="56" y="112" width="108" height="280" fill="#324a63"/>
      <rect x="172" y="112" width="108" height="280" fill="#4f6d82"/>
      <rect x="288" y="112" width="108" height="280" fill="#8b9da8"/>
      <rect x="404" y="112" width="108" height="280" fill="#d9a55b"/>
      <rect x="520" y="112" width="108" height="280" fill="#c25932"/>
      <rect x="636" y="112" width="108" height="280" fill="#1e242b"/>
      <text x="56" y="452" font-family="${MONO}" font-size="14" fill="#9ea3b0">ACT I — COOL</text>
      <text x="404" y="452" font-family="${MONO}" font-size="14" fill="#e6a253">TURN — TUNGSTEN</text>
      <text x="744" y="452" text-anchor="end" font-family="${MONO}" font-size="14" fill="#9ea3b0">NIGHT</text>
    `),
    item('flm-title', 'film', 'Title card over quiet still', 'Lowercase serif centered with generous air and no fade-up gimmicks.', 800, 560, '#15181c', `
      <rect x="40" y="88" width="720" height="384" fill="#202a2e"/>
      <text x="400" y="294" text-anchor="middle" font-family="${SERIF}" font-style="italic" font-size="60" fill="#f5f2e9">after the rain</text>
      <text x="400" y="344" text-anchor="middle" font-family="${MONO}" font-size="13" letter-spacing="3" fill="#b4bdb8">A SHORT FILM · 08:42</text>
    `),
    item('flm-rhythm', 'film', 'Cut pacing & hold rhythm', 'Long wide shots broken by two tight 12-frame inserts.', 800, 560, '#faf9f6', `
      <text x="64" y="122" font-family="${SANS}" font-size="28" font-weight="600" fill="#141413">Opening sequence timing</text>
      <rect x="64" y="182" width="290" height="72" rx="6" fill="#4338ca"/>
      <rect x="366" y="182" width="46" height="72" rx="6" fill="#e11d48"/>
      <rect x="424" y="182" width="46" height="72" rx="6" fill="#e11d48"/>
      <rect x="482" y="182" width="254" height="72" rx="6" fill="#1e293b"/>
      <text x="80" y="226" font-family="${MONO}" font-size="15" fill="#ffffff">WIDE · 7.5s</text>
      <text x="500" y="226" font-family="${MONO}" font-size="15" fill="#ffffff">HOLD · 6.2s</text>
      <line x1="64" y1="322" x2="736" y2="322" stroke="#dfded8" stroke-width="1.5"/>
      <text x="64" y="378" font-family="${SERIF}" font-style="italic" font-size="25" fill="#3a3935">Let the room sound lead the cut by half a second.</text>
    `),
    item('flm-silhouette', 'film', 'Doorway backlight study', 'Warm practical interior framed inside deep cool exterior.', 800, 560, '#10141c', `
      <rect x="40" y="88" width="720" height="384" fill="#18202c"/>
      <rect x="320" y="148" width="160" height="324" fill="#f0b65b"/>
      <circle cx="400" cy="276" r="24" fill="#18202c"/>
      <rect x="372" y="302" width="56" height="170" rx="18" fill="#18202c"/>
    `),
    item('flm-board', 'film', 'Three-frame storyboard beat', 'Simple tonal thumbnails establish staging before lighting.', 800, 560, '#f2f1ec', `
      <rect x="56" y="144" width="214" height="148" fill="#1f2429"/>
      <circle cx="163" cy="218" r="28" fill="#d9cbb0"/>
      <rect x="293" y="144" width="214" height="148" fill="#2c363f"/>
      <circle cx="380" cy="218" r="52" fill="#e8c07d"/>
      <rect x="530" y="144" width="214" height="148" fill="#16191d"/>
      <rect x="530" y="242" width="214" height="50" fill="#4338ca"/>
      <text x="56" y="330" font-family="${MONO}" font-size="14" fill="#525049">01 ESTABLISH</text>
      <text x="293" y="330" font-family="${MONO}" font-size="14" fill="#525049">02 TURN</text>
      <text x="530" y="330" font-family="${MONO}" font-size="14" fill="#525049">03 EXIT</text>
      <text x="56" y="420" font-family="${SERIF}" font-style="italic" font-size="24" fill="#1b1a17">Camera stays locked; only the figure crosses the light.</text>
    `),
  ],
};

/** Craft-matched starter works for onboarding: six references tailored to what the person makes. */
export function startersFor(craft: string | null | undefined): StarterWork[] {
  if (craft && craft in BY_CRAFT) return BY_CRAFT[craft as CraftID];
  return [
    BY_CRAFT.interfaces[0],
    BY_CRAFT.posters[0],
    BY_CRAFT.type[0],
    BY_CRAFT.brand[0],
    BY_CRAFT.garden[0],
    BY_CRAFT.spaces[0],
  ];
}

export const ALL_CRAFTS = Object.keys(BY_CRAFT) as CraftID[];

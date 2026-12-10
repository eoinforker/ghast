// How a person's standards look, wherever they are read: in the app (the
// Standards view puts this in a <style>), on the page a project's standards
// are published as (service/src/standards.ts), and in the printable page they
// are exported as. One sheet, so all three are the same page.
//
// It is written only in the system's tokens (docs/BRAND.md, "The system"),
// which the app, the web app and the public pages all define: --display for
// what Ghast says large, --argue for statements, --serif in italic for the
// person's own words and nothing else, --sans for the interface, --mono for
// dates and hex values only. Hairlines, not boxes; two radii (--r and round);
// no shadow at all, because nothing here floats. Captures keep square corners.
// Calm and editorial: a document, not a dashboard.

export const STANDARDS_CSS = `
.std{max-width:1160px;margin:0 auto;padding:48px clamp(18px,4.2vw,52px) 148px;color:var(--ink);font:400 15px/1.55 var(--sans);text-align:left}
.std *{box-sizing:border-box}
.std a{color:inherit;text-decoration:none}
.std h1,.std h2,.std h3,.std p,.std ol,.std ul,.std figure,.std blockquote{margin:0;padding:0}
.std ol,.std ul{list-style:none}

/* Specimen Cover Band */
.std-head{display:grid;gap:20px;padding:12px 0 44px}
.std-head h1{font:700 clamp(54px,8.6vw,124px)/.90 var(--display);letter-spacing:-.052em;overflow-wrap:anywhere;text-wrap:balance}
.std-by{font:400 13.5px/1.4 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink3);letter-spacing:-.01em}
.std-strip{display:flex;height:clamp(34px,4vw,52px);margin:8px 0 4px;border-radius:var(--r);overflow:hidden;box-shadow:inset 0 0 0 1px var(--line)}
.std-strip span{flex-basis:0;min-width:20px}
.std-lede{max-width:36ch;font:400 clamp(21px,2.4vw,30px)/1.28 var(--argue);letter-spacing:-.006em;color:var(--ink2);text-wrap:pretty}
.std-lede.said{font:italic 400 clamp(22px,2.5vw,31px)/1.28 var(--serif);color:var(--ink)}
.std-made{font:400 13px/1.55 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink3);max-width:74ch;letter-spacing:-.01em}
.std-made b{font-weight:500;color:var(--ink2)}
.std-toc{display:flex;flex-wrap:wrap;gap:6px 8px;margin-top:6px}
.std-toc a{display:inline-flex;gap:7px;align-items:baseline;height:30px;padding:0 13px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:500 13px/30px var(--sans);color:var(--ink2);transition:color var(--t-quick) var(--ease),background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.std-toc a:hover{color:var(--ink);background:color-mix(in srgb,var(--ink) 7%,var(--paper))}}
.std-toc a span{font:500 12px/1 var(--mono);color:var(--ink3);font-variant-numeric:tabular-nums}
.std-next{display:flex;gap:10px;align-items:baseline;padding:14px 0 0;font:400 14.5px/1.5 var(--sans);color:var(--ink2)}
.std-next::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--accent);transform:translateY(-1px)}

/* Swiss Two-Column Manual Sections */
.std-sec{display:grid;grid-template-columns:minmax(0,256px) minmax(0,1fr);gap:24px clamp(32px,5vw,72px);padding:68px 0 28px;scroll-margin-top:68px}
.std-sec>div{min-width:0}
.std-sec-h{display:grid;gap:10px;align-content:start;align-self:start;position:sticky;top:76px}
.std-sec-h h2{font:650 clamp(26px,2.5vw,32px)/1.02 var(--display);letter-spacing:-.035em}
.std-sec-h p{font:400 13.5px/1.55 var(--sans);color:var(--ink3);max-width:26ch;text-wrap:pretty}
.std-none{font:400 15px/1.55 var(--sans);color:var(--ink2);max-width:52ch}

/* Numbered Principles */
.std-ps{display:grid;gap:8px}
.std-p{display:grid;grid-template-columns:36px minmax(0,1fr);gap:6px 16px;padding:0 0 48px}
.std-pn{font:500 13.5px/2.3 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink3)}
.std-p.pinned .std-pn{color:var(--g-deep)}
.std-pb{display:grid;gap:9px;min-width:0}
.std-pt{font:italic 400 clamp(24px,2.6vw,32px)/1.22 var(--serif);letter-spacing:-.004em;text-wrap:pretty;overflow-wrap:anywhere}
.std-pt.ghast{font:400 clamp(24px,2.6vw,32px)/1.22 var(--argue)}
.std-p.struck .std-pt{color:var(--ink3);text-decoration:line-through;text-decoration-thickness:1px}
.std-basis{font:400 12.5px/1.5 var(--sans);color:var(--ink3)}

/* Exhibition Citations */
.std-cites{display:grid;gap:14px;margin-top:10px}
.std-cite{display:grid;grid-template-columns:60px minmax(0,1fr);gap:14px;align-items:start}
.std-thumb{display:grid;place-items:center;width:60px;height:60px;overflow:hidden;background:var(--raised);box-shadow:0 0 0 1px var(--line)}
.std-thumb img{display:block;width:100%;height:100%;object-fit:cover}
.std-thumb span{font:400 34px/1 var(--argue);color:var(--ink3);transform:translateY(6px)}
.std-ct{display:grid;gap:3px;min-width:0}
.std-ct small{display:flex;gap:8px;flex-wrap:wrap;align-items:baseline;font:400 12.5px/1.45 var(--sans);color:var(--ink3)}
.std-ct small b{font-weight:500;color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.std-ct i{font:italic 400 17px/1.36 var(--serif);color:var(--ink);overflow-wrap:anywhere}
.std-date{font:400 12px/1.5 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink3);white-space:nowrap}

/* Full-Bleed Architectural Colour Swatch Plates */
.std-sws{display:grid;grid-template-columns:repeat(auto-fill,minmax(204px,1fr));gap:24px 20px}
.std-sw{display:grid;gap:8px;align-content:start;min-width:0;padding:10px 10px 18px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line)}
.std-sw>:not(.std-chip){margin-left:6px;margin-right:6px}
.std-chip{display:block;width:100%;aspect-ratio:5/4;min-height:132px;margin-bottom:6px;border-radius:var(--r);box-shadow:inset 0 0 0 1px var(--line)}
.std-hex{font:500 14px/1.3 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink);user-select:all}
.std-sw-spec{display:grid;gap:2px;font:400 11.5px/1.4 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink3);user-select:all}
.std-sw .std-from{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
.std-sw .std-thumb{width:36px;height:36px}
.std-sw small{font:400 12.5px/1.45 var(--sans);color:var(--ink3)}
.std-sw-head{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
.std-sw-head b{font:600 15px/1.25 var(--display);letter-spacing:-.015em;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.std-contrast{display:inline-flex;align-items:center;justify-self:start;padding:3px 9px;border-radius:999px;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--g-deep);font:500 11.5px/1.25 var(--mono);font-variant-numeric:tabular-nums}
.std-contrast.fail{background:color-mix(in srgb,var(--danger) 12%,transparent);color:var(--danger)}

/* Type Specimen Ladder & Named Typefaces */
.std-scale{display:grid;gap:20px;margin-bottom:36px}
.std-scale-row{display:grid;gap:14px;padding:24px 26px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line)}
.std-scale-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.std-scale-meta b{font:600 15px/1.2 var(--display);letter-spacing:-.015em;color:var(--ink)}
.std-scale-meta small{font:400 12px/1.2 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink3)}
.std-specimen{font-size:clamp(26px,3vw,40px);line-height:1.15;letter-spacing:-.02em;color:var(--ink);overflow-wrap:anywhere;text-wrap:balance}
.std-glyphs{font:400 13px/1.5 var(--mono);color:var(--ink3);letter-spacing:.04em;overflow-wrap:anywhere}
.std-faces{display:grid;gap:12px}
.std-face{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,2fr);gap:14px 36px;padding:22px 24px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line)}
.std-face-n{display:grid;gap:6px;align-content:start}
.std-face-n b{font:600 clamp(30px,3.4vw,46px)/.98 var(--display);letter-spacing:-.038em;overflow-wrap:anywhere}
.std-face-n span{font:400 12.5px/1.4 var(--mono);color:var(--ink3)}
.std-face.not .std-face-n b{color:var(--ink3);text-decoration:line-through;text-decoration-thickness:1px}

/* Decisions (Chosen) & Dead Ends (Dropped) */
.std-rows{display:grid;gap:16px}
.std-row{position:relative;display:grid;grid-template-columns:96px minmax(0,1fr);gap:6px 24px;padding:20px 22px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line)}
.std-row::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--accent)}
.std-rb{display:grid;gap:7px;min-width:0}
.std-row h3{font:400 22px/1.24 var(--argue);letter-spacing:-.005em;overflow-wrap:anywhere}
.std-row.dead::before{background:var(--edge)}
.std-row.dead h3{color:var(--ink3);text-decoration:line-through;text-decoration-thickness:1px}
.std-why{font:italic 400 18px/1.4 var(--serif);overflow-wrap:anywhere}
.std-alt{font:400 13.5px/1.5 var(--sans);color:var(--ink2)}
.std-alt i{font:italic 400 15.5px/1.4 var(--serif);color:var(--ink)}
.std-tag{justify-self:start;font:500 11.5px/1.3 var(--sans);padding:3px 9px;border-radius:999px;background:var(--mark);color:var(--mark-ink)}
.std-kind{font:400 12px/1.4 var(--mono);color:var(--ink3)}
.std-row .std-from{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.std-row .std-thumb{width:46px;height:46px}

/* Cover Metadata Pills */
.std-cover-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.std-cover-client{font:600 13.5px/1 var(--display);letter-spacing:-.01em;color:var(--ink)}
.std-cover-ver{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:500 11.5px/1 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink2)}
.std-cover-app,.std-role{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:500 11.5px/1 var(--sans);color:var(--ink2)}
.std-cover-app.app-approved{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--g-deep)}

/* Brand Voice */
.std-voice{display:grid;gap:22px}
.std-voice-sum{font:italic 400 clamp(21px,2.3vw,27px)/1.32 var(--serif);color:var(--ink);max-width:46ch}
.std-traits{display:flex;flex-wrap:wrap;gap:8px}
.std-traits li{padding:6px 13px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:500 13px/1 var(--sans);color:var(--ink)}
.std-voice-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
.std-voice-cols h3{font:600 13px/1.2 var(--sans);color:var(--ink2);margin-bottom:10px}
.std-voice-cols ul{display:grid;gap:10px}
.std-do,.std-dont{padding:12px 14px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:400 14.5px/1.48 var(--sans);color:var(--ink)}
.std-do{border-left:3px solid var(--accent)}
.std-dont{border-left:3px solid var(--danger);color:var(--ink2)}

/* Visual Do / Don't Comparison Grid */
.std-pairs{display:grid;gap:32px}
.std-pair{display:grid;gap:14px}
.std-pair h3{font:600 17px/1.25 var(--display);letter-spacing:-.02em;color:var(--ink)}
.std-pair-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.std-pair-card{display:grid;gap:12px;align-content:start;padding:18px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line)}
.std-pair-card.do{border-left:3px solid var(--accent)}
.std-pair-card.dont{border-left:3px solid var(--edge)}
.std-pair-card img{display:block;width:100%;max-height:240px;object-fit:cover;box-shadow:0 0 0 1px var(--line)}
.std-pair-card p{font:400 14.5px/1.48 var(--sans);color:var(--ink)}
.std-pair-card.dont p{color:var(--ink2)}
.std-badge{justify-self:start;padding:3px 10px;border-radius:999px;font:600 11.5px/1 var(--sans)}
.std-badge.do{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--g-deep)}
.std-badge.dont{background:color-mix(in srgb,var(--danger) 12%,transparent);color:var(--danger)}

/* Logo & Clearspace Specimen Plates */
.std-logos{display:grid;grid-template-columns:repeat(auto-fill,minmax(256px,1fr));gap:24px}
.std-logo{display:grid;gap:12px;align-content:start}
.std-logo-box{padding:28px;border-radius:var(--r);box-shadow:inset 0 0 0 1px var(--line);display:grid;place-items:center;min-height:192px}
.std-logo-box.bg-light{background:#ffffff;color:#121212}
.std-logo-box.bg-dark{background:#121212;color:#f5f5f2}
.std-logo-box.bg-any{background:var(--raised);color:var(--ink)}
.std-logo-clear{padding:20px 26px;border:1px dashed var(--edge);border-radius:var(--r);display:grid;place-items:center}
.std-logo-clear img{display:block;max-width:156px;max-height:92px;object-fit:contain}
.std-logo-clear span{font:600 17px/1.2 var(--display);letter-spacing:-.02em}
.std-logo-meta{display:grid;gap:4px}
.std-logo-meta b{font:600 15px/1.25 var(--display);letter-spacing:-.015em;color:var(--ink)}
.std-logo-meta small{font:400 12px/1.4 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink3)}
.std-logo-meta p{font:400 13.5px/1.45 var(--sans);color:var(--ink2)}

/* Colophon Footer */
.std-foot{display:grid;gap:8px;padding-top:64px;max-width:70ch;font:400 13.5px/1.55 var(--sans);color:var(--ink3)}
.std-foot b{font-weight:500;color:var(--ink)}

@media (max-width:760px){
.std{padding:28px 18px 120px}
.std-head{gap:16px;padding:8px 0 24px}
.std-sec{grid-template-columns:minmax(0,1fr);gap:18px;padding:44px 0 12px}
.std-sec-h{position:static}
.std-sec-h h2{font-size:26px}
.std-p{grid-template-columns:28px minmax(0,1fr);gap:4px 10px;padding:0 0 36px}
.std-cite{grid-template-columns:48px minmax(0,1fr);gap:12px}
.std-cite .std-thumb{width:48px;height:48px}
.std-face{grid-template-columns:minmax(0,1fr);gap:12px;padding:18px}
.std-row{grid-template-columns:minmax(0,1fr);gap:4px;padding:16px 18px}
.std-sws{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 12px}
.std-chip{min-height:104px}
.std-scale-row{padding:18px}
.std-voice-cols,.std-pair-grid{grid-template-columns:minmax(0,1fr)}
}
@media print{
@page{margin:16mm 14mm}
.std{max-width:none;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.std-head{break-after:avoid-page;padding:0 0 28px}
.std-sec{grid-template-columns:minmax(0,190px) minmax(0,1fr);gap:18px 32px;padding:28px 0}
.std-sec-h{position:static;break-after:avoid}
.std-p,.std-row,.std-face,.std-sw,.std-scale-row,.std-pair,.std-logo,.std-voice,.std-cite{break-inside:avoid}
.std-toc,.std-out,.std-add,.std-acts,.std-never,.std-brand-edit,.std-tools,.std-link{display:none}
}
`;

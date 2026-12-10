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
.std{max-width:1120px;margin:0 auto;padding:44px clamp(18px,4vw,48px) 140px;color:var(--ink);font:400 15px/1.55 var(--sans);text-align:left}
.std *{box-sizing:border-box}
.std a{color:inherit;text-decoration:none}
.std h1,.std h2,.std h3,.std p,.std ol,.std ul,.std figure,.std blockquote{margin:0;padding:0}
.std ol,.std ul{list-style:none}
.std-head{display:grid;gap:18px;padding-bottom:28px}
.std-head h1{font:700 clamp(52px,8.4vw,120px)/.92 var(--display);letter-spacing:-.05em;overflow-wrap:anywhere;text-wrap:balance}
.std-by{font:400 14px/1.4 var(--sans);color:var(--ink2)}
.std-strip{display:flex;height:clamp(28px,3.4vw,44px);margin:6px 0 2px;border-radius:var(--r);overflow:hidden;box-shadow:inset 0 0 0 1px var(--line)}
.std-strip span{flex-basis:0;min-width:18px}
.std-lede{max-width:34ch;font:400 clamp(21px,2.3vw,28px)/1.28 var(--argue);letter-spacing:-.005em;color:var(--ink2);text-wrap:pretty}
.std-lede.said{font:italic 400 clamp(21px,2.3vw,28px)/1.28 var(--serif);color:var(--ink)}
.std-made{font:400 13.5px/1.5 var(--sans);color:var(--ink3);max-width:72ch}
.std-made b{font-weight:500;color:var(--ink2)}
.std-toc{display:flex;flex-wrap:wrap;gap:4px 22px;margin-top:2px}
.std-toc a{display:inline-flex;gap:7px;align-items:baseline;font:500 14px/1.6 var(--sans);color:var(--ink2)}
@media(hover:hover) and (pointer:fine){.std-toc a:hover{color:var(--ink)}}
.std-toc a span{font:500 13px/1 var(--display);color:var(--ink3)}
.std-next{display:flex;gap:10px;align-items:baseline;padding:14px 0 0;font:400 14.5px/1.5 var(--sans);color:var(--ink2)}
.std-next::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--accent);transform:translateY(-1px)}
.std-sec{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,3fr);gap:20px 56px;padding:64px 0 24px;scroll-margin-top:64px}
.std-sec-h{display:grid;gap:8px;align-content:start;align-self:start;position:sticky;top:72px}
.std-sec-h h2{font:650 30px/1.04 var(--display);letter-spacing:-.032em}
.std-sec-h p{font:400 13.5px/1.5 var(--sans);color:var(--ink2);max-width:30ch}
.std-none{font:400 15px/1.5 var(--sans);color:var(--ink2);max-width:52ch}
.std-ps{display:grid}
.std-p{display:grid;grid-template-columns:34px minmax(0,1fr);gap:6px 14px;padding:0 0 52px}
.std-pn{font:500 15px/2 var(--display);color:var(--ink3)}
.std-p.pinned .std-pn{color:var(--g-deep)}
.std-pb{display:grid;gap:8px;min-width:0}
.std-pt{font:italic 400 clamp(23px,2.6vw,31px)/1.2 var(--serif);letter-spacing:-.004em;text-wrap:pretty;overflow-wrap:anywhere}
.std-pt.ghast{font:400 clamp(23px,2.6vw,31px)/1.2 var(--argue)}
.std-p.struck .std-pt{color:var(--ink3);text-decoration:line-through;text-decoration-thickness:1px}
.std-basis{font:400 12.5px/1.5 var(--sans);color:var(--ink3)}
.std-cites{display:grid;gap:12px;margin-top:8px}
.std-cite{display:grid;grid-template-columns:56px minmax(0,1fr);gap:14px;align-items:start}
.std-thumb{display:grid;place-items:center;width:56px;height:56px;overflow:hidden;background:var(--raised);box-shadow:0 0 0 1px var(--line)}
.std-thumb img{display:block;width:100%;height:100%;object-fit:cover}
.std-thumb span{font:400 34px/1 var(--argue);color:var(--ink3);transform:translateY(6px)}
.std-ct{display:grid;gap:2px;min-width:0}
.std-ct small{display:flex;gap:8px;flex-wrap:wrap;align-items:baseline;font:400 12.5px/1.45 var(--sans);color:var(--ink3)}
.std-ct small b{font-weight:500;color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.std-ct i{font:italic 400 17px/1.35 var(--serif);color:var(--ink);overflow-wrap:anywhere}
.std-date{font:400 12px/1.5 var(--mono);color:var(--ink3);white-space:nowrap}
.std-sws{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:32px 22px}
.std-sw{display:grid;gap:10px;align-content:start;min-width:0}
.std-chip{display:block;aspect-ratio:4/3;border-radius:var(--r);box-shadow:inset 0 0 0 1px var(--line)}
.std-hex{font:400 13.5px/1.3 var(--mono);color:var(--ink)}
.std-sw .std-from{display:flex;gap:6px;flex-wrap:wrap}
.std-sw .std-thumb{width:34px;height:34px}
.std-sw small{font:400 12.5px/1.4 var(--sans);color:var(--ink3)}
.std-faces{display:grid}
.std-face{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,2fr);gap:12px 32px;padding:0 0 44px}
.std-face-n{display:grid;gap:6px;align-content:start}
.std-face-n b{font:600 clamp(30px,3.4vw,46px)/1 var(--display);letter-spacing:-.035em;overflow-wrap:anywhere}
.std-face-n span{font:400 12.5px/1.4 var(--sans);color:var(--ink3)}
.std-face.not .std-face-n b{color:var(--ink3);text-decoration:line-through;text-decoration-thickness:1px}
.std-rows{display:grid}
.std-row{display:grid;grid-template-columns:96px minmax(0,1fr);gap:4px 22px;padding:0 0 36px}
.std-rb{display:grid;gap:6px;min-width:0}
.std-row h3{font:400 22px/1.25 var(--argue);letter-spacing:-.004em;overflow-wrap:anywhere}
.std-row.dead h3{color:var(--ink2);text-decoration:line-through;text-decoration-thickness:1px}
.std-why{font:italic 400 18px/1.4 var(--serif);overflow-wrap:anywhere}
.std-alt{font:400 13.5px/1.5 var(--sans);color:var(--ink2)}
.std-alt i{font:italic 400 15.5px/1.4 var(--serif);color:var(--ink)}
.std-tag{justify-self:start;font:500 11.5px/1.3 var(--sans);padding:2px 8px;border-radius:999px;background:var(--mark);color:var(--mark-ink)}
.std-kind{font:400 12.5px/1.4 var(--sans);color:var(--ink3)}
.std-row .std-from{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.std-row .std-thumb{width:44px;height:44px}
.std-foot{display:grid;gap:8px;padding-top:56px;max-width:70ch;font:400 13.5px/1.55 var(--sans);color:var(--ink3)}
.std-foot b{font-weight:500;color:var(--ink)}
.std-cover-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.std-cover-client{font:500 13px/1 var(--sans);color:var(--ink2)}
.std-cover-ver,.std-cover-app,.std-role{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:500 11.5px/1 var(--sans);color:var(--ink2)}
.std-cover-app.app-approved{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--g-deep)}
.std-sw-head{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
.std-sw-head b{font:600 14.5px/1.25 var(--sans);color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.std-contrast{font:500 11.5px/1.3 var(--sans);color:var(--ink2)}
.std-scale{display:grid;gap:28px;margin-bottom:32px}
.std-scale-row{display:grid;gap:8px;padding:18px 20px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line)}
.std-scale-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.std-scale-meta b{font:600 15px/1.2 var(--sans);color:var(--ink)}
.std-scale-meta small{font:400 12.5px/1.2 var(--sans);color:var(--ink3)}
.std-specimen{font-size:clamp(22px,2.4vw,30px);line-height:1.22;color:var(--ink);overflow-wrap:anywhere}
.std-voice{display:grid;gap:20px}
.std-voice-sum{font:italic 400 clamp(20px,2.2vw,26px)/1.3 var(--serif);color:var(--ink);max-width:46ch}
.std-traits{display:flex;flex-wrap:wrap;gap:8px}
.std-traits li{padding:6px 12px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:500 13px/1 var(--sans);color:var(--ink)}
.std-voice-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
.std-voice-cols h3{font:600 13px/1.2 var(--sans);color:var(--ink2);margin-bottom:10px}
.std-voice-cols ul{display:grid;gap:8px}
.std-do,.std-dont{padding:10px 12px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:400 14px/1.45 var(--sans);color:var(--ink)}
.std-do{border-left:3px solid var(--accent)}
.std-dont{border-left:3px solid var(--danger)}
.std-pairs{display:grid;gap:28px}
.std-pair{display:grid;gap:12px}
.std-pair h3{font:600 16px/1.25 var(--sans);color:var(--ink)}
.std-pair-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.std-pair-card{display:grid;gap:10px;align-content:start;padding:14px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line)}
.std-pair-card img{display:block;width:100%;max-height:220px;object-fit:cover;box-shadow:0 0 0 1px var(--line)}
.std-pair-card p{font:400 14px/1.45 var(--sans);color:var(--ink)}
.std-badge{justify-self:start;padding:3px 9px;border-radius:999px;font:600 11.5px/1 var(--sans)}
.std-badge.do{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--g-deep)}
.std-badge.dont{background:color-mix(in srgb,var(--danger) 14%,transparent);color:var(--danger)}
.std-logos{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:24px}
.std-logo{display:grid;gap:10px;align-content:start}
.std-logo-box{padding:22px;border-radius:var(--r);box-shadow:inset 0 0 0 1px var(--line);display:grid;place-items:center;min-height:152px}
.std-logo-box.bg-light{background:#ffffff;color:#121212}
.std-logo-box.bg-dark{background:#121212;color:#f5f5f2}
.std-logo-box.bg-any{background:var(--raised);color:var(--ink)}
.std-logo-clear{padding:16px 20px;border:1px dashed var(--edge);border-radius:var(--r);display:grid;place-items:center}
.std-logo-clear img{display:block;max-width:140px;max-height:84px;object-fit:contain}
.std-logo-clear span{font:600 16px/1.2 var(--display)}
.std-logo-meta{display:grid;gap:4px}
.std-logo-meta b{font:600 14.5px/1.25 var(--sans);color:var(--ink)}
.std-logo-meta small{font:400 12.5px/1.35 var(--sans);color:var(--ink3)}
.std-logo-meta p{font:400 13.5px/1.45 var(--sans);color:var(--ink2)}
@media (max-width:720px){
.std{padding:28px 18px 140px}
.std-head{gap:14px;padding-bottom:12px}
.std-sec{grid-template-columns:minmax(0,1fr);gap:16px;padding:44px 0 8px}
.std-sec-h{position:static}
.std-sec-h h2{font-size:26px}
.std-p{grid-template-columns:24px minmax(0,1fr);gap:4px 10px;padding:0 0 36px}
.std-cite{grid-template-columns:48px minmax(0,1fr);gap:12px}
.std-cite .std-thumb{width:48px;height:48px}
.std-face{grid-template-columns:minmax(0,1fr);gap:10px}
.std-row{grid-template-columns:minmax(0,1fr);gap:2px}
.std-sws{grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 14px}
.std-voice-cols,.std-pair-grid{grid-template-columns:minmax(0,1fr)}
}
@media print{
.std{max-width:none;padding:0}
.std-head{break-after:avoid-page;padding-bottom:32px}
.std-sec{break-inside:avoid-page;padding:28px 0}
.std-sec-h{position:static}
.std-p,.std-row,.std-face,.std-sw,.std-scale-row,.std-pair,.std-logo{break-inside:avoid}
.std-toc,.std-out,.std-add,.std-acts,.std-never,.std-brand-edit{display:none}
}
`;

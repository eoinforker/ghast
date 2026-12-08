// Serves the Ghast website from KV: one key per file, keyed by its path.
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', woff2: 'font/woff2', mp4: 'video/mp4', webm: 'video/webm', txt: 'text/plain; charset=utf-8', xml: 'application/xml', md: 'text/plain; charset=utf-8', mjs: 'text/javascript; charset=utf-8' };
const VERSION = '20261208d';
const typeOf = k => TYPES[(k.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    let path = decodeURIComponent(url.pathname);
    if (path.includes('..')) return new Response('Bad request', { status: 400 });
    const tries = path.endsWith('/') ? [path + 'index.html'] : [path, path + '/index.html', path + '.html'];
    for (const k of tries) {
      const body = await env.SITE.get(k, 'arrayBuffer');
      if (body) {
        if (k.endsWith('/index.html') && !path.endsWith('/') && k !== path) return Response.redirect(url.origin + path + '/' + url.search, 308);
        // Pages, styles and scripts are checked every time, so a page never meets an older stylesheet;
        // pictures, films and fonts keep a day.
        const fresh = /\.(html|css|js|mjs|json|webmanifest|xml|txt|md)$/.test(k);
        let out = body;
        // Pages ask for their styles, scripts, pictures and films by a versioned address, so a copy a browser
        // kept from an earlier visit (pictures keep a day) is never shown on a newer page.
        if (k.endsWith('.html')) out = new TextDecoder().decode(body).replace(/(\/(?:assets\/(?:site|home)\.(?:css|js)|shots\/[\w-]+\.webp|photos\/(?:guests\/)?[\w-]+\.(?:webp|jpg|mp4)|film\/[\w-]+\.(?:webp|mp4)))(?=["'\s,])/g, `$1?v=${VERSION}`);
        return new Response(req.method === 'HEAD' ? null : out, { headers: {
          'content-type': typeOf(k),
          'cache-control': fresh ? 'no-cache' : 'public, max-age=86400',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'strict-origin-when-cross-origin',
        } });
      }
    }
    const nf = await env.SITE.get('/404.html', 'arrayBuffer');
    return new Response(nf, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  },
};

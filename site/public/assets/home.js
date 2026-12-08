// Ghast, the home page's motion (site/STANDARD.md). Slow opacity reveals, a little drift tied to the scroll,
// a grey line that settles into ink as it is read, a why typed once, and a search that types a reason.
// Nothing moves before you scroll, and nothing moves at all for people who ask for less: the page is whole without it.
(function () {
  var doc = document, root = doc.documentElement, win = window;
  var calm = win.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  if (calm && calm.matches) return;
  root.classList.add('motion');
  var $$ = function (s) { return Array.prototype.slice.call(doc.querySelectorAll(s)); };
  var vh = function () { return win.innerHeight || root.clientHeight; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  // Reveals: what is on screen at load is simply there; the rest comes up in place as it is reached.
  var rs = $$('[data-r]');
  rs.forEach(function (el) { if (el.getBoundingClientRect().top < vh() * 0.92) el.classList.add('in', 'now'); });
  if ('IntersectionObserver' in win) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -14% 0px' });
    rs.forEach(function (el) { if (!el.classList.contains('in')) io.observe(el); });
  } else rs.forEach(function (el) { el.classList.add('in'); });

  // Drift and settle, worked out once a frame while scrolling.
  var drifts = $$('[data-drift-x], [data-drift-y]'), settles = $$('[data-settle]'), queued = false;
  var frame = function () {
    queued = false;
    var h = vh();
    drifts.forEach(function (el) {
      var r = (el.closest('section') || el).getBoundingClientRect();
      if (r.bottom < -200 || r.top > h + 200) return;
      var p = clamp((r.top + r.height / 2 - h / 2) / (h / 2 + r.height / 2), -1, 1);
      var x = +(el.getAttribute('data-drift-x') || 0) * p, y = +(el.getAttribute('data-drift-y') || 0) * p;
      el.style.translate = x.toFixed(1) + 'px ' + y.toFixed(1) + 'px';
    });
    settles.forEach(function (el) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--p', clamp((h * 0.9 - r.top) / (h * 0.5), 0, 1).toFixed(3));
    });
  };
  var ask = function () { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  win.addEventListener('scroll', ask, { passive: true });
  win.addEventListener('resize', ask);
  frame();

  var seen = function (el, ratio, fn) {
    if (!('IntersectionObserver' in win)) return fn(true);
    new IntersectionObserver(function (es) { es.forEach(function (e) { fn(e.isIntersecting); }); }, { threshold: ratio }).observe(el);
  };
  var wait = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };

  // The why under the captures: typed once, in grey, then it settles into ink.
  $$('[data-type-why]').forEach(function (el) {
    var text = el.textContent, done = false;
    el.style.minHeight = el.offsetHeight + 'px';
    el.textContent = ''; el.classList.add('typing');
    seen(el, 0.6, function (on) {
      if (!on || done) return; done = true;
      var i = 0;
      (function step() {
        el.textContent = text.slice(0, ++i);
        if (i < text.length) setTimeout(step, 34 + Math.random() * 30);
        else setTimeout(function () { el.classList.add('typed'); el.classList.remove('typing'); }, 250);
      })();
    });
  });

  // The search: a reason is typed across the poster; when it changes, the poster goes to white and the match comes in.
  $$('[data-search]').forEach(function (box) {
    var imgs = Array.prototype.slice.call(box.querySelectorAll('img[data-for]')), field = box.querySelector('.s-q'), out = box.querySelector('[data-q]');
    var on = false, running = false, at = 0;
    var type = async function (q) { field.classList.add('typing'); for (var i = 1; i <= q.length; i++) { out.textContent = q.slice(0, i); await wait(80 + Math.random() * 50); } };
    var erase = async function () { var q = out.textContent; for (var i = q.length - 1; i >= 0; i--) { out.textContent = q.slice(0, i); await wait(18); } };
    var show = function (k) { imgs.forEach(function (im, j) { im.classList.toggle('on', j === k); }); };
    var loop = async function () {
      running = true;
      out.textContent = ''; await wait(500);
      while (on) {
        await type(imgs[at].getAttribute('data-for'));
        show(at);
        field.classList.remove('typing');
        await wait(2800);
        if (!on) break;
        field.classList.add('typing');
        show(-1);
        await erase(); await wait(260);
        at = (at + 1) % imgs.length;
      }
      field.classList.remove('typing');
      out.textContent = imgs[at].getAttribute('data-for'); show(at);
      running = false;
    };
    seen(box, 0.5, function (v) { on = v; if (v && !running) loop(); });
  });
})();

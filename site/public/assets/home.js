// Ghast, the home page's motion (site/STANDARD.md). Slow opacity reveals, a little drift tied to the scroll,
// a grey line that settles into ink as it is read, a why typed once, and a search that types a reason. Before any of
// it, the one thing that answers everybody: "why" in the headline shows a why when pointed at, focused or tapped.
// Nothing moves before you scroll, and nothing moves at all for people who ask for less: the page is whole without it.
(function () {
  var doc = document, root = doc.documentElement, win = window;
  var $$ = function (s) { return Array.prototype.slice.call(doc.querySelectorAll(s)); };

  // What it does: each tile opens a sheet in its own colour; the round button, Escape or a tap outside closes it.
  $$('[data-sheet]').forEach(function (b) {
    var sh = doc.getElementById(b.getAttribute('data-sheet'));
    if (!sh || !sh.showModal) return;
    b.addEventListener('click', function () { sh.showModal(); });
    sh.addEventListener('click', function (e) { if (e.target === sh) sh.close(); });
    sh.addEventListener('close', function () { b.focus(); });
  });

  // "why" in the headline: pointed at, focused or tapped, its block opens out and a why the example keeps comes up over
  // it. This is a state, not a movement, so it works for everyone; with motion on, CSS fades it. A tap or Enter keeps it
  // open; a tap elsewhere or Escape puts it away.
  $$('[data-why]').forEach(function (w) {
    var hero = w.closest('.s-hero'), note = doc.getElementById(w.getAttribute('aria-controls'));
    if (!hero || !note) return;
    var over = false, pinned = false;
    var place = function () {
      var h = hero.getBoundingClientRect(), r = w.getBoundingClientRect(), half = note.offsetWidth / 2, vw = root.clientWidth;
      var x = Math.max(16 + half, Math.min(vw - 16 - half, r.left + r.width / 2)) - h.left;
      // Over the word where there is room under the bar; on a phone, under the whole line, over the drawing set.
      var bar = doc.querySelector('.bar'), top = bar ? bar.getBoundingClientRect().bottom : 0;
      var below = r.top + r.height * 0.08 - note.offsetHeight - 12 < top + 8, h1 = w.closest('h1').getBoundingClientRect();
      note.classList.toggle('below', below);
      note.style.setProperty('--nx', x.toFixed(1) + 'px');
      note.style.setProperty('--ny', ((below ? h1.bottom : r.top + r.height * 0.08) - h.top).toFixed(1) + 'px');
    };
    var show = function () {
      var on = over || pinned || w.matches(':focus-visible');
      if (on) place();
      hero.classList.toggle('why-on', on);
      w.setAttribute('aria-expanded', on ? 'true' : 'false');
    };
    w.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { over = true; show(); } });
    w.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { over = false; show(); } });
    w.addEventListener('click', function () { pinned = !pinned; show(); });
    w.addEventListener('focus', function () { setTimeout(show, 0); });
    w.addEventListener('blur', function () { pinned = false; show(); });
    w.addEventListener('keydown', function (e) { if (e.key === 'Escape' && hero.classList.contains('why-on')) { pinned = over = false; hero.classList.remove('why-on'); w.setAttribute('aria-expanded', 'false'); } });
    doc.addEventListener('pointerdown', function (e) { if (pinned && e.target !== w) { pinned = false; show(); } });
    win.addEventListener('resize', function () { if (hero.classList.contains('why-on')) place(); });
  });

  var calm = win.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  if (calm && calm.matches) return;
  root.classList.add('motion');


  // Pause motion: holds the drift and the search still until it is pressed again.
  var paused = false, pause = doc.querySelector('[data-pause]');
  if (pause) {
    pause.hidden = false;
    pause.addEventListener('click', function () {
      paused = !paused; root.classList.toggle('paused', paused);
      pause.textContent = paused ? 'play motion' : 'pause motion';
      pause.setAttribute('aria-pressed', paused ? 'true' : 'false');
      if (!paused) { ask(); doc.dispatchEvent(new Event('ghast-play')); } else doc.dispatchEvent(new Event('ghast-pause'));
    });
  }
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
    if (paused) return;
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

  // The why under the captures: typed once, in grey, then it settles into ink. The whole line is laid out from the
  // start (the part still to come is there but clear), so it never reflows or clips, and the typing is worked out
  // from the clock: a throttled or backgrounded tab, or a reader who scrolls on, still ends with the whole line.
  $$('[data-type-why]').forEach(function (el) {
    var text = el.textContent, done = false, t0 = 0, per = 48, timer = 0;
    var shown = doc.createElement('span'), rest = doc.createElement('span');
    rest.className = 'why-rest'; el.textContent = ''; el.appendChild(shown); el.appendChild(rest);
    var put = function (n) { shown.textContent = text.slice(0, n); rest.textContent = text.slice(n); };
    put(0); el.classList.add('typing');
    var finish = function () {
      if (done === 2) return; done = 2; clearTimeout(timer); put(text.length);
      setTimeout(function () { el.classList.add('typed'); el.classList.remove('typing'); }, 250);
    };
    var step = function () {
      var n = Math.min(text.length, Math.floor((performance.now() - t0) / per) + 1);
      put(n); if (n < text.length) timer = setTimeout(step, per * (0.7 + Math.random() * 0.6)); else finish();
    };
    seen(el, 0.6, function (on) {
      if (on && !done) { done = 1; t0 = performance.now(); step(); }
      else if (!on && done === 1) finish();
    });
    doc.addEventListener('visibilitychange', function () { if (doc.hidden && done === 1) finish(); });
  });

  // The gallery: a slow loop that runs on its own (transform only), held while pointed at, focused, dragged or
  // paused, and moved by a finger, a drag or the arrow keys.
  $$('[data-loop]').forEach(function (box) {
    var track = box.querySelector('[data-track]'), items = Array.prototype.slice.call(track.children);
    items.forEach(function (li) { var c = li.cloneNode(true); c.setAttribute('aria-hidden', 'true'); Array.prototype.forEach.call(c.querySelectorAll('img'), function (im) { im.alt = ''; }); track.appendChild(c); });
    var W = 0, x = 0, last = 0, held = 0, hover = false, focus = false, drag = null, visible = false, nudge = 0;
    var measure = function () { W = track.scrollWidth / 2; };
    var put = function () { if (W) { while (x <= -W) x += W; while (x > 0) x -= W; } track.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)'; };
    var tick = function (t) {
      var dt = last ? Math.min(64, t - last) : 16; last = t;
      if (!drag) {
        if (nudge) { var step = nudge * Math.min(1, dt / 120); x += step; nudge -= step; if (Math.abs(nudge) < .5) nudge = 0; }
        else if (!hover && !focus && !paused && t > held) x -= 0.03 * dt;
        put();
      }
      if (visible) requestAnimationFrame(tick); else last = 0;
    };
    var start = function () { if (!visible) { visible = true; requestAnimationFrame(tick); } };
    measure(); win.addEventListener('resize', measure);
    Array.prototype.forEach.call(track.querySelectorAll('img'), function (im) { im.addEventListener('load', measure); });
    if ('IntersectionObserver' in win) new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) start(); else visible = false; }); }).observe(box); else start();
    box.addEventListener('mouseenter', function () { hover = true; });
    box.addEventListener('mouseleave', function () { hover = false; });
    box.addEventListener('focusin', function () { focus = true; });
    box.addEventListener('focusout', function () { focus = false; });
    box.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: x, on: false };
    });
    box.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.on) { if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return; drag.on = true; box.classList.add('drag'); try { box.setPointerCapture(e.pointerId); } catch (_) {} }
      x = drag.x0 + dx; put();
    });
    var end = function (e) { if (!drag || (e && e.pointerId !== drag.id)) return; drag = null; box.classList.remove('drag'); held = performance.now() + 1600; };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    box.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { nudge -= 320; e.preventDefault(); } else if (e.key === 'ArrowLeft') { nudge += 320; e.preventDefault(); }
    });
  });

  // The moving pieces play only while on screen and while motion is on; otherwise their still stands in.
  var vids = $$('video.gv');
  var vio = 'IntersectionObserver' in win && new IntersectionObserver(function (es) {
    es.forEach(function (e) { var v = e.target; v._seen = e.isIntersecting; if (v._seen && !paused) { var r = v.play(); if (r && r.catch) r.catch(function () {}); } else v.pause(); });
  }, { threshold: 0.1 });
  if (vio) vids.forEach(function (v) { v.preload = 'metadata'; vio.observe(v); });
  doc.addEventListener('ghast-pause', function () { $$('video.gv').forEach(function (v) { v.pause(); }); });
  doc.addEventListener('ghast-play', function () { $$('video.gv').forEach(function (v) { if (v._seen) { var r = v.play(); if (r && r.catch) r.catch(function () {}); } }); });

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
      while (on && !paused) {
        await type(imgs[at].getAttribute('data-for'));
        show(at);
        field.classList.remove('typing');
        await wait(2800);
        if (!on || paused) break;
        field.classList.add('typing');
        show(-1);
        await erase(); await wait(260);
        at = (at + 1) % imgs.length;
      }
      field.classList.remove('typing');
      out.textContent = imgs[at].getAttribute('data-for'); show(at);
      running = false;
    };
    seen(box, 0.5, function (v) { on = v; if (v && !running && !paused) loop(); });
    doc.addEventListener('ghast-play', function () { if (on && !running) loop(); });
  });
})();

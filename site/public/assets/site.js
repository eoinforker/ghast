// Ghast, the website. Small and dependency-free. In order: the theme, the
// menu on a phone, which computer you are on, whether there is a release, the
// film, the owner's films, the big button's pour, the fade, the manifesto's words, the hero's ghost and its file name,
// the island, the search, the parts that swap a picture, and
// the blank in the definition.
// Everything here is a nicety over a page that reads without it. Movement is
// switched on with html.motion, and never for people who ask for less.
(function () {
  var doc = document, root = doc.documentElement, win = window;
  var calm = win.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var still = calm.matches;
  var $ = function (sel, el) { return (el || doc).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); };
  var each = function (sel, fn, el) { $$(sel, el).forEach(fn); };
  var setMotion = function () { root.classList.toggle('motion', !still); };
  setMotion();
  if (calm.addEventListener) calm.addEventListener('change', function () { still = calm.matches; setMotion(); });

  // The theme: System follows the computer; Light or Dark is remembered. The pictures of the app
  // follow it too, since each one is the app as the day or the night draws it.
  var darkMQ = win.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  var theme = function () { return root.getAttribute('data-theme') || 'system'; };
  var dark = function () { var t = theme(); return t === 'dark' || (t === 'system' && darkMQ.matches); };
  var paint = function () {
    var t = theme();
    each('source[data-dark]', function (s) { s.media = t === 'dark' ? 'all' : t === 'light' ? 'not all' : '(prefers-color-scheme: dark)'; });
  };
  each('picture source[media="(prefers-color-scheme: dark)"]', function (s) { s.setAttribute('data-dark', ''); });
  paint();
  each('[data-theme-pick]', function (sel) {
    sel.value = theme();
    sel.addEventListener('change', function () {
      var swap = function () {
        if (sel.value === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', sel.value);
        paint();
        each('[data-theme-pick]', function (other) { other.value = sel.value; });
      };
      try { if (sel.value === 'system') localStorage.removeItem('ghast-theme'); else localStorage.setItem('ghast-theme', sel.value); } catch (e) {}
      // The day and the night crossfade in place, where the browser can and nobody asked for less.
      if (doc.startViewTransition && !still) doc.startViewTransition(swap); else swap();
    });
  });

  // The menu on a phone: a details element that works without the script. With it, the sheet fades out as it
  // fades in, and closes on Escape, on a tap outside it (the veil or the bar) and on a link; while it is open,
  // Tab stays inside it, and it is closed before the page changes.
  each('[data-menu]', function (menu) {
    var summary = $('summary', menu), sheet = $('.menu-sheet', menu), timer = 0;
    var shut = function () { clearTimeout(timer); menu.classList.toggle('closing', false); menu.open = false; };
    var close = function (back) {
      if (!menu.open || menu.classList.contains('closing')) return;
      if (back) summary.focus();
      if (still) return shut();
      menu.classList.add('closing');
      timer = setTimeout(shut, 220);
    };
    summary.addEventListener('click', function (e) { if (menu.open) { e.preventDefault(); close(); } });
    sheet.addEventListener('animationend', function () { if (menu.classList.contains('closing')) shut(); });
    each('a', function (a) { a.addEventListener('click', function () { close(); }); }, sheet);
    doc.addEventListener('keydown', function (e) {
      if (!menu.open) return;
      if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
      if (e.key !== 'Tab') return;
      var stops = [summary].concat($$('a[href], select', sheet));
      var first = stops[0], last = stops[stops.length - 1];
      if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (stops.indexOf(doc.activeElement) < 0) { e.preventDefault(); first.focus(); }
    });
    doc.addEventListener('click', function (e) { if (!sheet.contains(e.target) && !summary.contains(e.target)) close(); });
    win.addEventListener('pagehide', shut);
  });

  // Which computer. A phone, a tablet or any screen with only touch is a 'phone': there Ghast is the browser app.
  var ua = navigator.userAgent, plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
  var ios = /iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(plat) && navigator.maxTouchPoints > 1), android = /Android/i.test(ua);
  var touchOnly = !!(win.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
  var os = ios || android || touchOnly ? 'phone'
    : /Win/i.test(plat) ? 'win' : /Mac/i.test(plat) ? 'mac' : /Linux|X11|CrOS/i.test(plat + ua) ? 'linux' : '';
  if (os) root.setAttribute('data-os', os);
  var names = { mac: 'Mac', win: 'Windows', linux: 'Linux' };
  each('.get[data-os="' + os + '"]', function (el) { el.classList.add('on'); });
  // On a phone every Get Ghast is Open Ghast, straight to the browser app's sign-up (the address the page was built with,
  // in data-open), and one quiet line under it says how to keep it on the home screen.
  var openAt = $('[data-open]');
  if (os === 'phone' && openAt) {
    var to = openAt.getAttribute('data-open');
    each('[data-get][data-open]', function (el) { el.textContent = 'Open Ghast'; el.setAttribute('href', el.getAttribute('data-open')); });
    each('a.soft[href="/download/"]', function (el) { el.setAttribute('href', to); var w = $('span', el); if (w) w.textContent = 'open ghast'; });
    var keep = ios ? 'Keep it on your home screen: Share \u2192 Add to Home Screen.' : android ? 'Keep it on your home screen: menu \u2192 Install app.' : '';
    if (keep) each('[data-a2hs]', function (el) { el.textContent = keep; el.hidden = false; });
  }
  // "Download" is only said once there is something to download: the page was built knowing of a release, or has found one.
  var released = function () {
    root.setAttribute('data-released', '');
    each('[data-unreleased]', function (el) { el.hidden = true; });
    each('[data-when-released]', function (el) { el.hidden = false; });
    if (os !== 'phone' || !openAt) each('[data-get]', function (el) { el.textContent = names[os] ? 'Download for ' + names[os] : 'Download Ghast'; });
  };
  if (root.hasAttribute('data-released')) released();
  // The double tap is Ctrl away from a Mac.
  if (os === 'win' || os === 'linux') each('[data-key-name]', function (el) { el.textContent = 'Ctrl'; });

  // The newest release: each file's name becomes a button that fetches it.
  // Until a published release carries Ghast's files, the page goes on saying
  // that nothing has been released, which is how it was written.
  // (The list is asked for, not "latest", which answers 404 while there is none.)
  var rel = $('[data-release]'), KEY = 'ghast-release', kept = null;
  var mine = function (x) { return /^Ghast[-_.]/i.test(x.name); };
  var point = function (r) {
    if (!r) return;
    released();
    each('[data-asset]', function (el) {
      var want = new RegExp(el.getAttribute('data-asset'), 'i');
      var hit = r.assets.filter(function (x) { return mine(x) && want.test(x.name); })[0];
      if (!hit) return;
      var a = el;
      if (el.tagName !== 'A') { a = doc.createElement('a'); a.className = 'pill big'; a.textContent = el.textContent; a.setAttribute('data-asset', el.getAttribute('data-asset')); el.parentNode.replaceChild(a, el); }
      a.href = hit.url;
    });
    if (rel) rel.textContent = 'Version ' + String(r.tag).replace(/^v/, '') + ' · ' + new Date(r.at).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' });
  };
  // Asked on the download page only once a release is published, once an hour at most, and remembered for the visit.
  try { kept = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
  if (kept && Date.now() - kept.t < 36e5) point(kept.r);
  else if (rel && root.hasAttribute('data-released') && win.fetch) fetch('https://api.github.com/repos/' + rel.getAttribute('data-release') + '/releases?per_page=10', { headers: { Accept: 'application/vnd.github+json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (list) {
      if (!list) return;
      var r = list.filter(function (x) { return !x.draft && !x.prerelease && (x.assets || []).some(mine); })[0];
      r = r ? { tag: r.tag_name, at: r.published_at, assets: r.assets.map(function (x) { return { name: x.name, url: x.browser_download_url }; }) } : null;
      try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), r: r })); } catch (e) {}
      point(r);
    })
    .catch(function () {});

  // The film opens from its small card in a dialog, with the browser's own controls and nothing else of ours. It
  // plays when opened, unless someone asked for less motion (then it waits for Play), and stops when closed.
  // Without this script the card is a plain link to the film.
  var film = $('[data-film]');
  each('[data-film-open]', function (card) {
    if (!film || !film.showModal) return;
    var vid = function () { var v = film.querySelectorAll('video'); return v[1] && getComputedStyle(v[0]).display === 'none' ? v[1] : v[0]; };
    card.addEventListener('click', function (e) {
      e.preventDefault();
      film.showModal();
      if (!still) { var p = vid().play(); if (p && p.catch) p.catch(function () {}); }
    });
    film.addEventListener('close', function () { each('video', function (v) { v.pause(); }, film); });
    film.addEventListener('click', function (e) { if (e.target === film) film.close(); });
  });

  // The owner's films in a page: muted, they play only while on screen, and never for anyone who asked for less
  // motion, for whom the still stands in. The home page's pause stops them too. Without this script, the still.
  var films = $$('video[data-play-seen]'), filmsHeld = false;
  if (films.length && 'IntersectionObserver' in win) {
    var roll = function (v) { if (v._seen && !still && !filmsHeld) { v.preload = 'auto'; var r = v.play(); if (r && r.catch) r.catch(function () {}); } else v.pause(); };
    var fo = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target._seen = e.isIntersecting; roll(e.target); }); }, { threshold: .15 });
    films.forEach(function (v) { if (!still) v.preload = 'metadata'; fo.observe(v); });
    doc.addEventListener('ghast-pause', function () { filmsHeld = true; films.forEach(roll); });
    doc.addEventListener('ghast-play', function () { filmsHeld = false; films.forEach(roll); });
    if (calm.addEventListener) calm.addEventListener('change', function () { films.forEach(roll); });
  }

  // The big button: the pour plays only while it shows (pointed at, focused or pressed) and stops once it has faded
  // out, so it never runs unseen. For anyone who asked for less motion it never plays: its still fills the button.
  each('.soft', function (btn) {
    var v = $('video.soft-ph', btn), off = 0, over = false, held = false;
    if (!v) return;
    var lit = function () { return over || held || btn.matches(':focus-visible'); };
    var sync = function () {
      clearTimeout(off);
      if (lit() && !still) { v.preload = 'auto'; var r = v.play(); if (r && r.catch) r.catch(function () {}); }
      else off = setTimeout(function () { if (!lit()) v.pause(); }, 420);
    };
    btn.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { over = true; sync(); } });
    btn.addEventListener('pointerleave', function () { over = false; held = false; sync(); });
    btn.addEventListener('pointerdown', function () { held = true; sync(); });
    btn.addEventListener('pointerup', function () { held = false; sync(); });
    btn.addEventListener('pointercancel', function () { held = false; sync(); });
    btn.addEventListener('focus', function () { setTimeout(sync, 0); });
    btn.addEventListener('blur', sync);
  });

  // The manifesto's statements fill word by word with the scroll, where the browser can tie
  // animation to it (CSS does the rest). Elsewhere they fade as one line, like the others.
  var byScroll = win.CSS && CSS.supports && CSS.supports('animation-timeline: view()');
  if (byScroll) each('[data-words]', function (el) {
    el.removeAttribute('data-fade');
    var words = el.textContent.trim().split(/\s+/);
    el.innerHTML = words.map(function (w) { return '<span>' + w.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span>'; }).join(' ');
  });

  // The fade: a line comes up to full as it reaches the middle of the screen,
  // and stays. Without motion (or without the script) every line is simply there.
  var fades = $$('[data-fade]');
  if (!('IntersectionObserver' in win)) fades.forEach(function (el) { el.classList.add('in'); });
  else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -15% 0px' });
    fades.forEach(function (el) { io.observe(el); });
  }

  // Once, when a thing is well on screen.
  var seen = function (el, fn, t) {
    if (!el) return;
    if (!('IntersectionObserver' in win)) return fn();
    var o = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { o.disconnect(); fn(); } }, { threshold: t || .6 });
    o.observe(el);
  };
  // Types words into an element at an even hand (28ms a character, a breath after a comma or a stop), then calls
  // done. Under reduced motion the words are simply there.
  var type = function (el, words, done) {
    if (still) { el.textContent = words; if (done) done(); return; }
    var i = 0; el.textContent = '';
    var step = function () { var c = words.charAt(i); el.textContent = words.slice(0, ++i); if (i < words.length) setTimeout(step, 28 + (/[,.\u2014]/.test(c) ? 180 : 0)); else if (done) setTimeout(done, 380); };
    setTimeout(step, 260);
  };

  // The hero's file name follows the pointer over the stone, where there is a pointer to follow.
  var area = $('[data-chip-area]'), chip = $('[data-chip]');
  if (area && chip && win.matchMedia && matchMedia('(hover: hover)').matches) {
    var follow = function (on) { chip.classList.toggle('follow', on && !still); };
    area.addEventListener('pointermove', function (e) {
      if (still) return;
      follow(true);
      chip.style.transform = 'translate(' + (e.clientX + 14) + 'px,' + (e.clientY + 18) + 'px)';
      chip.classList.add('on');
    });
    area.addEventListener('pointerleave', function () { chip.classList.remove('on'); });
  }

  // The island types the why it was given, over the app.
  var isleWhy = $('.isle [data-typed]');
  if (isleWhy) {
    var said = isleWhy.textContent;
    if (!still && 'IntersectionObserver' in win) isleWhy.textContent = '';
    seen(isleWhy.parentNode, function () {
      isleWhy.classList.add('typing');
      type(isleWhy, said, function () { isleWhy.classList.remove('typing'); });
    });
  }

  // The search types a half-remembered reason and the capture it finds comes up.
  var hit = $('[data-hit]');
  each('[data-type]', function (el) {
    var words = el.getAttribute('data-type');
    if (still || !('IntersectionObserver' in win)) { if (hit) hit.classList.add('on'); return; }
    seen(el, function () { type(el, words, function () { if (hit) hit.classList.add('on'); }); }, 1);
  });

  // The ghost notices you: its eyes turn a little toward the pointer, and nothing else of it moves.
  var sketches = $$('.sketch');
  if (sketches.length && !still && win.matchMedia && matchMedia('(hover: hover)').matches) {
    var look = function (e) {
      sketches.forEach(function (sk) {
        var r = sk.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
        var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160);
        sk.style.setProperty('--ex', (dx / d * 3.5 * k).toFixed(2) + 'px'); sk.style.setProperty('--ey', (dy / d * 3.5 * k).toFixed(2) + 'px');
      });
    };
    doc.addEventListener('pointermove', look, { passive: true });
  }

  // The parts of a feature: choosing one swaps the picture, with a view transition where the browser has one
  // and nobody asked for less. Only the picture crossfades (html.swapping keeps the rest of the page still).
  each('[data-swap]', function (box) {
    var fig = $('[data-swap-pic]', box), btns = $$('button[data-shot], button[data-still]', box);
    var attr = btns[0] && btns[0].hasAttribute('aria-expanded') ? 'aria-expanded' : 'aria-current';
    var show = function (b) {
      btns.forEach(function (x) { if (attr === 'aria-expanded') x.setAttribute(attr, String(x === b)); else if (x === b) x.setAttribute(attr, 'step'); else x.removeAttribute(attr); });
      var name = b.getAttribute('data-shot'), alt = b.getAttribute('data-alt');
      var img = $('img', fig), src = $('source', fig);
      if (name) {
        if (!src) { var p = doc.createElement('picture'); src = doc.createElement('source'); src.setAttribute('data-dark', ''); p.appendChild(src); fig.insertBefore(p, img); p.appendChild(img); }
        src.srcset = '/shots/' + name + '-dark.webp'; img.src = '/shots/' + name + '-light.webp';
        paint();
      } else {
        if (src) src.srcset = '/shots/' + b.getAttribute('data-still') + '.webp';
        img.src = '/shots/' + b.getAttribute('data-still') + '.webp';
      }
      img.removeAttribute('width'); img.removeAttribute('height'); img.alt = alt;
    };
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        if (doc.startViewTransition && !still) {
          root.classList.add('swapping');
          var t = doc.startViewTransition(function () { show(b); });
          t.finished.then(function () { root.classList.remove('swapping'); }, function () { root.classList.remove('swapping'); });
        } else show(b);
      });
    });
  });

  // The definition's blank: a moment of play. What is typed is kept nowhere.
  each('[data-blank]', function (li) {
    li.hidden = false;
    var b = $('button', li);
    b.addEventListener('click', function () {
      var input = doc.createElement('input');
      input.type = 'text'; input.placeholder = 'Ghast is…'; input.setAttribute('aria-label', 'Ghast is… (kept nowhere)');
      li.replaceChild(input, b); input.focus();
    });
  });

  // Pricing storage calculator: compares Ghast ($0 up to 10 GB, $0.05/GB/mo past 10 GB) against fixed subscriptions.
  each('[data-pr-calc]', function (calc) {
    var slider = $('[data-pr-slider]', calc);
    var gbOut = $('[data-pr-gb]', calc);
    var ghastPrice = $('[data-pr-ghast-price]', calc);
    var ghastYr = $('[data-pr-ghast-yr]', calc);
    var ghastBar = $('[data-pr-ghast-bar]', calc);
    var ghastSub = $('[data-pr-ghast-sub]', calc);
    var presets = $$('[data-pr-preset]', calc);
    if (!slider) return;
    var fmt = function (n) { return n === 0 ? '$0' : '$' + n.toFixed(2); };
    var update = function (raw) {
      var gb = Math.max(0, Math.min(200, Number(raw) || 0));
      var extra = Math.max(0, gb - 10);
      var mo = extra * 0.05;
      var yr = mo * 12;
      if (gbOut) gbOut.textContent = gb + ' GB';
      if (ghastPrice) ghastPrice.textContent = mo === 0 ? '$0 / mo' : fmt(mo) + ' / mo';
      if (ghastYr) ghastYr.textContent = yr === 0 ? 'Free forever' : fmt(yr) + ' / yr';
      if (ghastSub) ghastSub.textContent = gb <= 10 ? 'Included in free 10 GB sync' : '10 GB free + ' + extra + ' GB at $0.05/GB';
      if (ghastBar) ghastBar.style.setProperty('--pct', Math.min(100, (mo / 10) * 100).toFixed(1) + '%');
      presets.forEach(function (btn) {
        var on = Number(btn.getAttribute('data-pr-preset')) === gb;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };
    slider.addEventListener('input', function () { update(slider.value); });
    presets.forEach(function (btn) {
      btn.addEventListener('click', function () {
        slider.value = btn.getAttribute('data-pr-preset');
        update(slider.value);
      });
    });
    update(slider.value);
  });
})();

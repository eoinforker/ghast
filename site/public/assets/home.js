// Ghast, the home page's Living Visual Gallery (Grid / Board / Standards), full-bleed exhibition,
// 2px-split triptych directions, and quiet scroll-linked motion.
// Everything interactive works with or without reduced motion.
// Scroll reveals and gentle drift switch on only under html.motion when motion is not reduced.
(function () {
  var doc = document, root = doc.documentElement, win = window;
  var $$ = function (s, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(s)); };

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

  // Hero 3-frame interactive stage: clicking, tapping, focusing, or hovering (fine pointer) any of the 3 living works
  // highlights its quiet hairline outline and swaps the calm editorial caption bar right underneath the stage.
  $$('[data-hero-stage]').forEach(function (stage) {
    var plates = $$('[data-hero-plate]', stage);
    var bar = stage.querySelector('[data-hero-bar]');
    var whyOut = stage.querySelector('[data-hero-why-out]');
    var metaOut = stage.querySelector('[data-hero-meta-out]');
    if (!plates.length || !whyOut || !metaOut) return;
    var active = plates.find(function (p) { return p.classList.contains('is-active'); }) || plates[0];
    var swapTimer = 0;

    var renderMeta = function (plate) {
      var title = plate.getAttribute('data-hero-title') || '';
      var credit = plate.getAttribute('data-hero-credit') || '';
      var href = plate.getAttribute('data-hero-href') || '';
      var kind = plate.getAttribute('data-hero-kind') || '';
      metaOut.textContent = '';
      if (href && credit) {
        metaOut.appendChild(doc.createTextNode(title + ' \u00b7 '));
        var a = doc.createElement('a');
        a.className = 'by';
        a.href = href;
        a.textContent = credit;
        metaOut.appendChild(a);
      } else {
        metaOut.textContent = title + (kind ? ' \u00b7 ' + kind : '');
      }
    };

    var selectPlate = function (target) {
      if (target === active) return;
      active = target;
      plates.forEach(function (p) {
        var on = p === target;
        p.classList.toggle('is-active', on);
        if (on) p.setAttribute('aria-current', 'true');
        else p.removeAttribute('aria-current');
      });
      var nextWhy = target.getAttribute('data-hero-why') || '';
      clearTimeout(swapTimer);
      if (bar && root.classList.contains('motion')) {
        bar.classList.add('is-swap');
        swapTimer = setTimeout(function () {
          whyOut.textContent = nextWhy;
          renderMeta(target);
          bar.classList.remove('is-swap');
        }, 75);
      } else {
        whyOut.textContent = nextWhy;
        renderMeta(target);
      }
    };

    plates.forEach(function (plate) {
      plate.addEventListener('click', function (e) {
        if (e.target && e.target.closest('a')) return;
        selectPlate(plate);
      });
      plate.addEventListener('pointerenter', function (e) {
        if (e.pointerType === 'mouse') selectPlate(plate);
      });
      plate.addEventListener('focus', function () { selectPlate(plate); });
      plate.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectPlate(plate); }
      });
    });
  });

  // Part 1 — Telescope × Cosmos Living Visual Gallery & Grid / Board / Standards preview:
  // Switching Grid / Board / Standards crossfades cleanly; clicking, hovering (fine pointer), or focusing
  // any work reveals its human why and updates the highlighted phrase in the sticky editorial statement.
  $$('[data-spread]').forEach(function (sec) {
    var works = $$('[data-sp-work]', sec);
    var modes = $$('[data-sp-mode]', sec);
    var panels = $$('[data-sp-panel]', sec);
    var phraseEl = sec.querySelector('[data-sp-phrase]');
    var titleEl = sec.querySelector('[data-sp-title]');
    var whyEl = sec.querySelector('[data-sp-why]');
    var defaultPhrase = phraseEl ? phraseEl.textContent : 'the reason it stays';
    var swapTimer = 0;

    var modeMeta = {
      grid: { phrase: 'the reason it stays', title: 'A rough sea with gulls · film', why: 'Grey waves breaking hard on dark stone, and the gulls hold the one open band of sky.' },
      board: { phrase: 'how works sit beside each other', title: 'Arp · Carlos Bocai', why: 'Cobalt, raw sand, and black stacked in one geometry — each card carries the whole identity.' },
      standards: { phrase: 'standards grown from your notes', title: 'Living standards · from your optional notes', why: 'Whenever you leave a line, every principle traces straight back to the piece behind it.' }
    };

    var setPhrase = function (next) {
      if (!phraseEl || phraseEl.textContent === next) return;
      clearTimeout(swapTimer);
      phraseEl.classList.add('is-swap');
      swapTimer = setTimeout(function () {
        phraseEl.textContent = next;
        phraseEl.classList.remove('is-swap');
      }, 90);
    };

    var selectWork = function (target) {
      works.forEach(function (w) { w.classList.toggle('is-open', w === target); });
      var nextPhrase = target.getAttribute('data-sp-phrase') || defaultPhrase;
      setPhrase(nextPhrase);
      if (titleEl) titleEl.textContent = target.getAttribute('data-sp-name') || '';
      if (whyEl) whyEl.textContent = target.getAttribute('data-sp-reason') || '';
    };

    var selectMode = function (mode) {
      modes.forEach(function (m) {
        var on = m.getAttribute('data-sp-mode') === mode;
        m.classList.toggle('is-on', on);
        m.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      panels.forEach(function (p) {
        var on = p.getAttribute('data-sp-panel') === mode;
        p.hidden = !on;
        p.classList.toggle('is-on', on);
      });
      var info = modeMeta[mode];
      if (info) {
        setPhrase(info.phrase);
        if (titleEl) titleEl.textContent = info.title;
        if (whyEl) whyEl.textContent = info.why;
      }
      if (mode === 'grid') doc.dispatchEvent(new Event('ghast-play'));
    };

    modes.forEach(function (btn) {
      btn.addEventListener('click', function () { selectMode(btn.getAttribute('data-sp-mode')); });
    });

    works.forEach(function (w) {
      w.addEventListener('click', function (e) {
        if (e.target && e.target.closest('a')) return;
        selectWork(w);
      });
      w.addEventListener('pointerenter', function (e) {
        if (e.pointerType === 'mouse') selectWork(w);
      });
      w.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectWork(w); }
      });
    });
  });

  // Part 2 — Full-Bleed Photographic Exhibition Strip:
  // Hovering (fine pointer), focusing, clicking a collection title or focal note,
  // or scrolling calmly through the 200vh runway cross-fades the full-bleed photograph and updates the why.
  $$('[data-exhibit]').forEach(function (sec) {
    var picks = $$('[data-ex-pick]', sec);
    var bgs = $$('[data-ex-bg]', sec);
    var sets = $$('[data-ex-set]', sec);
    var whyEl = sec.querySelector('[data-ex-why]');
    var creditEl = sec.querySelector('[data-ex-credit]');
    var activeIdx = 0;
    var manualY = null;

    var markNote = function (setEl, noteIdx, useNoteWhy) {
      var notes = $$('.ex-note', setEl);
      notes.forEach(function (n, j) { n.classList.toggle('is-lead', j === noteIdx); });
      if (useNoteWhy && notes[noteIdx] && whyEl) {
        var nw = notes[noteIdx].getAttribute('data-ex-note-why');
        if (nw) whyEl.textContent = nw;
      }
    };

    var show = function (btn, noteIdx) {
      var id = btn.getAttribute('data-ex-pick');
      activeIdx = picks.indexOf(btn);
      picks.forEach(function (p) {
        var on = p === btn;
        p.classList.toggle('is-on', on);
        p.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      bgs.forEach(function (bg) { bg.classList.toggle('is-on', bg.getAttribute('data-ex-bg') === id); });
      sets.forEach(function (s) {
        var on = s.getAttribute('data-ex-set') === id;
        s.classList.toggle('is-on', on);
        if (on) {
          s.removeAttribute('aria-hidden');
          markNote(s, typeof noteIdx === 'number' ? noteIdx : 0, false);
        } else {
          s.setAttribute('aria-hidden', 'true');
        }
      });
      if (whyEl) whyEl.textContent = btn.getAttribute('data-ex-why-text') || '';
      if (creditEl) creditEl.textContent = btn.getAttribute('data-ex-credit-text') || '';
    };

    if (sets[0]) markNote(sets[0], 0, false);

    picks.forEach(function (btn) {
      btn.addEventListener('click', function () { manualY = win.scrollY; show(btn, 0); });
      btn.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { manualY = win.scrollY; show(btn, 0); } });
      btn.addEventListener('focus', function () { manualY = win.scrollY; show(btn, 0); });
    });

    sets.forEach(function (setEl) {
      $$('.ex-note', setEl).forEach(function (noteBtn, j) {
        noteBtn.addEventListener('pointerenter', function (e) {
          if (e.pointerType === 'mouse' && setEl.classList.contains('is-on')) {
            manualY = win.scrollY;
            markNote(setEl, j, true);
          }
        });
        noteBtn.addEventListener('click', function () {
          if (setEl.classList.contains('is-on')) {
            manualY = win.scrollY;
            markNote(setEl, j, true);
          }
        });
        noteBtn.addEventListener('focus', function () {
          if (setEl.classList.contains('is-on')) {
            manualY = win.scrollY;
            markNote(setEl, j, true);
          }
        });
      });
    });

    sec._exhibit = {
      isLocked: function () {
        if (manualY === null) return false;
        if (Math.abs(win.scrollY - manualY) > 220) { manualY = null; return false; }
        return true;
      },
      showByIndex: function (idx, noteIdx) {
        var target = picks[idx];
        if (!target) return;
        if (idx !== activeIdx) show(target, noteIdx);
        else if (sets[idx]) markNote(sets[idx], noteIdx, true);
      }
    };
  });

  // Direction triptychs: clicking, hovering (fine pointer), or activating a direction reads its rationale.
  $$('[data-piles]').forEach(function (list) {
    var items = Array.prototype.slice.call(list.children);
    var out = list.parentElement && list.parentElement.querySelector('[data-pile-read]');
    var select = function (li) {
      items.forEach(function (it) { it.classList.toggle('on', it === li); });
      if (out) { out.hidden = false; out.textContent = li.getAttribute('data-pile-note') || ''; }
    };
    items.forEach(function (li) {
      li.tabIndex = 0;
      li.addEventListener('click', function () { select(li); });
      li.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') select(li); });
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(li); } });
    });
  });

  // Live MCP snippet switcher inside the "your agents" sheet.
  $$('[data-mcp]').forEach(function (box) {
    var out = box.querySelector('[data-mcp-out]'), copyBtn = box.querySelector('[data-mcp-copy]');
    var tabs = Array.prototype.slice.call(box.querySelectorAll('[data-mcp-tab]'));
    var views = {
      standards: 'ghast.get_standards({ project: "After rain" })\n\nprinciples:\n  - Hold all warmth in one focal lamp; keep the rest dark.   [A street lamp in fog]\n  - Heavy condensed type must still read at street distance. [THC NYC, Carlos Bocai]\n  - Leave wide sky open so small dark forms carry scale.     [A flock against a pink sky]\n\ndirection: Night light (chosen) · Quiet paper (dropped)',
      check: 'ghast.check_plan({ project: "After rain", plan: "Use soft pastel paper tones behind street photography" })\n\nstatus: conflicts_with_dead_end\nreason: Quiet paper was dropped — pale daylight tones felt too soft beside high-contrast night work.\nsuggestion: Keep deep dark ground with one clear warm highlight.',
      dead: 'ghast.dead_ends({ project: "After rain" })\n\nlet_go:\n  - Quiet paper — pale daylight tones lost tension beside night street photography.\n  - Heavy borders — uncropped plates and clean hairlines hold better focus.'
    };
    var cfg = '{\n  "mcpServers": {\n    "ghast": { "url": "http://127.0.0.1:4193/mcp" }\n  }\n}';
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        var k = t.getAttribute('data-mcp-tab');
        tabs.forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
        if (out && views[k]) out.textContent = views[k];
      });
    });
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var done = function () { copyBtn.textContent = 'copied'; setTimeout(function () { copyBtn.textContent = 'copy mcp config'; }, 1600); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(cfg).then(done, done);
        else done();
      });
    }
  });

  // Search picks: work with or without motion, letting readers switch reasons directly.
  var searchJump = null;
  $$('[data-search-picks]').forEach(function (bar) {
    bar.hidden = false;
    var sec = bar.closest('.s-find'), box = sec && sec.querySelector('[data-search]');
    if (!box) return;
    var imgs = Array.prototype.slice.call(box.querySelectorAll('img[data-for]')), out = box.querySelector('[data-q]');
    var btns = Array.prototype.slice.call(bar.querySelectorAll('[data-pick]'));
    var pick = function (idx) {
      imgs.forEach(function (im, j) { im.classList.toggle('on', j === idx); });
      btns.forEach(function (b, j) { b.classList.toggle('on', j === idx); });
      if (out && imgs[idx]) out.textContent = imgs[idx].getAttribute('data-for');
      if (searchJump) searchJump(idx);
    };
    btns.forEach(function (b) { b.addEventListener('click', function () { pick(+b.getAttribute('data-pick')); }); });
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

  // Reveals: what is on screen at load is simply there; the rest comes up in place as it is reached
  // (plus a scroll-pass safeguard in frame() so fast scrolls or jumps never leave any heading stuck at opacity 0).
  var rs = $$('[data-r]');
  rs.forEach(function (el) { if (el.getBoundingClientRect().top < vh() * 0.94) el.classList.add('in', 'now'); });
  if ('IntersectionObserver' in win) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -6% 0px' });
    rs.forEach(function (el) { if (!el.classList.contains('in')) io.observe(el); });
  } else rs.forEach(function (el) { el.classList.add('in'); });

  // Drift, settle, scroll-progressive word illumination, and exhibition reel progression.
  var drifts = $$('[data-drift-x], [data-drift-y]'), settles = $$('[data-settle]'), queued = false;
  var spreads = $$('[data-spread]');
  spreads.forEach(function (sec) { sec._words = $$('.ed-w', sec); });
  var exhibits = $$('[data-exhibit]');

  var frame = function () {
    queued = false;
    var h = vh();
    // Scroll-pass safeguard for reveals so fast scrolls or anchor jumps never miss an element.
    rs.forEach(function (el) {
      if (!el.classList.contains('in') && el.getBoundingClientRect().top < h * 0.96) el.classList.add('in');
    });
    if (paused) return;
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
    spreads.forEach(function (sec) {
      var words = sec._words;
      if (!words || !words.length) return;
      var r = sec.getBoundingClientRect();
      if (r.bottom < -120 || r.top > h + 120) return;
      var prog = clamp((h * 0.78 - r.top) / Math.max(220, r.height * 0.62), 0, 1);
      var n = words.length;
      for (var i = 0; i < n; i++) {
        var start = (i / n) * 0.76;
        var lit = clamp((prog - start) / 0.24, 0, 1);
        words[i].style.setProperty('--lit', lit.toFixed(3));
      }
    });
    exhibits.forEach(function (sec) {
      var ctrl = sec._exhibit;
      if (!ctrl) return;
      var r = sec.getBoundingClientRect();
      if (r.height <= h * 1.15) return;
      if (r.bottom < -100 || r.top > h + 100) return;
      if (ctrl.isLocked()) return;
      var runway = Math.max(300, r.height - h);
      var p = clamp((60 - r.top) / runway, 0, 1);
      var idx = p < 0.34 ? 0 : p < 0.67 ? 1 : 2;
      var sub = idx === 0 ? p / 0.34 : idx === 1 ? (p - 0.34) / 0.33 : (p - 0.67) / 0.33;
      var noteIdx = Math.min(2, Math.floor(clamp(sub, 0, 0.999) * 3));
      ctrl.showByIndex(idx, noteIdx);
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
  // Load metadata/data before calling play() so the poster image stays visible with zero blank flash.
  var vids = $$('video.gv');
  var playVid = function (v) {
    if (!v._seen || paused) return;
    if (v.readyState >= 2) {
      var r = v.play(); if (r && r.catch) r.catch(function () {});
      return;
    }
    if (!v._arming) {
      v._arming = true;
      v.preload = 'auto';
      v.addEventListener('canplay', function onReady() {
        v.removeEventListener('canplay', onReady);
        if (v._seen && !paused) { var r = v.play(); if (r && r.catch) r.catch(function () {}); }
      });
    }
  };
  var vio = 'IntersectionObserver' in win && new IntersectionObserver(function (es) {
    es.forEach(function (e) { var v = e.target; v._seen = e.isIntersecting; if (v._seen && !paused) playVid(v); else v.pause(); });
  }, { rootMargin: '200px 0px', threshold: 0.05 });
  if (vio) vids.forEach(function (v) { vio.observe(v); });
  doc.addEventListener('ghast-pause', function () { $$('video.gv').forEach(function (v) { v.pause(); }); });
  doc.addEventListener('ghast-play', function () { $$('video.gv').forEach(function (v) { if (v._seen) playVid(v); }); });

  // The search: a reason is typed across the poster; when it changes, the poster goes to white and the match comes in.
  $$('[data-search]').forEach(function (box) {
    var imgs = Array.prototype.slice.call(box.querySelectorAll('img[data-for]')), field = box.querySelector('.s-q'), out = box.querySelector('[data-q]');
    var picks = Array.prototype.slice.call(doc.querySelectorAll('[data-search-picks] [data-pick]'));
    var on = false, running = false, manual = false, at = 0;
    var type = async function (q) { field.classList.add('typing'); for (var i = 1; i <= q.length; i++) { if (manual) return; out.textContent = q.slice(0, i); await wait(80 + Math.random() * 50); } };
    var erase = async function () { var q = out.textContent; for (var i = q.length - 1; i >= 0; i--) { if (manual) return; out.textContent = q.slice(0, i); await wait(18); } };
    var show = function (k) {
      imgs.forEach(function (im, j) { im.classList.toggle('on', j === k); });
      picks.forEach(function (b, j) { b.classList.toggle('on', j === k); });
    };
    searchJump = function (idx) { manual = true; at = idx; field.classList.remove('typing'); show(idx); out.textContent = imgs[idx].getAttribute('data-for'); };
    var loop = async function () {
      running = true;
      out.textContent = ''; await wait(500);
      while (on && !paused && !manual) {
        await type(imgs[at].getAttribute('data-for'));
        if (manual) break;
        show(at);
        field.classList.remove('typing');
        await wait(2800);
        if (!on || paused || manual) break;
        field.classList.add('typing');
        show(-1);
        await erase(); await wait(260);
        at = (at + 1) % imgs.length;
      }
      field.classList.remove('typing');
      out.textContent = imgs[at].getAttribute('data-for'); show(at);
      running = false;
    };
    seen(box, 0.5, function (v) { on = v; if (v && !running && !paused && !manual) loop(); });
    doc.addEventListener('ghast-play', function () { if (on && !running && !manual) loop(); });
  });
})();

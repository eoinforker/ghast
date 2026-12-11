// Ghast home page interactions: editorial mark-why note card, 3-frame cinema search & Colour Loupe,
// 4 colour-flood Dresser studio sheets, living interactive product demos (colour, Grid/Board/Garden
// with live gulls & sunset films, 1-click clockwise import orbit, Hide AI), 2px-split garden preview
// modal, full-bleed exhibit, and calm scroll-linked motion under html.motion when motion is not reduced.
(function () {
  var doc = document, root = doc.documentElement, win = window;
  var $$ = function (s, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(s)); };

  // Section 1a: "love" emerald highlight note card (#why-note).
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
    w.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && hero.classList.contains('why-on')) {
        pinned = over = false;
        hero.classList.remove('why-on');
        w.setAttribute('aria-expanded', 'false');
      }
    });
    doc.addEventListener('pointerdown', function (e) { if (pinned && e.target !== w) { pinned = false; show(); } });
    win.addEventListener('resize', function () { if (hero.classList.contains('why-on')) place(); });
  });

  // Section 1b: Hero Search + Colour Loupe filtering across the 3-frame Cinema Stage.
  $$('[data-hero]').forEach(function (hero) {
    var form = hero.querySelector('[data-hero-search]');
    var input = hero.querySelector('[data-hero-input]');
    var wheel = hero.querySelector('[data-hero-colour]');
    var plates = $$('.h-plate', hero);

    var colours = [
      { key: 'all', label: 'all colours', placeholder: 'Search by colour, mood, or note' },
      { key: 'amber', label: 'amber', placeholder: 'Filtering: amber dawn' },
      { key: 'emerald', label: 'emerald', placeholder: 'Filtering: emerald courtyard' },
      { key: 'cobalt', label: 'cobalt', placeholder: 'Filtering: cobalt street type' }
    ];
    var colourIdx = 0;

    var applyFilter = function (opts) {
      var mode = opts.mode || 'all';
      var val = (opts.value || '').toLowerCase();
      var anyActive = mode !== 'all' && val !== '' && val !== 'all';
      plates.forEach(function (p) {
        if (!anyActive) {
          p.classList.remove('is-dim', 'is-hit');
          return;
        }
        var pm = (p.getAttribute('data-plate-mood') || '').toLowerCase();
        var pc = (p.getAttribute('data-plate-colour') || '').toLowerCase();
        var pq = (p.getAttribute('data-plate-query') || '').toLowerCase();
        var match = false;
        if (mode === 'colour') match = pc === val;
        else if (mode === 'mood') match = pm === val;
        else if (mode === 'text') {
          var tokens = val.split(/\s+/).filter(Boolean);
          match = tokens.every(function (t) {
            return pm.indexOf(t) >= 0 || pc.indexOf(t) >= 0 || pq.indexOf(t) >= 0 ||
              (t === 'blue' && pc === 'cobalt') ||
              (t === 'green' && pc === 'emerald') ||
              ((t === 'pink' || t === 'warm' || t === 'gold' || t === 'cloud') && pc === 'amber') ||
              ((t === 'chair' || t === 'stone' || t === 'shutter') && pm === 'rooms') ||
              ((t === 'letter' || t === 'poster' || t === 'motion') && pm === 'type');
          });
        }
        p.classList.toggle('is-hit', match);
        p.classList.toggle('is-dim', !match);
      });
    };

    if (wheel) {
      wheel.addEventListener('click', function () {
        colourIdx = (colourIdx + 1) % colours.length;
        var c = colours[colourIdx];
        wheel.classList.toggle('is-filtered', c.key !== 'all');
        wheel.setAttribute('aria-label', 'Filter by colour: ' + c.label);
        if (input) {
          input.value = c.key === 'all' ? '' : c.key;
          input.placeholder = c.placeholder;
        }
        applyFilter({ mode: c.key === 'all' ? 'all' : 'colour', value: c.key });
      });
    }

    if (form && input) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        applyFilter({ mode: 'text', value: input.value.trim() });
      });
      input.addEventListener('input', function () {
        var q = input.value.trim();
        if (!q && wheel) {
          colourIdx = 0;
          wheel.classList.remove('is-filtered');
          wheel.setAttribute('aria-label', 'Filter by colour: all colours');
        }
        applyFilter({ mode: q ? 'text' : 'all', value: q });
      });
    }

    plates.forEach(function (plate) {
      var pickPlate = function () {
        var q = plate.getAttribute('data-plate-query') || '';
        var active = plate.classList.contains('is-hit') && input && input.value.trim().toLowerCase() === q;
        if (active) {
          if (input) input.value = '';
          applyFilter({ mode: 'all', value: '' });
          return;
        }
        if (input) input.value = q;
        applyFilter({ mode: 'mood', value: plate.getAttribute('data-plate-mood') || '' });
      };
      plate.addEventListener('click', pickPlate);
      plate.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickPlate(); }
      });
    });
  });

  // Section 2: 4 Colour-Flood Studio Tile Sheets.
  $$('[data-sheet]').forEach(function (b) {
    var sh = doc.getElementById(b.getAttribute('data-sheet'));
    if (!sh || !sh.showModal) return;
    b.addEventListener('click', function () { sh.showModal(); });
    sh.addEventListener('click', function (e) { if (e.target === sh) sh.close(); });
    sh.addEventListener('close', function () { b.focus(); });
  });

  // Shared list of bento living demos wired below; auto-cycling activates only under html.motion.
  var bentoDemos = [];

  var playVidNow = function (v) {
    if (!v || !root.classList.contains('motion')) return;
    if (v.closest('[hidden], [aria-hidden="true"]')) return;
    if (v.readyState >= 2) {
      var r = v.play(); if (r && r.catch) r.catch(function () {});
      return;
    }
    if (!v._arming) {
      v._arming = true;
      v.preload = 'auto';
      v.addEventListener('canplay', function onReady() {
        v._arming = false;
        v.removeEventListener('canplay', onReady);
        if (v._seen && !v.closest('[hidden], [aria-hidden="true"]')) {
          var r = v.play(); if (r && r.catch) r.catch(function () {});
        }
      });
    }
  };

  // Section 3 Card 1: Search by colour switcher + active Colour Loupe hex pill (2.8s cycle).
  $$('[data-colour-card]').forEach(function (card) {
    var btns = $$('[data-pick-shade]', card);
    var clusters = $$('[data-cluster]', card);
    var loupe = card.querySelector('[data-sw-loupe]');
    var dot = card.querySelector('[data-sw-dot]');
    var hexEl = card.querySelector('[data-sw-hex]');
    var nameEl = card.querySelector('[data-sw-name]');
    var idx = 0;
    var fadeTimer = 0;

    var activate = function (nextIdx, animatePill) {
      if (!btns.length) return;
      idx = ((nextIdx % btns.length) + btns.length) % btns.length;
      var btn = btns[idx];
      var shade = btn.getAttribute('data-pick-shade') || 'amber';
      var hex = btn.getAttribute('data-hex') || '#C96A2A';
      var label = btn.getAttribute('data-shade-name') || shade;

      btns.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      clusters.forEach(function (cl) {
        var on = cl.getAttribute('data-cluster') === shade;
        cl.classList.toggle('is-on', on);
        cl.setAttribute('aria-hidden', on ? 'false' : 'true');
      });

      var applyPill = function () {
        if (dot) dot.className = 'sw-dot sw-' + shade;
        if (hexEl) hexEl.setAttribute('data-hex', hex);
        if (nameEl) nameEl.textContent = label;
        if (loupe) loupe.setAttribute('aria-label', hex + ' \u00b7 ' + label);
      };

      if (animatePill && loupe && root.classList.contains('motion')) {
        clearTimeout(fadeTimer);
        loupe.classList.add('is-fading');
        fadeTimer = setTimeout(function () {
          applyPill();
          loupe.classList.remove('is-fading');
        }, 90);
      } else {
        applyPill();
      }
    };

    var demo = { card: card, ms: 2800, step: function () { activate(idx + 1, true); }, lock: null };
    bentoDemos.push(demo);

    btns.forEach(function (btn, i) {
      btn.addEventListener('click', function () {
        if (demo.lock) demo.lock();
        activate(i, true);
      });
    });
  });

  // Section 3 Card 2: Grid | Board | Garden live switcher (gulls grid film + sunset garden film, 3.6s cycle).
  $$('[data-layout-card]').forEach(function (card) {
    var btns = $$('[data-ly-mode]', card);
    var vp = card.querySelector('[data-ly-state]');
    var canvas = card.querySelector('[data-ly-canvas]');
    var garden = card.querySelector('[data-ly-garden]');
    var tag = card.querySelector('[data-ly-tag]');
    if (!vp) return;
    var canvasVid = canvas ? canvas.querySelector('video.gv') : null;
    var gardenVid = garden ? garden.querySelector('video.gv') : null;
    var idx = 0;

    var activate = function (nextIdx, animateSwap) {
      if (!btns.length) return;
      idx = ((nextIdx % btns.length) + btns.length) % btns.length;
      var btn = btns[idx];
      var prev = vp.getAttribute('data-ly-state');
      var mode = btn.getAttribute('data-ly-mode');
      var isGarden = mode === 'garden';

      if (animateSwap && !isGarden && prev !== mode && root.classList.contains('motion')) {
        var items = canvas ? $$('.ly-item', canvas) : [];
        var first = items.map(function (el) { return el.getBoundingClientRect(); });
        vp.setAttribute('data-ly-state', mode);
        var last = items.map(function (el) { return el.getBoundingClientRect(); });
        items.forEach(function (el, i) {
          var f = first[i], l = last[i];
          if (!f || !l || !l.width || !l.height) return;
          var dx = f.left - l.left, dy = f.top - l.top;
          var sx = f.width / l.width, sy = f.height / l.height;
          el.style.transition = 'none';
          el.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';
        });
        void vp.offsetWidth;
        requestAnimationFrame(function () {
          items.forEach(function (el, i) {
            el.style.transition = 'transform 520ms cubic-bezier(.22, 1, .36, 1) ' + (i * 35) + 'ms';
            el.style.transform = 'translate3d(0,0,0) scale(1,1)';
          });
        });
      } else {
        vp.setAttribute('data-ly-state', mode);
      }

      if (canvas) {
        canvas.classList.toggle('is-on', !isGarden);
        canvas.setAttribute('aria-hidden', isGarden ? 'true' : 'false');
      }
      if (garden) {
        garden.classList.toggle('is-on', isGarden);
        garden.setAttribute('aria-hidden', isGarden ? 'false' : 'true');
      }
      if (tag && !isGarden) tag.textContent = mode === 'board' ? 'Freeform spatial board' : 'Masonry grid';

      btns.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });

      if (root.classList.contains('motion')) {
        if (isGarden) {
          if (canvasVid) canvasVid.pause();
          if (gardenVid) {
            gardenVid._seen = true;
            playVidNow(gardenVid);
          }
        } else {
          if (gardenVid) gardenVid.pause();
          if (canvasVid && (canvasVid._seen || card._bentoSeen)) {
            canvasVid._seen = true;
            playVidNow(canvasVid);
          }
        }
      }
    };

    var demo = { card: card, ms: 3400, step: function () { activate(idx + 1, true); }, lock: null };
    bentoDemos.push(demo);

    btns.forEach(function (btn, i) {
      btn.addEventListener('click', function () {
        if (demo.lock) demo.lock();
        activate(i, true);
      });
    });
  });

  // Section 3 Card 3: Import in one click — physical converge-into-Ghast, rotate, & bloom choreography.
  $$('[data-import-card]').forEach(function (card) {
    var orbit = card.querySelector('.imp-orbit');
    var badges = $$('[data-imp-label]', card);
    var out = card.querySelector('[data-imp-out]');
    var idx = 0;
    var stepAngle = 0;
    var fadeTimer = 0;
    var gatherTimer = 0;

    var placeRing = function (offsetSteps) {
      if (!orbit || !badges.length) return;
      var radius = orbit.offsetWidth && orbit.offsetWidth < 220 ? 74 : 90;
      badges.forEach(function (b, i) {
        var deg = ((i + offsetSteps) * (360 / badges.length)) - 90;
        var rad = deg * Math.PI / 180;
        var x = Math.cos(rad) * radius;
        var y = Math.sin(rad) * radius;
        b.style.setProperty('--ix', x.toFixed(1) + 'px');
        b.style.setProperty('--iy', y.toFixed(1) + 'px');
      });
    };

    var pick = function (nextIdx, animateOut, withConverge) {
      if (!badges.length) return;
      idx = ((nextIdx % badges.length) + badges.length) % badges.length;
      var b = badges[idx];
      var text = b.getAttribute('data-imp-label') || '';

      var applyActive = function () {
        badges.forEach(function (x) {
          var on = x === b;
          x.classList.toggle('is-on', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (!out) return;
        if (animateOut && root.classList.contains('motion')) {
          clearTimeout(fadeTimer);
          out.classList.add('is-fading');
          fadeTimer = setTimeout(function () {
            out.textContent = text;
            out.classList.remove('is-fading');
          }, 90);
        } else {
          out.textContent = text;
        }
      };

      if (withConverge && orbit && root.classList.contains('motion')) {
        clearTimeout(gatherTimer);
        orbit.classList.add('is-gathered');
        gatherTimer = setTimeout(function () {
          stepAngle += 1;
          placeRing(stepAngle);
          applyActive();
          orbit.classList.remove('is-gathered');
        }, 620);
      } else {
        clearTimeout(gatherTimer);
        if (orbit) orbit.classList.remove('is-gathered');
        applyActive();
      }
    };

    placeRing(0);
    win.addEventListener('resize', function () { placeRing(stepAngle); });

    var demo = { card: card, ms: 2400, step: function () { pick(idx + 1, true, true); }, lock: null };
    bentoDemos.push(demo);

    badges.forEach(function (b, i) {
      b.addEventListener('click', function () {
        if (demo.lock) demo.lock();
        pick(i, true, true);
      });
      b.addEventListener('pointerenter', function (e) {
        if (e.pointerType === 'mouse' && (!orbit || !orbit.classList.contains('is-gathered'))) {
          pick(i, true, false);
        }
      });
      b.addEventListener('focus', function () {
        if (!orbit || !orbit.classList.contains('is-gathered')) pick(i, false, false);
      });
    });

    var center = card.querySelector('.imp-center');
    if (center) {
      center.addEventListener('click', function () {
        if (demo.lock) demo.lock();
        pick(idx + 1, true, true);
      });
    }
  });

  // Section 3 Card 4: Hide AI (Show -> Blur -> Hide) smooth flex collapse/expand (2.6s cycle).
  $$('[data-ai-card]').forEach(function (card) {
    var frame = card.querySelector('[data-ai-state]');
    var btns = $$('[data-ai-mode]', card);
    if (!frame) return;
    var idx = 1; // Starts on Blur in static HTML, cycles Show -> Blur -> Hide smoothly.

    var activate = function (nextIdx) {
      if (!btns.length) return;
      idx = ((nextIdx % btns.length) + btns.length) % btns.length;
      var btn = btns[idx];
      var mode = btn.getAttribute('data-ai-mode');
      frame.setAttribute('data-ai-state', mode);

      btns.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    };

    var demo = { card: card, ms: 2600, step: function () { activate(idx + 1); }, lock: null };
    bentoDemos.push(demo);

    btns.forEach(function (btn, i) {
      btn.addEventListener('click', function () {
        if (demo.lock) demo.lock();
        activate(i);
      });
    });
  });

  // Section 4: Live Public Garden Preview Modal.
  $$('[data-gardens]').forEach(function (sec) {
    var dlg = doc.getElementById('garden-preview');
    if (!dlg || !dlg.showModal) return;
    var pathEl = dlg.querySelector('[data-gp-path]');
    var titleEl = dlg.querySelector('[data-gp-title]');
    var subEl = dlg.querySelector('[data-gp-sub]');
    var stageEl = dlg.querySelector('[data-gp-stage]');
    var modeBtns = $$('[data-gp-mode]', dlg);
    var lastTrigger = null;

    var setMode = function (mode) {
      if (stageEl) stageEl.setAttribute('data-view', mode);
      modeBtns.forEach(function (b) {
        var on = b.getAttribute('data-gp-mode') === mode;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    };

    modeBtns.forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.getAttribute('data-gp-mode')); });
    });

    $$('[data-garden-open]', sec).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var card = btn.closest('[data-garden-card]');
        if (!card || !stageEl) return;
        lastTrigger = btn;
        var slug = card.getAttribute('data-g-slug') || 'garden';
        var title = card.getAttribute('data-g-title') || '';
        var sub = card.getAttribute('data-g-sub') || '';
        var notes = (card.getAttribute('data-g-notes') || '').split('|');
        var imgs = $$('.garden-triptych img', card);
        if (pathEl) pathEl.textContent = 'ghast / ' + slug;
        if (titleEl) titleEl.textContent = title;
        if (subEl) subEl.textContent = sub;
        stageEl.textContent = '';
        imgs.forEach(function (im, i) {
          var fig = doc.createElement('figure');
          fig.className = 'gp-item';
          var copy = im.cloneNode(true);
          fig.appendChild(copy);
          if (notes[i]) {
            var cap = doc.createElement('figcaption');
            cap.textContent = notes[i];
            fig.appendChild(cap);
          }
          stageEl.appendChild(fig);
        });
        setMode(sub.indexOf('board') >= 0 ? 'board' : 'grid');
        dlg.showModal();
      });
    });

    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', function () { if (lastTrigger) lastTrigger.focus(); });
  });

  // Section 5: Full-Bleed Cinema Moment switcher.
  $$('[data-exhibit]').forEach(function (sec) {
    var picks = $$('[data-ex-pick]', sec);
    var bgs = $$('[data-ex-bg]', sec);
    var show = function (btn) {
      var id = btn.getAttribute('data-ex-pick');
      picks.forEach(function (p) {
        var on = p === btn;
        p.classList.toggle('is-on', on);
        p.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      bgs.forEach(function (bg) { bg.classList.toggle('is-on', bg.getAttribute('data-ex-bg') === id); });
    };
    picks.forEach(function (btn) {
      btn.addEventListener('click', function () { show(btn); });
      btn.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') show(btn); });
      btn.addEventListener('focus', function () { show(btn); });
    });
  });

  var calm = win.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  if (calm && calm.matches) return;
  root.classList.add('motion');

  var vh = function () { return win.innerHeight || root.clientHeight; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  // Gentle desktop scroll drift on the 3-frame Cinema Stage.
  var drifts = $$('[data-drift-y]'), queued = false;
  var frame = function () {
    queued = false;
    if (win.innerWidth <= 700) {
      drifts.forEach(function (el) { el.style.translate = ''; });
      return;
    }
    var h = vh();
    drifts.forEach(function (el) {
      var r = (el.closest('section') || el).getBoundingClientRect();
      if (r.bottom < -160 || r.top > h + 160) return;
      var p = clamp((r.top + r.height / 2 - h / 2) / (h / 2 + r.height / 2), -1, 1);
      var y = +(el.getAttribute('data-drift-y') || 0) * p;
      el.style.translate = '0px ' + y.toFixed(1) + 'px';
    });
  };
  var ask = function () { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  win.addEventListener('scroll', ask, { passive: true });
  win.addEventListener('resize', ask);
  frame();

  // Living bento auto-cyclers: run only while visible in viewport and not hovered, focused, or locked by click.
  if (bentoDemos.length && 'IntersectionObserver' in win) {
    var cyclers = bentoDemos.map(function (demo) {
      var state = { demo: demo, seen: false, hovered: false, focused: false, locked: false, timer: 0 };
      var sync = function () {
        clearInterval(state.timer);
        state.timer = 0;
        if (!state.seen || state.hovered || state.focused || state.locked || doc.hidden) return;
        state.timer = setInterval(demo.step, demo.ms);
      };
      state.sync = sync;
      demo.lock = function () { state.locked = true; sync(); };
      demo.card.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { state.hovered = true; sync(); } });
      demo.card.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { state.hovered = false; sync(); } });
      demo.card.addEventListener('focusin', function () { state.focused = true; sync(); });
      demo.card.addEventListener('focusout', function (e) {
        if (!demo.card.contains(e.relatedTarget)) { state.focused = false; sync(); }
      });
      return state;
    });
    var bio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var c = cyclers.filter(function (x) { return x.demo.card === e.target; })[0];
        if (!c) return;
        c.seen = e.isIntersecting;
        e.target._bentoSeen = e.isIntersecting;
        c.sync();
      });
    }, { threshold: 0.25 });
    cyclers.forEach(function (c) { bio.observe(c.demo.card); });
    doc.addEventListener('visibilitychange', function () { cyclers.forEach(function (c) { c.sync(); }); });
  }

  // Ambient muted videos play only while on screen and while motion is enabled.
  var vids = $$('video.gv');
  if ('IntersectionObserver' in win) {
    var vio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var v = e.target;
        v._seen = e.isIntersecting;
        if (v._seen) playVidNow(v); else v.pause();
      });
    }, { rootMargin: '200px 0px', threshold: 0.05 });
    vids.forEach(function (v) { vio.observe(v); });
  }
})();

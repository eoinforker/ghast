// Ghast home page interactions: editorial mark-why note card, 3-frame cinema search & Colour Loupe,
// 4 colour-flood Dresser studio sheets, interactive product demos (colour, Grid/Board/Garden with
// live grass film, 1-click import orbit, Hide AI), 2px-split garden preview modal, full-bleed exhibit,
// and calm scroll-linked motion under html.motion when motion is not reduced.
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

  // Section 3 Card 1: Search by colour switcher.
  $$('[data-colour-card]').forEach(function (card) {
    var btns = $$('[data-pick-shade]', card);
    var clusters = $$('[data-cluster]', card);
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var shade = btn.getAttribute('data-pick-shade');
        btns.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        clusters.forEach(function (cl) {
          var on = cl.getAttribute('data-cluster') === shade;
          cl.hidden = !on;
          cl.classList.toggle('is-on', on);
        });
      });
    });
  });

  // Section 3 Card 2: Grid | Board | Garden live switcher (with looping grass film).
  $$('[data-layout-card]').forEach(function (card) {
    var btns = $$('[data-ly-mode]', card);
    var vp = card.querySelector('[data-ly-state]');
    var canvas = card.querySelector('[data-ly-canvas]');
    var garden = card.querySelector('[data-ly-garden]');
    var tag = card.querySelector('[data-ly-tag]');
    if (!vp) return;
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-ly-mode');
        vp.setAttribute('data-ly-state', mode);
        var isGarden = mode === 'garden';
        if (canvas) canvas.hidden = isGarden;
        if (garden) {
          garden.hidden = !isGarden;
          var vid = garden.querySelector('video.gv');
          if (vid && root.classList.contains('motion')) {
            if (isGarden) {
              vid.preload = 'auto';
              var p = vid.play(); if (p && p.catch) p.catch(function () {});
            } else {
              vid.pause();
            }
          }
        }
        if (tag && !isGarden) tag.textContent = mode === 'board' ? 'Freeform spatial board' : 'Masonry grid';
        btns.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      });
    });
  });

  // Section 3 Card 3: Import in one click platform orbit.
  $$('[data-import-card]').forEach(function (card) {
    var badges = $$('[data-imp-label]', card);
    var out = card.querySelector('[data-imp-out]');
    var pick = function (b) {
      badges.forEach(function (x) { x.classList.toggle('is-on', x === b); });
      if (out) out.textContent = b.getAttribute('data-imp-label') || '';
    };
    badges.forEach(function (b) {
      b.addEventListener('click', function () { pick(b); });
      b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') pick(b); });
      b.addEventListener('focus', function () { pick(b); });
    });
  });

  // Section 3 Card 4: Hide AI (Show | Blur | Hide) segmented toggle.
  $$('[data-ai-card]').forEach(function (card) {
    var frame = card.querySelector('[data-ai-state]');
    var btns = $$('[data-ai-mode]', card);
    if (!frame) return;
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-ai-mode');
        frame.setAttribute('data-ai-state', mode);
        btns.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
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

  // Ambient muted videos play only while on screen and while motion is enabled.
  var vids = $$('video.gv');
  var playVid = function (v) {
    if (!v._seen) return;
    if (v.closest('[hidden]')) return;
    if (v.readyState >= 2) {
      var r = v.play(); if (r && r.catch) r.catch(function () {});
      return;
    }
    if (!v._arming) {
      v._arming = true;
      v.preload = 'auto';
      v.addEventListener('canplay', function onReady() {
        v.removeEventListener('canplay', onReady);
        if (v._seen && !v.closest('[hidden]')) { var r = v.play(); if (r && r.catch) r.catch(function () {}); }
      });
    }
  };
  if ('IntersectionObserver' in win) {
    var vio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var v = e.target;
        v._seen = e.isIntersecting;
        if (v._seen) playVid(v); else v.pause();
      });
    }, { rootMargin: '200px 0px', threshold: 0.05 });
    vids.forEach(function (v) { vio.observe(v); });
  }
})();

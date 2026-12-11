// Ghast home page interactions: kinetic hero search & colour wheel, interactive feature cards,
// live garden preview modal, full-bleed visual switcher, and calm scroll-linked motion.
// Every interactive control works with or without reduced motion; scroll drift and ambient
// video playback enable only under html.motion when motion is not reduced.
(function () {
  var doc = document, root = doc.documentElement, win = window;
  var $$ = function (s, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(s)); };

  // Section 1: Kinetic Hero (mood pill, search bar, colour wheel, clickable visual plates).
  $$('[data-hero]').forEach(function (hero) {
    var phraseEl = hero.querySelector('[data-hero-phrase]');
    var moodBtn = hero.querySelector('[data-hero-mood-btn]');
    var moodImgs = $$('[data-mood-img]', hero);
    var form = hero.querySelector('[data-hero-search]');
    var input = hero.querySelector('[data-hero-input]');
    var wheel = hero.querySelector('[data-hero-colour]');
    var plates = $$('.h-plate', hero);

    var moods = [
      { label: 'what catches your eye', key: 'all', query: '' },
      { label: 'every quiet room', key: 'rooms', query: 'quiet rooms' },
      { label: 'bold street type', key: 'type', query: 'street type' }
    ];
    var colours = [
      { key: 'all', label: 'all colours', placeholder: 'Search by colour, mood, or note' },
      { key: 'amber', label: 'amber', placeholder: 'Filtering: amber light' },
      { key: 'emerald', label: 'emerald', placeholder: 'Filtering: emerald rooms' },
      { key: 'cobalt', label: 'cobalt', placeholder: 'Filtering: cobalt & type' }
    ];
    var moodIdx = 0, colourIdx = 0, swapTimer = 0;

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
        if (mode === 'mood') match = pm === val;
        else if (mode === 'colour') match = pc === val;
        else if (mode === 'text') {
          var tokens = val.split(/\s+/).filter(Boolean);
          match = tokens.every(function (t) {
            return pm.indexOf(t) >= 0 || pc.indexOf(t) >= 0 || pq.indexOf(t) >= 0 ||
              (t === 'blue' && pc === 'cobalt') ||
              (t === 'green' && pc === 'emerald') ||
              ((t === 'gold' || t === 'orange' || t === 'warm') && pc === 'amber') ||
              ((t === 'night' || t === 'sun' || t === 'sea') && pm === 'light');
          });
        }
        p.classList.toggle('is-hit', match);
        p.classList.toggle('is-dim', !match);
      });
    };

    var setMood = function (idx) {
      moodIdx = idx % moods.length;
      colourIdx = 0;
      if (wheel) {
        wheel.classList.remove('is-filtered');
        wheel.setAttribute('aria-label', 'Filter by colour: all colours');
      }
      var m = moods[moodIdx];
      moodImgs.forEach(function (im, j) { im.classList.toggle('is-on', j === moodIdx); });
      if (moodBtn) moodBtn.setAttribute('aria-label', 'Switch visual mood: currently ' + m.label);
      if (phraseEl) {
        clearTimeout(swapTimer);
        if (root.classList.contains('motion')) {
          phraseEl.classList.add('is-swap');
          swapTimer = setTimeout(function () {
            phraseEl.textContent = m.label;
            phraseEl.classList.remove('is-swap');
          }, 80);
        } else {
          phraseEl.textContent = m.label;
        }
      }
      if (input) {
        input.value = m.query;
        input.placeholder = colours[0].placeholder;
      }
      applyFilter({ mode: m.key === 'all' ? 'all' : 'mood', value: m.key });
    };

    if (moodBtn) {
      moodBtn.addEventListener('click', function () { setMood(moodIdx + 1); });
    }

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

  // Section 2: Horizontal Feature Carousel buttons.
  $$('[data-carousel-wrap]').forEach(function (wrap) {
    var rail = wrap.querySelector('[data-car-rail]');
    var prev = wrap.querySelector('[data-car-prev]');
    var next = wrap.querySelector('[data-car-next]');
    if (!rail) return;
    var step = function (dir) {
      var card = rail.querySelector('.world-card');
      var dist = card ? card.getBoundingClientRect().width + 20 : 360;
      rail.scrollBy({ left: dir * dist, behavior: root.classList.contains('motion') ? 'smooth' : 'auto' });
    };
    if (prev) prev.addEventListener('click', function () { step(-1); });
    if (next) next.addEventListener('click', function () { step(1); });
  });

  // Card 1: Search by colour switcher.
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

  // Card 2: Save from anywhere platform orbit.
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

  // Card 3: Grid | Board live layout switcher.
  $$('[data-layout-card]').forEach(function (card) {
    var btns = $$('[data-org-mode]', card);
    var thumbs = card.querySelector('[data-org-view]');
    if (!thumbs) return;
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-org-mode');
        thumbs.setAttribute('data-org-view', mode);
        btns.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      });
    });
  });

  // Card 4: Hide AI (Show | Blur | Hide) segmented toggle.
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

  // Section 3: Live Public Garden Preview Modal.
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
        var imgs = $$('.garden-collage img', card);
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

  // Section 4: Full-Bleed Visual Moment switcher.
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

  // Gentle desktop scroll drift on the hero's floating visual plates.
  var drifts = $$('[data-drift-y]'), queued = false;
  var frame = function () {
    queued = false;
    if (win.innerWidth <= 1060) {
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
    if (v.readyState >= 2) {
      var r = v.play(); if (r && r.catch) r.catch(function () {});
      return;
    }
    if (!v._arming) {
      v._arming = true;
      v.preload = 'auto';
      v.addEventListener('canplay', function onReady() {
        v.removeEventListener('canplay', onReady);
        if (v._seen) { var r = v.play(); if (r && r.catch) r.catch(function () {}); }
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

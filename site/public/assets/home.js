// Ghast, the home page's interactive Studio Specimen and quiet motion.
// Everything interactive (headline "why", Studio Specimen Grid/Board/Brand/Tokens/Garden,
// direction piles, MCP switcher, search picks) works with or without reduced motion.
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

  // =========================================================================
  // Interactive Studio Specimen (Collect -> Why -> Brand Standard -> Garden)
  // =========================================================================
  $$('[data-studio]').forEach(function (studio) {
    var PALETTES = {
      emerald: { ground: '#fafaf8', ink: '#141514', accent: '#0c7a57', groundName: 'warm paper', inkName: 'deep ink', accentName: 'malachite' },
      vermilion: { ground: '#f7f3eb', ink: '#171614', accent: '#a84131', groundName: 'laid stock', inkName: 'lamp black', accentName: 'vermilion' },
      slate: { ground: '#f4f6f7', ink: '#14191e', accent: '#355c72', groundName: 'mist ground', inkName: 'night ink', accentName: 'evening slate' },
      ochre: { ground: '#faf7ef', ink: '#1f1a10', accent: '#996b14', groundName: 'yellow stock', inkName: 'umber ink', accentName: 'ochre' },
      nocturne: { ground: '#141514', ink: '#f7f7f4', accent: '#3ddba4', groundName: 'charcoal', inkName: 'gallery white', accentName: 'bright malachite' }
    };

    var INITIAL = [
      {
        id: 'colour',
        role: 'Colour',
        title: 'Natural System of Colours, Harris',
        img: '/shots/ex-harris-wheel.webp',
        status: 'chosen',
        why: 'Take the pairs from opposite sides of the wheel. Red on green for June.',
        presets: [
          { label: 'Red on green', why: 'Take the pairs from opposite sides of the wheel. Red on green for June.', palette: 'emerald' },
          { label: 'Quiet paper', why: 'Keep the ground warm paper and reserve one vermilion ink for emphasis.', palette: 'vermilion' },
          { label: 'Evening slate', why: 'Pair muted evening slate with deep charcoal so the poster stays calm at dusk.', palette: 'slate' }
        ],
        presetIdx: 0
      },
      {
        id: 'type',
        role: 'Type',
        title: 'A Specimen, Caslon',
        img: '/shots/ex-caslon-specimen.webp',
        status: 'chosen',
        why: 'Caslon for the dates and the small print. It sets tight and still reads at night.',
        presets: [
          { label: 'Caslon tight', why: 'Caslon for the dates and the small print. It sets tight and still reads at night.' },
          { label: 'Cut titles', why: 'Set display titles tight and flat; never hairline serifs at poster distance.' },
          { label: 'Italic whys', why: 'Reserve italic serif exclusively for the designer’s own reasons.' }
        ],
        presetIdx: 0
      },
      {
        id: 'direction',
        role: 'Direction',
        title: 'The Big Sky, evening',
        img: '/shots/ex-dow-sky-3.webp',
        status: 'exploring',
        why: 'The pale one is the evening. That’s August.',
        presets: [
          { label: 'August mist', why: 'The pale one is the evening. That’s August.' },
          { label: 'Cut paper', why: 'Every leaf is one flat shape, with no outline round it.', status: 'chosen' },
          { label: 'Drop hatching', why: 'Drop fine botanical hatching: it vanishes from across the street.', status: 'dropped' }
        ],
        presetIdx: 0
      }
    ];

    var EXTRA_NOTES = [
      { title: 'Grid rhythm', why: 'Leave one side open so the eye lands on the picture first.' },
      { title: 'Print stock', why: 'Uncoated warm stock holds flat ink without glare.' },
      { title: 'Agent check', why: 'Never introduce a fourth colour without retiring one.' }
    ];

    var state = {
      items: INITIAL.map(function (x) { return { id: x.id, role: x.role, title: x.title, img: x.img, status: x.status, why: x.why, presets: x.presets, presetIdx: x.presetIdx }; }),
      selectedId: 'colour',
      view: 'grid',
      outTab: 'standard',
      tokFmt: 'css',
      contrastPair: 'ink',
      paletteKey: 'emerald',
      boardPositions: null,
      extraNotes: [],
      zTop: 10
    };

    var cardEls = $$('[data-st-card]', studio);
    var viewTabs = $$('[data-st-view]', studio);
    var outTabs = $$('[data-st-out-tab]', studio);
    var dockBtns = $$('[data-st-dock]', studio);
    var tokTabs = $$('[data-st-tok-fmt]', studio);
    var pairBtns = $$('[data-st-pair]', studio);
    var statusBtns = $$('[data-st-set-status]', studio);
    var gridPane = studio.querySelector('[data-st-pane="grid"]');
    var boardPane = studio.querySelector('[data-st-pane="board"]');
    var boardStage = studio.querySelector('[data-st-board]');
    var boardSelected = studio.querySelector('[data-st-board-selected]');
    var inputEl = studio.querySelector('[data-st-input]');
    var activeNameEl = studio.querySelector('[data-st-active-name]');
    var presetsEl = studio.querySelector('[data-st-presets]');
    var tallyEl = studio.querySelector('[data-st-tally]');
    var principlesEl = studio.querySelector('[data-st-principles]');
    var wcagEl = studio.querySelector('[data-st-wcag]');
    var typeTagEl = studio.querySelector('[data-st-type-tag]');
    var typeWhyEl = studio.querySelector('[data-st-type-why]');
    var typeMetaEl = studio.querySelector('[data-st-type-meta]');
    var deadListEl = studio.querySelector('[data-st-dead-list]');
    var codeEl = studio.querySelector('[data-st-code]');
    var copyBtn = studio.querySelector('[data-st-copy]');
    var gardenListEl = studio.querySelector('[data-st-garden-list]');
    var stageEvEl = studio.querySelector('[data-st-stage-ev]');
    var stageGrEl = studio.querySelector('[data-st-stage-gr]');
    var stagePrEl = studio.querySelector('[data-st-stage-pr]');
    var resetBtn = studio.querySelector('[data-st-reset]');
    var boardResetBtn = studio.querySelector('[data-st-board-reset]');
    var addNoteBtn = studio.querySelector('[data-st-add-note]');
    var orbBtn = studio.querySelector('[data-st-orb]');

    var byId = function (id) {
      for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
      return state.items[0];
    };

    var cleanLine = function (t) {
      var s = (t || '').trim();
      if (!s) return 'Unwritten reason.';
      s = s.charAt(0).toUpperCase() + s.slice(1);
      return /[.!?]$/.test(s) ? s : s + '.';
    };

    // Real WCAG 2.1 contrast ratio from hex pair
    var relLum = function (hex) {
      var h = hex.replace('#', '');
      var c = [0, 2, 4].map(function (i) {
        var v = parseInt(h.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    var contrastRatio = function (a, b) {
      var l1 = relLum(a), l2 = relLum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    var inferPalette = function () {
      var cItem = byId('colour');
      var low = (cItem.why || '').toLowerCase();
      if (/\b(vermilion|scarlet|brick|terracotta|rust|warm paper)\b/.test(low)) return PALETTES.vermilion;
      if (/\b(slate|blue|cobalt|indigo|dusk|mist|navy)\b/.test(low)) return PALETTES.slate;
      if (/\b(yellow|ochre|gold|amber|mustard)\b/.test(low)) return PALETTES.ochre;
      if (/\b(night|charcoal|dark ground|obsidian)\b/.test(low)) return PALETTES.nocturne;
      if (/\b(green|emerald|malachite|moss|sage|red on green)\b/.test(low)) return PALETTES.emerald;
      return PALETTES[state.paletteKey] || PALETTES.emerald;
    };

    var defaultBoardPositions = function () {
      var w = boardStage ? boardStage.clientWidth : 520;
      var compact = w < 440;
      if (compact) {
        return {
          colour: { x: 14, y: 14 },
          type: { x: Math.max(166, w - 160), y: 20 },
          direction: { x: 16, y: 174 },
          decision: { x: Math.max(168, w - 156), y: 196 }
        };
      }
      return {
        colour: { x: 24, y: 18 },
        type: { x: Math.max(230, w - 208), y: 26 },
        direction: { x: 42, y: 206 },
        decision: { x: Math.max(250, w - 202), y: 236 }
      };
    };

    var clampBoardPos = function (el, x, y) {
      var sw = boardStage.clientWidth || 520;
      var sh = boardStage.clientHeight || 380;
      var ew = el.offsetWidth || 168;
      var eh = el.offsetHeight || 150;
      return {
        x: Math.max(8, Math.min(sw - ew - 8, x)),
        y: Math.max(8, Math.min(sh - eh - 8, y))
      };
    };

    var makeBoardCard = function (cfg) {
      var card = doc.createElement('div');
      card.className = 'st-bcard' + (cfg.isNote ? ' is-note' : '') + (cfg.id === state.selectedId ? ' is-selected' : '');
      card.setAttribute('data-st-bcard', cfg.id);
      card.tabIndex = 0;
      card.style.zIndex = String(++state.zTop);

      if (cfg.img) {
        var im = doc.createElement('img');
        im.className = 'st-bcard-img';
        im.src = cfg.img;
        im.alt = '';
        im.draggable = false;
        card.appendChild(im);
      }

      var inner = doc.createElement('div');
      inner.className = 'st-bcard-in';

      var top = doc.createElement('div');
      top.className = 'st-bcard-top';
      var title = doc.createElement('strong');
      title.className = 'st-bcard-title';
      title.textContent = cfg.title;
      top.appendChild(title);

      var tag = doc.createElement('span');
      tag.className = 'st-bcard-tag' + (cfg.status === 'chosen' ? ' is-chosen' : cfg.status === 'dropped' ? ' is-dropped' : '');
      tag.textContent = cfg.isNote ? 'Note' : (cfg.status.charAt(0).toUpperCase() + cfg.status.slice(1));
      top.appendChild(tag);

      var why = doc.createElement('i');
      why.className = 'why';
      why.textContent = cfg.why;

      inner.appendChild(top);
      inner.appendChild(why);
      card.appendChild(inner);

      var pos = state.boardPositions[cfg.id] || { x: 24, y: 24 };
      card.style.transform = 'translate3d(' + pos.x + 'px,' + pos.y + 'px,0)';

      var drag = null;
      card.addEventListener('pointerdown', function (e) {
        if (e.button) return;
        e.preventDefault();
        var cur = state.boardPositions[cfg.id] || { x: 24, y: 24 };
        card.style.zIndex = String(++state.zTop);
        drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: cur.x, y0: cur.y, moved: false };
        card.classList.add('is-dragging');
        try { card.setPointerCapture(e.pointerId); } catch (_) {}
      });
      card.addEventListener('pointermove', function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
        var next = clampBoardPos(card, drag.x0 + dx, drag.y0 + dy);
        state.boardPositions[cfg.id] = next;
        card.style.transform = 'translate3d(' + Math.round(next.x) + 'px,' + Math.round(next.y) + 'px,0)';
      });
      var finishDrag = function (e) {
        if (!drag || (e && e.pointerId !== drag.id)) return;
        var wasMoved = drag.moved;
        drag = null;
        card.classList.remove('is-dragging');
        if (!cfg.isNote) {
          state.selectedId = cfg.id;
          render();
          if (!wasMoved && boardSelected) boardSelected.textContent = 'Selected: ' + cfg.title;
        } else if (boardSelected) {
          boardSelected.textContent = 'Selected note: ' + cfg.title;
        }
      };
      card.addEventListener('pointerup', finishDrag);
      card.addEventListener('pointercancel', finishDrag);

      card.addEventListener('keydown', function (e) {
        var step = 14, dx = 0, dy = 0;
        if (e.key === 'ArrowLeft') dx = -step;
        else if (e.key === 'ArrowRight') dx = step;
        else if (e.key === 'ArrowUp') dy = -step;
        else if (e.key === 'ArrowDown') dy = step;
        else if (e.key === 'Enter' && !cfg.isNote) { state.selectedId = cfg.id; render(); return; }
        else return;
        e.preventDefault();
        var cur = state.boardPositions[cfg.id] || { x: 24, y: 24 };
        var next = clampBoardPos(card, cur.x + dx, cur.y + dy);
        state.boardPositions[cfg.id] = next;
        card.style.transform = 'translate3d(' + Math.round(next.x) + 'px,' + Math.round(next.y) + 'px,0)';
      });

      return card;
    };

    var syncBoard = function () {
      if (!boardStage) return;
      if (!state.boardPositions) state.boardPositions = defaultBoardPositions();
      $$('[data-st-bcard]', boardStage).forEach(function (n) { n.remove(); });
      state.items.forEach(function (it) {
        boardStage.appendChild(makeBoardCard({ id: it.id, title: it.title, img: it.img, status: it.status, why: it.why, isNote: false }));
      });
      boardStage.appendChild(makeBoardCard({ id: 'decision', title: 'Two inks & paper', status: 'chosen', why: 'The paper is the third colour.', isNote: true }));
      state.extraNotes.forEach(function (n) {
        boardStage.appendChild(makeBoardCard({ id: n.id, title: n.title, status: 'note', why: n.why, isNote: true }));
      });
    };

    var buildTokens = function (pal) {
      var chosen = state.items.filter(function (x) { return x.status === 'chosen'; });
      var dropped = state.items.filter(function (x) { return x.status === 'dropped'; });
      var cItem = byId('colour'), tItem = byId('type'), dItem = byId('direction');
      if (state.tokFmt === 'figma') {
        return JSON.stringify({
          glasshouse: {
            color: {
              ground: { $type: 'color', $value: pal.ground, $description: cItem.why },
              ink: { $type: 'color', $value: pal.ink },
              accent: { $type: 'color', $value: pal.accent, $description: pal.accentName }
            },
            typography: {
              display: { $type: 'fontFamily', $value: 'ABC Diatype' },
              why: { $type: 'fontFamily', $value: 'ABC Gramercy Fine Italic', $description: tItem.why }
            },
            direction: {
              active: { $type: 'string', $value: dItem.status === 'dropped' ? 'Cut paper' : dItem.title },
              chosenCount: chosen.length,
              deadEnds: dropped.map(function (x) { return x.title; }).concat(['Bodoni hairlines'])
            }
          }
        }, null, 2);
      }
      return [
        '/* Glasshouse — live brand tokens from your whys */',
        ':root {',
        '  --brand-ground: ' + pal.ground + ';   /* ' + pal.groundName + ' */',
        '  --brand-ink: ' + pal.ink + ';      /* ' + pal.inkName + ' */',
        '  --brand-accent: ' + pal.accent + ';   /* ' + pal.accentName + ' */',
        '  --font-display: "ABC Diatype", sans-serif;',
        '  --font-why: "ABC Gramercy Fine", Georgia, serif;',
        '}',
        '/* Cited: ' + chosen.map(function (x) { return x.title; }).join(' · ') + ' */',
        '/* Dead ends: ' + (dropped.length ? dropped.map(function (x) { return x.title; }).join(', ') + ', ' : '') + 'Bodoni hairlines */'
      ].join('\n');
    };

    var render = function () {
      var active = byId(state.selectedId);
      var pal = inferPalette();

      // Update view tabs & dock active state
      viewTabs.forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-st-view') === state.view)); });
      if (gridPane) gridPane.hidden = state.view !== 'grid';
      if (boardPane) boardPane.hidden = state.view !== 'board';
      outTabs.forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-st-out-tab') === state.outTab)); });
      $$('[data-st-out-pane]', studio).forEach(function (p) { p.hidden = p.getAttribute('data-st-out-pane') !== state.outTab; });

      dockBtns.forEach(function (b) {
        var k = b.getAttribute('data-st-dock');
        var on = (k === 'library' && state.view === 'grid' && state.outTab === 'standard')
          || (k === 'board' && state.view === 'board')
          || (k === 'brand' && state.view === 'grid' && state.outTab === 'tokens')
          || (k === 'garden' && state.outTab === 'garden');
        b.classList.toggle('is-on', on);
      });

      // Tally badge
      var cCount = 0, eCount = 0, dCount = 0;
      state.items.forEach(function (x) { if (x.status === 'chosen') cCount++; else if (x.status === 'exploring') eCount++; else dCount++; });
      if (tallyEl) {
        var parts = [];
        if (cCount) parts.push(cCount + ' Chosen');
        if (eCount) parts.push(eCount + ' Exploring');
        if (dCount) parts.push(dCount + ' Dropped');
        tallyEl.textContent = parts.join(' · ');
      }

      // Update Grid cards
      cardEls.forEach(function (card) {
        var id = card.getAttribute('data-st-card');
        var item = byId(id);
        card.classList.toggle('is-selected', id === state.selectedId);
        card.setAttribute('data-st-status', item.status);
        var badge = card.querySelector('[data-st-card-badge]');
        if (badge) {
          badge.textContent = item.status.charAt(0).toUpperCase() + item.status.slice(1);
          badge.className = 'st-badge is-' + item.status;
        }
        var whyEl = card.querySelector('[data-st-card-why]');
        if (whyEl) whyEl.textContent = item.why;
      });

      // Update Why composer
      if (activeNameEl) activeNameEl.textContent = active.title;
      if (inputEl && doc.activeElement !== inputEl) inputEl.value = active.why;
      statusBtns.forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-st-set-status') === active.status); });
      if (presetsEl) {
        $$('button[data-st-preset]', presetsEl).forEach(function (btn, idx) {
          var p = active.presets[idx];
          if (!p) return;
          btn.textContent = p.label;
          btn.classList.toggle('is-on', active.why.trim() === p.why.trim());
        });
      }

      // Update Cited Principles
      if (principlesEl) {
        principlesEl.innerHTML = '';
        var live = state.items.filter(function (x) { return x.status !== 'dropped'; });
        if (!live.length) {
          var emptyLi = doc.createElement('li');
          var emptyP = doc.createElement('p');
          emptyP.className = 'st-p-text';
          emptyP.textContent = 'Every reference is currently marked Dropped. Mark one Chosen to restore a principle.';
          emptyLi.appendChild(emptyP);
          principlesEl.appendChild(emptyLi);
        } else {
          live.forEach(function (item) {
            var li = doc.createElement('li');
            if (item.id === state.selectedId) li.className = 'is-active';
            var p = doc.createElement('p');
            p.className = 'st-p-text';
            p.textContent = cleanLine(item.why);
            var cite = doc.createElement('button');
            cite.type = 'button';
            cite.className = 'st-cite';
            cite.setAttribute('data-st-cite', item.id);
            cite.textContent = '\u21b5 ' + item.title;
            cite.addEventListener('click', function () {
              state.selectedId = item.id;
              render();
              var targetCard = studio.querySelector('[data-st-card="' + item.id + '"]');
              if (targetCard) {
                targetCard.classList.add('is-cited');
                setTimeout(function () { targetCard.classList.remove('is-cited'); }, 650);
              }
              if (state.view === 'board') syncBoard();
            });
            li.appendChild(p);
            li.appendChild(cite);
            principlesEl.appendChild(li);
          });
        }
      }

      // Update Colour Swatches & Live WCAG Contrast
      var swGround = studio.querySelector('[data-st-sw="ground"]');
      var swInk = studio.querySelector('[data-st-sw="ink"]');
      var swAccent = studio.querySelector('[data-st-sw="accent"]');
      var valGround = studio.querySelector('[data-st-val="ground"]');
      var valInk = studio.querySelector('[data-st-val="ink"]');
      var valAccent = studio.querySelector('[data-st-val="accent"]');
      if (swGround) swGround.style.setProperty('--sw', pal.ground);
      if (swInk) swInk.style.setProperty('--sw', pal.ink);
      if (swAccent) swAccent.style.setProperty('--sw', pal.accent);
      if (valGround) valGround.textContent = pal.ground;
      if (valInk) valInk.textContent = pal.ink;
      if (valAccent) valAccent.textContent = pal.accent;

      var fg = state.contrastPair === 'accent' ? pal.accent : pal.ink;
      var ratio = contrastRatio(fg, pal.ground);
      var grade = ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'AA Large' : 'Low';
      if (wcagEl) {
        wcagEl.textContent = grade + ' · ' + ratio.toFixed(1) + ':1';
        wcagEl.classList.toggle('is-warn', ratio < 4.5);
      }
      pairBtns.forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-st-pair') === state.contrastPair); });

      // Update Type Specimen
      var tItem = byId('type');
      if (typeTagEl) typeTagEl.textContent = tItem.status.charAt(0).toUpperCase() + tItem.status.slice(1);
      if (typeWhyEl) typeWhyEl.textContent = cleanLine(tItem.why);
      if (typeMetaEl) {
        typeMetaEl.textContent = /cut|tight|flat|display/i.test(tItem.why)
          ? 'ABC Diatype display (-0.036em) · Gramercy Fine italic why'
          : 'ABC Diatype headings · Caslon small print · Gramercy Fine why';
      }

      // Update Dead Ends
      if (deadListEl) {
        deadListEl.innerHTML = '';
        var dropped = state.items.filter(function (x) { return x.status === 'dropped'; });
        dropped.forEach(function (d) {
          var li = doc.createElement('li');
          var s = doc.createElement('s'); s.textContent = d.title;
          var sp = doc.createElement('span'); sp.textContent = ' — ' + cleanLine(d.why);
          li.appendChild(s); li.appendChild(sp);
          deadListEl.appendChild(li);
        });
        var base = doc.createElement('li');
        var bs = doc.createElement('s'); bs.textContent = 'Bodoni hairlines';
        var bsp = doc.createElement('span'); bsp.textContent = ' — hairlines vanish at twenty metres.';
        base.appendChild(bs); base.appendChild(bsp);
        deadListEl.appendChild(base);
      }

      // Update Tokens
      tokTabs.forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-st-tok-fmt') === state.tokFmt)); });
      if (codeEl) codeEl.textContent = buildTokens(pal);

      // Update Digital Garden preview
      if (stageEvEl) stageEvEl.textContent = 'Evergreen (' + cCount + ')';
      if (stageGrEl) stageGrEl.textContent = 'Growing (' + eCount + ')';
      if (stagePrEl) stagePrEl.textContent = 'Private dead ends (' + (dCount + 1) + ')';
      if (gardenListEl) {
        gardenListEl.innerHTML = '';
        state.items.filter(function (x) { return x.status !== 'dropped'; }).forEach(function (item) {
          var li = doc.createElement('li');
          var head = doc.createElement('div');
          head.className = 'st-garden-item-head';
          var st = doc.createElement('strong'); st.textContent = item.title;
          var sp = doc.createElement('span'); sp.textContent = item.status === 'chosen' ? 'Evergreen' : 'Growing';
          head.appendChild(st); head.appendChild(sp);
          var w = doc.createElement('i'); w.className = 'why'; w.textContent = cleanLine(item.why);
          li.appendChild(head); li.appendChild(w);
          gardenListEl.appendChild(li);
        });
      }

      if (boardSelected) boardSelected.textContent = 'Selected: ' + active.title;
      if (state.view === 'board') syncBoard();
    };

    // Card selection
    cardEls.forEach(function (card) {
      var pick = function () {
        state.selectedId = card.getAttribute('data-st-card');
        render();
      };
      card.addEventListener('click', pick);
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });

    // Live typing of Why
    if (inputEl) {
      inputEl.addEventListener('input', function () {
        var active = byId(state.selectedId);
        active.why = inputEl.value;
        render();
      });
    }

    // Status switcher (Chosen / Exploring / Dropped)
    statusBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var active = byId(state.selectedId);
        active.status = btn.getAttribute('data-st-set-status');
        render();
      });
    });

    // Editorial Preset chips
    if (presetsEl) {
      $$('button[data-st-preset]', presetsEl).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = +btn.getAttribute('data-st-preset');
          var active = byId(state.selectedId);
          var preset = active.presets[idx];
          if (!preset) return;
          active.why = preset.why;
          if (preset.palette) state.paletteKey = preset.palette;
          if (preset.status) active.status = preset.status;
          if (inputEl) inputEl.value = active.why;
          render();
        });
      });
    }

    // View mode tabs (Grid / Board)
    viewTabs.forEach(function (t) {
      t.addEventListener('click', function () {
        state.view = t.getAttribute('data-st-view');
        render();
      });
    });

    // Output tabs (Brand Standard / Tokens / Digital Garden)
    outTabs.forEach(function (t) {
      t.addEventListener('click', function () {
        state.outTab = t.getAttribute('data-st-out-tab');
        render();
      });
    });

    // Contrast pair toggle
    pairBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        state.contrastPair = b.getAttribute('data-st-pair');
        render();
      });
    });

    // Token format toggle & Copy
    tokTabs.forEach(function (t) {
      t.addEventListener('click', function () {
        state.tokFmt = t.getAttribute('data-st-tok-fmt');
        render();
      });
    });
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var text = codeEl ? codeEl.textContent : '';
        var done = function () { copyBtn.textContent = 'Copied'; setTimeout(function () { copyBtn.textContent = 'Copy tokens'; }, 1400); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
        else done();
      });
    }

    // Add board note helper
    var addNote = function () {
      if (state.extraNotes.length >= EXTRA_NOTES.length) return;
      var src = EXTRA_NOTES[state.extraNotes.length];
      var nid = 'note-' + (state.extraNotes.length + 1);
      if (!state.boardPositions) state.boardPositions = defaultBoardPositions();
      state.boardPositions[nid] = { x: 110 + state.extraNotes.length * 36, y: 112 + state.extraNotes.length * 26 };
      state.extraNotes.push({ id: nid, title: src.title, why: src.why });
      if (state.view !== 'board') state.view = 'board';
      render();
    };
    if (addNoteBtn) addNoteBtn.addEventListener('click', addNote);

    // Reset arrangement / Reset specimen
    if (boardResetBtn) {
      boardResetBtn.addEventListener('click', function () {
        state.extraNotes = [];
        state.boardPositions = defaultBoardPositions();
        syncBoard();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.items = INITIAL.map(function (x) { return { id: x.id, role: x.role, title: x.title, img: x.img, status: x.status, why: x.why, presets: x.presets, presetIdx: x.presetIdx }; });
        state.selectedId = 'colour';
        state.paletteKey = 'emerald';
        state.contrastPair = 'ink';
        state.extraNotes = [];
        state.boardPositions = defaultBoardPositions();
        if (inputEl) inputEl.value = state.items[0].why;
        render();
      });
    }

    // Floating Capsule Dock + Detached Emerald + Orb
    dockBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-st-dock');
        if (k === 'library') { state.view = 'grid'; state.outTab = 'standard'; }
        else if (k === 'board') { state.view = 'board'; }
        else if (k === 'brand') { state.view = 'grid'; state.outTab = state.outTab === 'tokens' ? 'standard' : 'tokens'; }
        else if (k === 'garden') { state.outTab = 'garden'; }
        render();
      });
    });
    if (orbBtn) {
      orbBtn.addEventListener('click', function () {
        if (state.view === 'board') {
          addNote();
        } else if (inputEl) {
          inputEl.focus();
          inputEl.select();
        }
      });
    }

    win.addEventListener('resize', function () {
      if (state.view === 'board' && state.boardPositions) {
        $$('[data-st-bcard]', boardStage).forEach(function (card) {
          var id = card.getAttribute('data-st-bcard');
          var cur = state.boardPositions[id];
          if (!cur) return;
          var clamped = clampBoardPos(card, cur.x, cur.y);
          state.boardPositions[id] = clamped;
          card.style.transform = 'translate3d(' + Math.round(clamped.x) + 'px,' + Math.round(clamped.y) + 'px,0)';
        });
      }
    });

    render();
  });

  // Direction piles: clicking or activating a pile fans it and reads its Glasshouse rationale.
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
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(li); } });
    });
  });

  // Live MCP snippet switcher inside the "your agents" sheet.
  $$('[data-mcp]').forEach(function (box) {
    var out = box.querySelector('[data-mcp-out]'), copyBtn = box.querySelector('[data-mcp-copy]');
    var tabs = Array.prototype.slice.call(box.querySelectorAll('[data-mcp-tab]'));
    var views = {
      standards: 'ghast.get_standards({ project: "Glasshouse" })\n\nprinciples:\n  - One flower in red does more than a bed of them.  [Folly or Saintliness, Reed]\n  - Every colour has a job.                          [Euclid, Byrne]\n  - Every leaf is one shape, with no line round it.  [Botanical Study, Delany]\n\ndirection: Cut paper (chosen) · Botanical line (let go)',
      check: 'ghast.check_plan({ project: "Glasshouse", plan: "Add fine botanical hatching behind titles" })\n\nstatus: conflicts_with_dead_end\nreason: Botanical line was let go — fine hatching vanished from across the room.\nsuggestion: Keep flat cut-paper shapes with one clear focal colour.',
      dead: 'ghast.dead_ends({ project: "Glasshouse" })\n\nlet_go:\n  - Botanical line — too much fine hatching lost clarity at poster distance.\n  - Multi-colour gradients — every colour needs one flat job, not a blend.'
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

  // Reveals: what is on screen at load is simply there; the rest comes up in place as it is reached.
  var rs = $$('[data-r]');
  rs.forEach(function (el) { if (el.getBoundingClientRect().top < vh() * 0.92) el.classList.add('in', 'now'); });
  if ('IntersectionObserver' in win) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -10% 0px' });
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

/*
 * Designer guided tour (coach marks) for first-time visitors.
 *
 * Each step spotlights a real part of the designer (a cut-out in a dimmed
 * backdrop with a lime ring) and shows a small card: title, a sentence or
 * two, "N of M", Back / Next, "Skip tour" and "Don't show this again".
 * Esc skips, ← / → move. On phones (< 640px) the card sits at the bottom of
 * the screen (or the top when the highlighted part is low on the screen).
 *
 * Storage: localStorage "dn-tour-v1" = { status: "done" | "optout" | "skipped", skips, at }.
 * It starts by itself once per browser for new visitors (again on a later
 * visit after a plain "Skip tour", at most twice), never after it was
 * finished or "Don't show this again" was ticked. It doesn't start on deep
 * links into a flow (?style=, ?template=, ?ai=, ?draft=, ?designSystem=,
 * ?mockup=, ?from=…), inside an iframe / ?embed=1, with ?tour=0, or while a
 * dialog is open. ?tour=1 starts it. The toolbar's "Take the tour" button
 * (and the phone "More" menu) replays it any time: dnStartTour(true).
 */
(function () {
  'use strict';
  var KEY = 'dn-tour-v1';
  var SESSION_KEY = 'dn-tour-shown';
  var Z = 10000;

  function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  function $(sel) { return document.querySelector(sel); }
  function visible(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05;
  }
  function phone() { return window.innerWidth < 1024; }
  function narrow() { return window.innerWidth < 640; }
  function tee() {
    try { return typeof isGeneric === 'function' && isGeneric(currentProduct) && typeof genUsesLocations === 'function' && genUsesLocations(); } catch (e) { return false; }
  }

  // ── Steps ────────────────────────────────────────────────────────────────
  // target(): the element to spotlight (the first visible one wins).
  function first() {
    for (var i = 0; i < arguments.length; i++) { var el = typeof arguments[i] === 'string' ? $(arguments[i]) : arguments[i]; if (visible(el)) return el; }
    return null;
  }
  var STEPS = [
    {
      id: 'product',
      target: function () { return first('#tool-swap'); },
      title: 'Pick your product and size',
      text: function () { return phone()
        ? 'Products (and the Size, Color and Qty buttons under the tools) set the product, size, color and quantity. Your price updates as you go.'
        : 'Products is where you choose the product, size, color, quantity and print options. Your price updates as you go.'; }
    },
    { id: 'templates', target: function () { return first('#tool-designs'); }, title: 'Start from a template', text: 'Templates are ready-made layouts. Every part becomes a layer you can change.' },
    { id: 'styles', target: function () { return first('#tool-styles'); }, title: 'Try a style', text: 'Styles add a look, like monogram, vintage or retro, as layers on top of your design.' },
    { id: 'text', target: function () { return first('#tool-text'); }, title: 'Add text', text: 'Add headings and words, then pick fonts, colors, outlines and arches.' },
    { id: 'image', target: function () { return first('#tool-image'); }, title: 'Upload your logo or photo', text: 'Add Image uploads a logo, photo or artwork from your device.' },
    { id: 'shapes', target: function () { return first('#tool-shapes'); }, title: 'Shapes and icons', text: 'Add shapes, icons and patterns. Each one is its own layer.' },
    { id: 'ai', target: function () { return first('#tool-ai'); }, title: 'AI Design', text: 'Describe what you want (or show an example) and AI Design drafts it for you to edit.' },
    {
      id: 'canvas',
      target: function () { return first('#card-svg'); },
      title: 'Edit on the canvas',
      text: function () { return phone()
        ? 'Tap a layer to select it, drag to move it, pull a corner to resize and use the round handle to rotate. Tap an empty spot to deselect.'
        : 'Click a layer to select it, drag to move it, pull a corner to resize and use the round handle to rotate. Shift-click to select several. Click an empty spot to deselect.'; }
    },
    { id: 'layers', target: function () { return first('#tool-layers'); }, title: 'Layers', text: 'See every layer: show or hide it, lock it, drag to reorder, or select several to move, scale and align them together.' },
    { id: 'history', target: function () { return first('#tool-history'); }, title: 'History', text: 'Every change you make this session is listed here. Click one to go back to it.' },
    {
      id: 'locations',
      when: function () { return visible($('#loc-switcher')) || visible($('#side-switcher')); },
      target: function () { return first('#loc-switcher', '#side-switcher'); },
      title: function () { return tee() ? 'Front, back and sleeves' : 'Front and back'; },
      text: function () {
        var copy = visible($('#dn-side-copy')) ? ' “Copy to back” puts the same design on the other side (Undo takes it back).' : '';
        return (tee()
          ? 'Switch between print locations here. A “+” location, like + Back, adds a print there and its price.'
          : 'Switch sides here to design the front and the back.') + copy;
      }
    },
    {
      id: 'others',
      when: function () { return !phone() && visible($('#pp-col')); },
      target: function () { return first('#pp-col'); },
      title: 'Your design on other products',
      text: 'Hover a product to see it bigger, or click it to switch and keep your design. Drag the column’s left edge to make the cards bigger. The tools panel on the left resizes the same way.'
    },
    {
      id: 'preview',
      target: function () { return phone() ? first('#tb-mob-tools-btn') : first('#tb-mockup-btn'); },
      title: 'See it for real',
      text: function () { return phone()
        ? 'More has the photorealistic mockup, rulers, zoom and specs.'
        : 'Mockup shows your design photographed on the real product.'; }
    },
    { id: 'save', target: function () { return first('#tool-saved'); }, title: 'Save your design', text: 'Designs saves your work to your account and keeps your saved and AI designs in one place.' },
    {
      id: 'cart',
      target: function () { return phone() ? first('#mobile-cart-bar', '#mobile-cart-btn') : first('#tb-done-btn'); },
      title: 'Price and Add to cart',
      text: function () { return phone()
        ? 'Your total is always here. Tap Add to Cart when you are happy with your design.'
        : 'Your price is always on Done. Click it to add your design to the cart.'; }
    },
    { id: 'again', target: function () { return first('#tb-tour-btn'); }, title: 'Take the tour again', text: 'That’s it! Click here anytime to see this tour again.' }
  ];

  // ── DOM ───────────────────────────────────────────────────────────────────
  var root, hole, card, live, state = null;

  function css() {
    if ($('#dn-tour-css')) return;
    var s = document.createElement('style');
    s.id = 'dn-tour-css';
    s.textContent = [
      '#dn-tour{position:fixed;inset:0;z-index:' + Z + ';font-family:Inter,system-ui,-apple-system,sans-serif;}',
      '#dn-tour .dt-block{position:fixed;inset:0;background:transparent;}',
      '#dn-tour .dt-hole{position:fixed;border-radius:10px;box-shadow:0 0 0 3px #a3e635,0 0 0 9999px rgba(9,9,11,.58);transition:left .22s ease,top .22s ease,width .22s ease,height .22s ease;pointer-events:none;}',
      '#dn-tour .dt-hole.dt-none{box-shadow:0 0 0 9999px rgba(9,9,11,.58);width:0;height:0;}',
      '#dn-tour .dt-card{position:fixed;width:320px;max-width:calc(100vw - 24px);background:#fff;color:#18181b;border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.28);padding:16px 16px 14px;outline:none;transition:left .22s ease,top .22s ease;}',
      '#dn-tour.dt-dark .dt-card{background:#18181b;color:#f4f4f5;border:1px solid #3f3f46;}',
      '#dn-tour .dt-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}',
      '#dn-tour .dt-count{font-size:11px;font-weight:700;letter-spacing:.02em;background:#ecfccb;color:#3f6212;border-radius:999px;padding:3px 8px;}',
      '#dn-tour.dt-dark .dt-count{background:#365314;color:#d9f99d;}',
      '#dn-tour .dt-skip{border:none;background:none;color:#71717a;font-weight:600;font-size:12px;line-height:1;font-family:inherit;cursor:pointer;padding:4px;}',
      '#dn-tour .dt-skip:hover{color:#18181b;text-decoration:underline;}',
      '#dn-tour.dt-dark .dt-skip:hover{color:#fff;}',
      '#dn-tour .dt-title{font-size:15.5px;font-weight:700;margin:2px 0 5px;line-height:1.3;}',
      '#dn-tour .dt-text{font-size:13px;line-height:1.5;color:#52525b;margin:0 0 12px;}',
      '#dn-tour.dt-dark .dt-text{color:#d4d4d8;}',
      '#dn-tour .dt-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}',
      '#dn-tour .dt-opt{display:flex;align-items:center;gap:6px;font-size:12px;color:#71717a;cursor:pointer;user-select:none;}',
      '#dn-tour .dt-opt input{width:15px;height:15px;accent-color:#18181b;margin:0;}',
      '#dn-tour .dt-btns{display:flex;gap:6px;margin-left:auto;}',
      '#dn-tour .dt-btn{border:1px solid #e4e4e7;background:#fff;color:#18181b;border-radius:8px;padding:8px 13px;font-weight:600;font-size:13px;line-height:1;font-family:inherit;cursor:pointer;}',
      '#dn-tour .dt-btn:hover{background:#f4f4f5;}',
      '#dn-tour .dt-btn[disabled]{opacity:.4;cursor:default;}',
      '#dn-tour .dt-btn.dt-next{background:#18181b;border-color:#18181b;color:#fff;}',
      '#dn-tour .dt-btn.dt-next:hover{background:#27272a;}',
      '#dn-tour.dt-dark .dt-btn{background:#27272a;border-color:#3f3f46;color:#f4f4f5;}',
      '#dn-tour.dt-dark .dt-btn.dt-next{background:#a3e635;border-color:#a3e635;color:#18181b;}',
      '#dn-tour .dt-btn:focus-visible,#dn-tour .dt-skip:focus-visible,#dn-tour .dt-opt input:focus-visible{outline:2px solid #2563eb;outline-offset:2px;}',
      '#dn-tour .dt-dots{display:flex;gap:4px;margin:0 0 12px;}',
      '#dn-tour .dt-dots i{width:6px;height:6px;border-radius:999px;background:#e4e4e7;display:block;}',
      '#dn-tour .dt-dots i.on{background:#18181b;width:14px;}',
      '#dn-tour.dt-dark .dt-dots i{background:#3f3f46;}#dn-tour.dt-dark .dt-dots i.on{background:#a3e635;}',
      '#dn-tour .dt-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;}',
      '@media (max-width:639px){#dn-tour .dt-card{left:12px!important;right:12px;width:auto;}#dn-tour .dt-title{font-size:15px;}}',
      '@media (prefers-reduced-motion:reduce){#dn-tour .dt-hole,#dn-tour .dt-card{transition:none;}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function build() {
    css();
    root = document.createElement('div');
    root.id = 'dn-tour';
    root.className = 'dn-tour-on';
    root.innerHTML =
      '<div class="dt-block"></div>' +
      '<div class="dt-hole"></div>' +
      '<div class="dt-card" role="dialog" aria-modal="true" aria-labelledby="dt-title" aria-describedby="dt-text" tabindex="-1">' +
        '<div class="dt-top"><span class="dt-count"></span><button type="button" class="dt-skip">Skip tour</button></div>' +
        '<div class="dt-title" id="dt-title"></div>' +
        '<p class="dt-text" id="dt-text"></p>' +
        '<div class="dt-dots" aria-hidden="true"></div>' +
        '<div class="dt-foot">' +
          '<label class="dt-opt"><input type="checkbox" class="dt-never"> Don\u2019t show this again</label>' +
          '<div class="dt-btns"><button type="button" class="dt-btn dt-back">Back</button><button type="button" class="dt-btn dt-next">Next</button></div>' +
        '</div>' +
        '<div class="dt-sr" aria-live="polite"></div>' +
      '</div>';
    document.body.appendChild(root);
    hole = root.querySelector('.dt-hole');
    card = root.querySelector('.dt-card');
    live = root.querySelector('.dt-sr');
    root.querySelector('.dt-skip').onclick = function () { end('skip'); };
    root.querySelector('.dt-back').onclick = function () { go(-1); };
    root.querySelector('.dt-next').onclick = function () { go(1); };
    root.querySelector('.dt-block').addEventListener('click', function (e) { e.stopPropagation(); });
    try { if (typeof dnIsDark !== 'undefined' && dnIsDark) root.classList.add('dt-dark'); } catch (e) {}
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
  }

  function onKey(e) {
    if (!state) return;
    var k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); end('skip'); return; }
    if (k === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); go(1); return; }
    if (k === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(-1); return; }
    if (k === 'Tab') {
      // Keep focus inside the card.
      var f = [].slice.call(card.querySelectorAll('button:not([disabled]), input'));
      if (!f.length) return;
      var i = f.indexOf(document.activeElement);
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      return;
    }
    // Block the designer's own shortcuts (Delete, arrows, Ctrl+Z…) while the tour is open.
    if (k !== 'Enter' && k !== ' ' && !card.contains(e.target)) e.stopPropagation();
  }

  function val(v) { return typeof v === 'function' ? v() : v; }

  function steps() { return STEPS.filter(function (s) { return !s.when || s.when(); }); }

  function show(i, dir) {
    var list = state.steps;
    // Skip a step whose part isn't on screen (e.g. no location tabs for this product).
    while (i >= 0 && i < list.length && !list[i].target()) i += dir || 1;
    if (i < 0) i = 0;
    if (i >= list.length) { end('done'); return; }
    state.i = i;
    var s = list[i];
    var el = s.target();
    state.el = el;
    if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {} }
    var visibleSteps = list.filter(function (x) { return !!x.target(); });
    var n = visibleSteps.indexOf(s) + 1, m = visibleSteps.length;
    root.querySelector('.dt-count').textContent = n + ' of ' + m;
    root.querySelector('.dt-title').textContent = val(s.title);
    root.querySelector('.dt-text').textContent = val(s.text);
    root.querySelector('.dt-dots').innerHTML = visibleSteps.map(function (x) { return '<i' + (x === s ? ' class="on"' : '') + '></i>'; }).join('');
    root.querySelector('.dt-back').disabled = n <= 1;
    var next = root.querySelector('.dt-next');
    next.textContent = n >= m ? 'Done' : 'Next';
    live.textContent = 'Step ' + n + ' of ' + m + ': ' + val(s.title);
    place();
    setTimeout(place, 260);
    next.focus({ preventScroll: true });
  }

  function place() {
    if (!state || !root) return;
    var el = state.el;
    var vw = window.innerWidth, vh = window.innerHeight, pad = 6, gap = 12, m = 12;
    var r = el && visible(el) ? el.getBoundingClientRect() : null;
    if (r) {
      var x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
      var w = Math.min(vw - 8, r.right + pad) - x, h = Math.min(vh - 8, r.bottom + pad) - y;
      hole.classList.remove('dt-none');
      hole.style.left = x + 'px'; hole.style.top = y + 'px'; hole.style.width = w + 'px'; hole.style.height = h + 'px';
      r = { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h };
    } else {
      hole.classList.add('dt-none');
      hole.style.left = vw / 2 + 'px'; hole.style.top = vh / 2 + 'px';
    }
    var cw = card.offsetWidth, ch = card.offsetHeight;
    var left, top;
    if (narrow()) {
      // Phones: a bottom card, or a top card when the highlighted part is low on the screen.
      var low = r && (r.top + r.height / 2) > vh * 0.55;
      top = low ? m + 44 : vh - ch - m - (visible($('#mobile-cart-bar')) && !(r && r.bottom > vh - 80) ? 64 : 0);
      if (!low && r && top < r.bottom + gap && r.top > ch + 2 * m + 44) top = m + 44;
      card.style.left = m + 'px';
      card.style.top = Math.max(m, top) + 'px';
      return;
    }
    if (!r) { left = (vw - cw) / 2; top = (vh - ch) / 2; }
    else {
      var fits = {
        right: r.right + gap + cw <= vw - m,
        left: r.left - gap - cw >= m,
        bottom: r.bottom + gap + ch <= vh - m,
        top: r.top - gap - ch >= m
      };
      var big = r.width > vw * 0.45 || r.height > vh * 0.6;
      var order = big ? ['right', 'left', 'bottom', 'top'] : r.width < 90 && r.left < vw / 3 ? ['right', 'bottom', 'top', 'left'] : ['bottom', 'top', 'right', 'left'];
      var side = order.filter(function (o) { return fits[o]; })[0];
      if (side === 'right') { left = r.right + gap; top = r.top + r.height / 2 - ch / 2; }
      else if (side === 'left') { left = r.left - gap - cw; top = r.top + r.height / 2 - ch / 2; }
      else if (side === 'bottom') { left = r.left + r.width / 2 - cw / 2; top = r.bottom + gap; }
      else if (side === 'top') { left = r.left + r.width / 2 - cw / 2; top = r.top - gap - ch; }
      else { left = vw - cw - m; top = vh - ch - m; } // nothing fits: bottom-right corner, over the target
    }
    card.style.left = Math.max(m, Math.min(vw - cw - m, left)) + 'px';
    card.style.top = Math.max(m, Math.min(vh - ch - m, top)) + 'px';
  }

  function go(d) {
    if (!state) return;
    var i = state.i + d;
    if (i < 0) return;
    // Skip steps with nothing to show, in the direction of travel.
    while (i >= 0 && i < state.steps.length && !state.steps[i].target()) i += d;
    if (i < 0) return;
    if (i >= state.steps.length) { end('done'); return; }
    show(i, d);
  }

  function end(how) {
    if (!state) return;
    var never = root.querySelector('.dt-never').checked;
    var prev = read() || {};
    if (never) write({ status: 'optout', at: Date.now() });
    else if (how === 'done') write({ status: 'done', at: Date.now() });
    else if (prev.status !== 'done' && prev.status !== 'optout') write({ status: 'skipped', skips: (prev.skips || 0) + 1, at: Date.now() });
    var back = state.focus;
    state = null;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', place);
    document.removeEventListener('scroll', place, true);
    if (root) root.remove();
    root = null;
    if (back && back.focus && back.isConnected) { try { back.focus({ preventScroll: true }); } catch (e) {} }
  }

  function closeOverlays() {
    try { if (typeof closeMobileFlyout === 'function') closeMobileFlyout(); } catch (e) {}
    try { if (typeof closeMobToolsMenu === 'function') closeMobToolsMenu(); } catch (e) {}
    try { if (typeof selectLayer === 'function') selectLayer(-1, false); } catch (e) {}
  }

  /** Start the tour. force: replay even if it was finished or turned off. */
  function start(force) {
    if (state) return;
    var list = steps();
    if (!list.length) return;
    closeOverlays();
    try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (e) {}
    build();
    state = { steps: list, i: 0, el: null, focus: document.activeElement, forced: !!force };
    // Replays keep the box ticked if they had opted out, so replaying doesn't undo it by accident.
    var prev = read();
    if (prev && prev.status === 'optout') root.querySelector('.dt-never').checked = true;
    show(0, 1);
  }
  window.dnStartTour = start;

  // ── Auto start ───────────────────────────────────────────────────────────
  function modalOpen() {
    var sel = '.dn-backdrop.open, .dn-backdrop.show, [role="dialog"][aria-modal="true"], #dn-cart-drawer.open, #mobile-flyout.open, #dn-mob-tools-menu.open';
    var els = document.querySelectorAll(sel);
    for (var i = 0; i < els.length; i++) if (visible(els[i])) return true;
    return false;
  }
  function deepLinked() {
    var q = new URLSearchParams(location.search);
    if (q.get('tour') === '0') return true;
    var keys = ['style', 'template', 'ai', 'draft', 'designSystem', 'mockup', 'from', 'embed'];
    for (var i = 0; i < keys.length; i++) if (q.has(keys[i])) return true;
    try { if (window.self !== window.top) return true; } catch (e) { return true; }
    return false;
  }
  function shouldAuto() {
    var q = new URLSearchParams(location.search);
    if (q.get('tour') === '1') return true;
    if (deepLinked()) return false;
    var s = read();
    if (s && (s.status === 'done' || s.status === 'optout')) return false;
    if (s && s.status === 'skipped' && (s.skips || 0) >= 2) return false;
    try { if (sessionStorage.getItem(SESSION_KEY)) return false; } catch (e) {}
    return true;
  }
  function ready() {
    try {
      return typeof designerBooting !== 'undefined' && !designerBooting && !!currentProduct && visible($('#card-svg'));
    } catch (e) { return false; }
  }
  function autoStart() {
    if (!shouldAuto()) return;
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (tries > 60) { clearInterval(t); return; } // ~30 s
      if (!ready()) return;
      if (modalOpen()) return;
      clearInterval(t);
      setTimeout(function () { if (!modalOpen() && !state) start(false); }, 900);
    }, 500);
  }
  if (document.readyState === 'complete') autoStart();
  else window.addEventListener('load', autoStart);
})();

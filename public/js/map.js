// =====================================================================================================
// public/js/map.js: the "Where We Work" map. Loaded only on /where-we-work.
//
// The page already lists every place with its numbers and photos (views/where-we-work.ejs). This script ADDS:
//   1. the map (Leaflet, self-hosted in /vendor/leaflet) with one labelled marker per place, showing each pillar's icon
//   2. pillar filter buttons that filter the markers and the list together
//   3. a details panel: left of the map on a wide screen, a bottom sheet on a phone. Focus moves into it and back.
//   4. a photo viewer (<dialog>) for the thumbnails
//   5. full screen: the map fills the window, the page stops scrolling (the mouse wheel zooms the map instead), and
//      the places panel floats over the map on the left. Escape or the same button leaves it.
// If Leaflet does not load, or the map tiles (OpenStreetMap, an outside service) fail, the list and panels still work.
// Plain ES5-style code on purpose: no build step, and it runs on old phone browsers.
// =====================================================================================================
(function () {
  var root = document.querySelector('[data-map-root]');
  var dataEl = document.getElementById('map-data');
  if (!root || !dataEl) return;
  var data;
  try { data = JSON.parse(dataEl.textContent); } catch (e) { return; }

  var side = root.querySelector('[data-map-side]');
  var listWrap = root.querySelector('[data-site-list-wrap]');
  var status = root.querySelector('[data-map-status]');
  var filtersEl = root.querySelector('[data-filters]');
  var panels = root.querySelectorAll('[data-site-panel]');
  var markers = {};          // site id -> Leaflet marker
  var lastOpener = null;     // the element to give focus back to when the panel closes
  var openId = null;
  var filter = 'all';

  // Pillar code -> its icon's SVG, copied from the <template> elements the server drew (never built from free text).
  var pillarIcon = {};
  data.pillars.forEach(function (p) {
    var t = document.querySelector('template[data-pillar-icon="' + p.code + '"]');
    pillarIcon[p.code] = t ? t.innerHTML : '';
  });

  root.classList.add('is-enhanced');           // CSS: panels collapse into one-at-a-time mode
  filtersEl.hidden = false;
  Array.prototype.forEach.call(root.querySelectorAll('[data-close-panel]'), function (b) { b.hidden = false; });

  // ---- 1. The map --------------------------------------------------------------------------------------------------
  var map = null;
  var mapEl = document.getElementById('map');
  if (window.L && mapEl) {
    mapEl.hidden = false;
    map = L.map(mapEl, {
      scrollWheelZoom: false,                  // scrolling the page should scroll the page, not zoom the map
      zoomSnap: 0.5,
      zoomControl: false,                      // added bottom right below: the places panel covers the top left in full screen
      attributionControl: true,
    });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // OpenStreetMap's tile policy asks for attribution and a Referer header. Our site sends "no-referrer" everywhere
    // (helmet's default), so the tiles alone ask the browser to send our origin.
    var tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    var loaded = 0;
    var failed = 0;
    tiles.on('tileload', function () { loaded += 1; });
    tiles.on('tileerror', function () {
      failed += 1;
      // One message, once. The markers still show on a plain background, and the list beside the map has everything.
      if (failed === 1 || loaded === 0) {
        mapEl.classList.add('tiles-failed');
        status.textContent = 'The map background could not load. Every place is still listed beside the map.';
      }
    });

    var bounds = [];
    data.sites.forEach(function (s) {
      var icons = s.pillars.map(function (c) { return '<span class="map-pin-icon">' + (pillarIcon[c] || '') + '</span>'; }).join('');
      var marker = L.marker([s.lat, s.lng], {
        title: s.name + ', ' + s.province,     // the marker's accessible name and hover text
        alt: s.name,
        keyboard: true,                         // Tab reaches it; Enter opens it
        riseOnHover: true,
        icon: L.divIcon({
          className: 'map-pin-wrap',
          iconSize: null,
          iconAnchor: [9, 14],
          html: '<span class="map-pin"><span class="map-pin-icons">' + icons + '</span><span class="map-pin-label">' + escapeHtml(s.name) + '</span></span>',
        }),
      }).addTo(map);
      marker.on('click', function () { openSite(s.id, marker.getElement()); });
      // Leaflet makes the marker focusable (tabindex, role="button") but Enter does nothing in 1.9, so a keyboard user
      // could reach a place and not open it. Enter and Space open it, like a real button.
      var bindKeys = function () {
        var el = marker.getElement();
        if (!el || el.getAttribute('data-keys')) return;
        el.setAttribute('data-keys', '1');
        el.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openSite(s.id, el); }
        });
      };
      marker.on('add', bindKeys);       // again after a filter takes the marker off the map and puts it back
      bindKeys();
      markers[s.id] = marker;
      bounds.push([s.lat, s.lng]);
    });
    // Frame every place, with room for the labels. One place alone would zoom in too far, so cap the zoom.
    var frame = function () {
      map.invalidateSize();
      // In full screen on a wide window the places panel covers the left 412 px, so keep the markers clear of it.
      var wideFull = root.classList.contains('is-fullscreen') && window.innerWidth > 820;
      if (bounds.length) map.fitBounds(bounds, { paddingTopLeft: [wideFull ? 460 : 48, 48], paddingBottomRight: [48, 48], maxZoom: 9 });
      else map.setView([-9.4, 160.0], 6);
    };
    frame();
    // The map is as tall as the places panel, which grows and shrinks as places open, close and filter. Tell Leaflet
    // whenever its box changes size, or it would draw tiles for the old size and leave grey gaps.
    if (window.ResizeObserver) new ResizeObserver(function () { map.invalidateSize(); }).observe(mapEl);
    // The map box can still be settling its size when this deferred script runs (fonts, the stylesheet that loads in the
    // page body), which leaves the map zoomed out too far. Frame it again once the page has fully loaded.
    if (document.readyState !== 'complete') window.addEventListener('load', function () { if (openId === null) frame(); });
  } else if (mapEl) {
    status.textContent = 'The map could not load. Every place is listed below.';
  }

  // ---- 2. Filters --------------------------------------------------------------------------------------------------
  filtersEl.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-filter]');
    if (!btn) return;
    filter = btn.getAttribute('data-filter');
    Array.prototype.forEach.call(filtersEl.querySelectorAll('[data-filter]'), function (b) {
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
    });
    var shown = 0;
    data.sites.forEach(function (s) {
      var visible = filter === 'all' || s.pillars.indexOf(filter) !== -1;
      var item = root.querySelector('[data-site-item="' + s.id + '"]');
      if (item) item.hidden = !visible;
      if (map && markers[s.id]) {
        if (visible) markers[s.id].addTo(map); else markers[s.id].remove();
      }
      if (visible) shown += 1;
    });
    status.textContent = 'Showing ' + shown + (shown === 1 ? ' place.' : ' places.');
  });

  // ---- 3. The details panel ----------------------------------------------------------------------------------------
  root.addEventListener('click', function (event) {
    var link = event.target.closest('[data-site-link]');
    if (link) { event.preventDefault(); openSite(Number(link.getAttribute('data-site-link')), link); return; }
    if (event.target.closest('[data-close-panel]')) closePanel();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || document.querySelector('[data-photo-dialog][open]')) return;
    if (openId !== null) closePanel();
    else if (root.classList.contains('is-fullscreen')) setFullscreen(false);
  });

  function openSite(id, opener) {
    lastOpener = opener || null;
    openId = id;
    Array.prototype.forEach.call(panels, function (p) {
      p.classList.toggle('is-open', Number(p.getAttribute('data-site-panel')) === id);
    });
    side.classList.add('has-open-panel');
    Object.keys(markers).forEach(function (k) {
      var el = markers[k].getElement();
      if (el) el.classList.toggle('is-selected', Number(k) === id);
    });
    var site = data.sites.filter(function (s) { return s.id === id; })[0];
    if (map && site) map.panTo([site.lat, site.lng]);
    var title = document.getElementById('site-' + id + '-title');
    if (title) title.focus();                 // the heading has tabindex="-1": screen readers start reading here
    if (history.replaceState) history.replaceState(null, '', '#site-' + id);
  }

  function closePanel() {
    Array.prototype.forEach.call(panels, function (p) { p.classList.remove('is-open'); });
    side.classList.remove('has-open-panel');
    Object.keys(markers).forEach(function (k) { var el = markers[k].getElement(); if (el) el.classList.remove('is-selected'); });
    openId = null;
    if (history.replaceState) history.replaceState(null, '', location.pathname);
    // Back to where the person was. A marker removed by a filter cannot take focus, so fall back to the list heading.
    if (lastOpener && document.body.contains(lastOpener)) lastOpener.focus();
    else { var h = listWrap.querySelector('h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); } }
  }

  // A link straight to a place (/where-we-work#site-3) opens it.
  var hash = /^#site-(\d+)$/.exec(location.hash);
  if (hash) openSite(Number(hash[1]), null);

  // ---- 5. Full screen ----------------------------------------------------------------------------------------------
  // Done with CSS (position: fixed over the whole page) rather than the browser's Fullscreen API: it works the same on
  // every phone (iPhones have no Fullscreen API for pages), keeps the browser's own controls, and needs no permission.
  var fsBtn = root.querySelector('[data-fullscreen]');
  var fsLabel = root.querySelector('[data-fullscreen-label]');
  var inerted = [];
  if (map && fsBtn) {
    fsBtn.hidden = false;
    fsBtn.addEventListener('click', function () { setFullscreen(!root.classList.contains('is-fullscreen')); });
  }

  function setFullscreen(on) {
    root.classList.toggle('is-fullscreen', on);
    document.documentElement.classList.toggle('map-fullscreen-open', on);   // CSS stops the page behind from scrolling
    fsLabel.textContent = on ? 'Exit Full Screen' : 'Full Screen';
    // In full screen the wheel zooms the map (there is no page to scroll); outside it, the wheel scrolls the page.
    if (on) map.scrollWheelZoom.enable(); else map.scrollWheelZoom.disable();
    // Everything outside the map is covered, so take it out of the Tab order and away from screen readers too.
    if (on) {
      for (var el = root; el && el !== document.body; el = el.parentElement) {
        Array.prototype.forEach.call(el.parentElement.children, function (sib) {
          if (sib !== el && sib.tagName !== 'SCRIPT' && !sib.hasAttribute('inert') && !sib.matches('dialog')) { sib.setAttribute('inert', ''); inerted.push(sib); }
        });
      }
    } else {
      inerted.forEach(function (sib) { sib.removeAttribute('inert'); });
      inerted = [];
    }
    frame();
    var site = data.sites.filter(function (x) { return x.id === openId; })[0];
    if (site) map.setView([site.lat, site.lng], map.getZoom());    // keep the open place in view
    fsBtn.focus();
  }

  // ---- 4. Photo viewer ---------------------------------------------------------------------------------------------
  var dialog = document.querySelector('[data-photo-dialog]');
  var full = dialog && dialog.querySelector('[data-photo-full]');
  var photoOpener = null;
  if (dialog && typeof dialog.showModal === 'function') {
    root.addEventListener('click', function (event) {
      var a = event.target.closest('[data-photo]');
      if (!a) return;
      event.preventDefault();
      photoOpener = a;
      full.src = a.getAttribute('href');
      full.alt = a.getAttribute('data-alt') || '';
      dialog.showModal();
    });
    dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });   // click on the backdrop
    dialog.addEventListener('close', function () { if (photoOpener) photoOpener.focus(); });
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
})();

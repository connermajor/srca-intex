// =====================================================================================================
// public/js/map.js: the "Our Work" map tool (views/partials/map-tool.ejs), on /our-work and the home page.
//
// The page already has every project card (photo, description, numbers) in its HTML. This script ADDS:
//   1. the map (Leaflet, self-hosted in /vendor/leaflet): one labelled pin per place, showing each pillar's icon
//   2. pillar filters, which filter the cards and the pins together
//   3. "Show more": a few cards at a time instead of the whole feed
//   4. choosing: a project card moves the map to its place and opens a popup with its photo and numbers; a pin (or a place name)
//      shows only that place's projects and a popup with its totals. "All Places" goes back.
//   5. full screen: the map fills the window and the cards float over it on the left (a sheet at the bottom on a phone)
//   6. a photo viewer (<dialog>) for the card and popup photos: arrows, arrow keys or a swipe move through the project's shared photos
// If Leaflet does not load, or the map tiles (OpenStreetMap, an outside service) fail, the cards still work.
// Popups are built from the page's own JSON, and every piece of text in them is escaped first.
// Plain ES5-style code on purpose: no build step, and it runs on old phone browsers.
// =====================================================================================================
(function () {
  var root = document.querySelector('[data-map-root]');
  var dataEl = document.getElementById('map-data');
  if (!root || !dataEl) return;
  var data;
  try { data = JSON.parse(dataEl.textContent); } catch (e) { return; }

  var PAGE = 8;                // cards shown at first, and added by each "Show more"
  var status = root.querySelector('[data-map-status]');
  var filtersEl = root.querySelector('[data-filters]');
  var feedCount = root.querySelector('[data-feed-count]');
  var placeBar = root.querySelector('[data-place-filter]');
  var placeName = root.querySelector('[data-place-name]');
  var moreBtn = root.querySelector('[data-feed-more]');
  var items = Array.prototype.slice.call(root.querySelectorAll('[data-project-item]'));
  var sitesById = {};
  data.sites.forEach(function (s) { sitesById[s.id] = s; });
  var projectsById = {};
  data.projects.forEach(function (p) { projectsById[p.id] = p; });

  var markers = {};            // site id -> Leaflet marker
  var pillar = 'all';          // the pillar filter
  var place = null;            // the chosen place's id, or null for all places
  var shown = PAGE;            // how many matching cards are visible
  var selectedProject = null;

  // Pillar code -> its icon's SVG and name, copied from what the server drew (never built from free text).
  var pillarIcon = {};
  var pillarName = {};
  data.pillars.forEach(function (p) {
    var t = document.querySelector('template[data-pillar-icon="' + p.code + '"]');
    pillarIcon[p.code] = t ? t.innerHTML : '';
    pillarName[p.code] = p.name;
  });
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var monthText = function (ym) { var p = String(ym).split('-'); return (MONTHS[Number(p[1]) - 1] || '') + ' ' + p[0]; };
  var numText = function (n) { return Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); };

  root.classList.add('is-enhanced');
  if (filtersEl) filtersEl.hidden = false;
  Array.prototype.forEach.call(root.querySelectorAll('[data-project-map]'), function (b) { b.hidden = false; });

  // ---- 1. The map --------------------------------------------------------------------------------------------------
  var map = null;
  var frame = function () {};
  var mapEl = document.getElementById('map');
  if (window.L && mapEl) {
    mapEl.hidden = false;
    map = L.map(mapEl, { scrollWheelZoom: false, zoomSnap: 0.5, zoomControl: false, attributionControl: true });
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
      if (failed === 1 || loaded === 0) {
        mapEl.classList.add('tiles-failed');
        say('The map background could not load. Every project is still listed beside the map.');
      }
    });

    var bounds = [];
    data.sites.forEach(function (s) {
      var icons = s.pillars.map(function (c) { return '<span class="map-pin-icon">' + (pillarIcon[c] || '') + '</span>'; }).join('');
      var marker = L.marker([s.lat, s.lng], {
        title: s.name + ', ' + s.province,
        alt: s.name,
        keyboard: true,
        riseOnHover: true,
        icon: L.divIcon({
          className: 'map-pin-wrap',
          iconSize: null,
          iconAnchor: [9, 14],
          html: '<span class="map-pin"><span class="map-pin-icons">' + icons + '</span><span class="map-pin-label">' + escapeHtml(s.name) + '</span></span>',
        }),
      }).addTo(map);
      marker.bindPopup(function () { return placePopup(s); }, { className: 'map-popup', maxWidth: 280, minWidth: 220, autoPanPadding: [24, 24] });
      marker.on('click', function () { choosePlace(s.id, { fromPin: true }); });
      // Leaflet makes the marker focusable but Enter does nothing in 1.9, so Enter and Space choose it, like a real button.
      var bindKeys = function () {
        var el = marker.getElement();
        if (!el || el.getAttribute('data-keys')) return;
        el.setAttribute('data-keys', '1');
        el.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choosePlace(s.id, { fromPin: true }); marker.openPopup(); }
        });
      };
      marker.on('add', bindKeys);
      bindKeys();
      markers[s.id] = marker;
      bounds.push([s.lat, s.lng]);
    });

    frame = function () {
      map.invalidateSize();
      var wideFull = root.classList.contains('is-fullscreen') && window.innerWidth > 820;
      if (bounds.length) map.fitBounds(bounds, { paddingTopLeft: [wideFull ? 480 : 48, 48], paddingBottomRight: [48, 48], maxZoom: 9 });
      else map.setView([-9.4, 160.0], 6);
    };
    frame();
    if (window.ResizeObserver) new ResizeObserver(function () { map.invalidateSize(); }).observe(mapEl);
    if (document.readyState !== 'complete') window.addEventListener('load', function () { if (place === null && selectedProject === null) frame(); });
  } else if (mapEl) {
    say('The map could not load. Every project is listed beside it.');
  }

  // The popup for a place: its name, how much reviewed work, and its totals. All text escaped.
  function placePopup(s) {
    var stats = s.metrics.slice(0, 3).map(function (m) {
      return '<div><dt>' + escapeHtml(m.label) + '</dt><dd>' + escapeHtml(numText(m.value)) + '</dd></div>';
    }).join('');
    return '<div class="popup-place">' +
      '<p class="popup-title">' + escapeHtml(s.name) + '</p>' +
      '<p class="popup-meta">' + escapeHtml(s.province) + ' · ' + s.entryCount + ' reviewed ' + (s.entryCount === 1 ? 'entry' : 'entries') + '</p>' +
      (stats ? '<dl class="popup-stats">' + stats + '</dl>' : '') +
      '</div>';
  }

  // The popup for one project: its cover photo (if any), name, place and numbers, built from the same data as its card.
  function projectPopup(p) {
    var stats = p.metrics.slice(0, 3).map(function (m) {
      return '<div><dt>' + escapeHtml(m.label + (m.latest ? ' (latest)' : '')) + '</dt><dd>' + escapeHtml(numText(m.value)) + '</dd></div>';
    }).join('') + '<div><dt>Reviewed field entries</dt><dd>' + escapeHtml(numText(p.entryCount)) + '</dd></div>';
    return '<div class="popup-entry">' +
      (p.photo ? '<a class="popup-photo" href="' + escapeHtml(p.photo.url) + '" data-photo="' + p.id + '" data-alt="' + escapeHtml('Field photo from ' + p.name + ' in ' + p.place) + '">' +
        '<img src="' + escapeHtml(p.photo.url) + '" alt="" width="240" height="150">' +
        (p.photos.length > 1 ? '<span class="entry-photo-count">' + p.photos.length + ' photos</span>' : '') +
        '<span class="sr-only">Open the photos of ' + escapeHtml(p.name) + '</span></a>' : '') +
      '<p class="popup-pillar">' + (pillarIcon[p.pillar] || '') + escapeHtml(pillarName[p.pillar] || '') + '</p>' +
      '<p class="popup-title">' + escapeHtml(p.name) + '</p>' +
      '<dl class="popup-stats popup-stats-pad">' + stats + '</dl>' +
      '<p class="popup-meta">' + escapeHtml(p.place) + ', ' + escapeHtml(p.province) + ' · latest ' + escapeHtml(monthText(p.latestMonth)) + '</p>' +
      '</div>';
  }

  // ---- 2 and 3. Filters and "Show more" ----------------------------------------------------------------------------
  // A project card is shown when it fits both filters: the chosen pillar and, if a place was chosen, that place.
  function matches(item) {
    return (pillar === 'all' || item.getAttribute('data-pillar') === pillar) &&
      (place === null || Number(item.getAttribute('data-site')) === place);
  }

  // Apply the filters: show only the matching cards (the first few, then Show More), keep the map pins in step with the pillar filter, mark the chosen place, and update the count line. Returns how many projects match.
  function render() {
    var total = 0;
    items.forEach(function (item) {
      var ok = matches(item);
      if (ok) total += 1;
      item.hidden = !ok || total > shown;
    });
    if (moreBtn) moreBtn.hidden = total <= shown;
    data.sites.forEach(function (s) {
      var visible = pillar === 'all' || s.pillars.indexOf(pillar) !== -1;
      if (map && markers[s.id]) { if (visible) markers[s.id].addTo(map); else markers[s.id].remove(); }
      var el = markers[s.id] && markers[s.id].getElement();
      if (el) el.classList.toggle('is-selected', s.id === place);
    });
    if (feedCount) {
      var where = place === null ? '' : ' in ' + sitesById[place].name;
      feedCount.textContent = total + ' ' + (total === 1 ? 'project' : 'projects') + where;
    }
    if (placeBar) placeBar.hidden = place === null;
    if (placeName && place !== null) placeName.textContent = sitesById[place].name;
    return total;
  }

  if (filtersEl) filtersEl.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-filter]');
    if (!btn) return;
    pillar = btn.getAttribute('data-filter');
    Array.prototype.forEach.call(filtersEl.querySelectorAll('[data-filter]'), function (b) {
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
    });
    shown = PAGE;
    var n = render();
    say('Showing ' + n + (n === 1 ? ' project.' : ' projects.'));
  });

  if (moreBtn) moreBtn.addEventListener('click', function () {
    var firstNew = null;
    var before = shown;
    shown += PAGE;
    render();
    // Move focus to the first card that just appeared, so a keyboard user carries on from there.
    var count = 0;
    items.forEach(function (item) { if (matches(item)) { count += 1; if (count === before + 1) firstNew = item; } });
    if (firstNew) { var t = firstNew.querySelector('.entry-title'); if (t) { t.setAttribute('tabindex', '-1'); t.focus(); } }
  });

  // ---- 4. Choosing a place or a card -------------------------------------------------------------------------------
  function choosePlace(id, opts) {
    if (!sitesById[id]) return;
    place = id;
    selectedProject = null;
    markSelected(null);
    shown = PAGE;
    var n = render();
    if (map && !(opts && opts.fromPin)) {
      map.setView([sitesById[id].lat, sitesById[id].lng], Math.max(map.getZoom(), 9));
      markers[id].openPopup();
    }
    say('Showing ' + n + ' ' + (n === 1 ? 'project' : 'projects') + ' in ' + sitesById[id].name + '.');
    if (history.replaceState) history.replaceState(null, '', '#site-' + id);
  }

  // Back to every place: forget the chosen place, reset Show More, close the popup, and move focus to the heading so a keyboard or screen reader user is not left on something that disappeared.
  function clearPlace() {
    place = null;
    shown = PAGE;
    var n = render();
    if (map) { map.closePopup(); frame(); }
    say('Showing all ' + n + ' projects.');
    if (history.replaceState) history.replaceState(null, '', location.pathname);
    var h = root.querySelector('#places-heading');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
  }

  // Highlight the project card that matches the pin or link that was chosen.
  function markSelected(id) {
    items.forEach(function (item) { item.classList.toggle('is-selected', Number(item.getAttribute('data-project-item')) === id); });
  }

  // Open one project: highlight its card, move the map to its place, open its popup, and put #project-<id> in the address so the link can be shared.
  function chooseProject(id) {
    var p = projectsById[id];
    if (!p) return;
    selectedProject = id;
    markSelected(id);
    var s = sitesById[p.siteId];
    if (map && s) {
      // Move first, without animation, then open: the popup then pans itself fully into view (the photo is at its top).
      map.setView([s.lat, s.lng], Math.max(map.getZoom(), 9), { animate: false });
      L.popup({ className: 'map-popup', maxWidth: 280, minWidth: 240, autoPanPadding: [24, 24], offset: [0, -10] })
        .setLatLng([s.lat, s.lng]).setContent(projectPopup(p)).openOn(map);
    }
    say('On the map: ' + p.name + ', ' + p.place + '.');
    if (history.replaceState) history.replaceState(null, '', '#project-' + id);
  }

  root.addEventListener('click', function (event) {
    if (event.target.closest('[data-photo]')) return;          // the photo opens the viewer (below)
    var siteLink = event.target.closest('[data-site-link]');
    if (siteLink) { event.preventDefault(); choosePlace(Number(siteLink.getAttribute('data-site-link'))); return; }
    if (event.target.closest('[data-clear-place]')) { clearPlace(); return; }
    var mapBtn = event.target.closest('[data-project-map]');
    if (mapBtn) { chooseProject(Number(mapBtn.getAttribute('data-project-map'))); return; }
    // A click anywhere else on a card does the same as its map button (the button is how a keyboard gets there).
    var card = event.target.closest('[data-project-item]');
    if (card && !event.target.closest('a, button')) chooseProject(Number(card.getAttribute('data-project-item')));
  });

  // Hovering a card lights up its place's pin.
  root.addEventListener('mouseover', function (event) {
    var card = event.target.closest('[data-project-item]');
    var siteId = card ? Number(card.getAttribute('data-site')) : null;
    Object.keys(markers).forEach(function (k) {
      var el = markers[k].getElement();
      if (el) el.classList.toggle('is-hovered', Number(k) === siteId);
    });
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || document.querySelector('[data-photo-dialog][open]')) return;
    if (root.classList.contains('is-fullscreen')) setFullscreen(false);
    else if (place !== null) clearPlace();
  });

  render();
  // A link straight to a place or a project (/our-work#site-3, #project-12) opens it.
  var hash = /^#(site|project)-(\d+)$/.exec(location.hash);
  if (hash && hash[1] === 'site') choosePlace(Number(hash[2]));
  if (hash && hash[1] === 'project' && projectsById[Number(hash[2])]) {
    var target = items.filter(function (i) { return Number(i.getAttribute('data-project-item')) === Number(hash[2]); })[0];
    if (target) target.hidden = false;
    chooseProject(Number(hash[2]));
  }

  // ---- 5. Full screen ----------------------------------------------------------------------------------------------
  // Done with CSS (position: fixed) rather than the Fullscreen API: it works the same on every phone and needs no permission.
  var fsBtn = root.querySelector('[data-fullscreen]');
  var fsLabel = root.querySelector('[data-fullscreen-label]');
  var inerted = [];
  if (map && fsBtn) {
    fsBtn.hidden = false;
    fsBtn.addEventListener('click', function () { setFullscreen(!root.classList.contains('is-fullscreen')); });
  }

  // Enter or leave full screen. While it is open, everything outside the map is taken out of the Tab order and away from screen readers, because it is visually covered.
  function setFullscreen(on) {
    root.classList.toggle('is-fullscreen', on);
    document.documentElement.classList.toggle('map-fullscreen-open', on);
    fsLabel.textContent = on ? 'Exit Full Screen' : 'Full Screen';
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
    if (place !== null && sitesById[place]) { map.invalidateSize(); map.setView([sitesById[place].lat, sitesById[place].lng], map.getZoom()); } else frame();
    fsBtn.focus();
  }

  // ---- 6. Photo viewer ---------------------------------------------------------------------------------------------
  // The photos come from the page's JSON (newest first, only the ones the public may see). Only the photo on screen and the next one
  // are loaded, so opening the viewer on a slow connection costs one or two photos, not the whole set.
  var dialog = document.querySelector('[data-photo-dialog]');
  var full = dialog && dialog.querySelector('[data-photo-full]');
  var photoOpener = null;
  var album = { photos: [], index: 0, alt: '' };
  if (dialog && typeof dialog.showModal === 'function') {
    var countEl = dialog.querySelector('[data-photo-count]');
    var prevBtn = dialog.querySelector('[data-photo-prev]');
    var nextBtn = dialog.querySelector('[data-photo-next]');
    var stage = dialog.querySelector('[data-photo-stage]');

    var showPhoto = function (index) {
      var n = album.photos.length;
      album.index = (index + n) % n;                            // wraps round at either end
      full.src = album.photos[album.index].url;
      full.alt = album.alt + (n > 1 ? ', photo ' + (album.index + 1) + ' of ' + n : '');
      countEl.textContent = n > 1 ? (album.index + 1) + ' of ' + n : '';
      prevBtn.hidden = nextBtn.hidden = n < 2;
      if (n > 1) { var ahead = new Image(); ahead.src = album.photos[(album.index + 1) % n].url; }
    };

    root.addEventListener('click', function (event) {
      var a = event.target.closest('[data-photo]');
      if (!a) return;
      event.preventDefault();
      photoOpener = a;
      var p = projectsById[Number(a.getAttribute('data-photo'))];
      album.photos = p && p.photos && p.photos.length ? p.photos : [{ url: a.getAttribute('href') }];
      album.alt = a.getAttribute('data-alt') || '';
      showPhoto(0);
      dialog.showModal();
    }, true);   // capture: Leaflet stops clicks inside a popup from bubbling, and the popup photo opens the viewer too
    prevBtn.addEventListener('click', function () { showPhoto(album.index - 1); });
    nextBtn.addEventListener('click', function () { showPhoto(album.index + 1); });
    dialog.addEventListener('keydown', function (event) {
      if (album.photos.length < 2) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); showPhoto(album.index - 1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); showPhoto(album.index + 1); }
    });
    // Swipe: a mostly sideways drag of 40 px or more on the photo. Pointer events cover touch, pen and mouse on every browser we target.
    var startX = null, startY = 0;
    stage.addEventListener('pointerdown', function (event) {
      if (event.target.closest('button')) return;
      startX = event.clientX; startY = event.clientY;
    });
    stage.addEventListener('pointerup', function (event) {
      if (startX === null) return;
      var dx = event.clientX - startX, dy = event.clientY - startY;
      startX = null;
      if (album.photos.length > 1 && Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) showPhoto(album.index + (dx < 0 ? 1 : -1));
    });
    stage.addEventListener('pointercancel', function () { startX = null; });
    full.addEventListener('dragstart', function (event) { event.preventDefault(); });   // a mouse drag swipes instead of dragging the image
    dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', function () { if (photoOpener && document.contains(photoOpener)) photoOpener.focus(); });
  }

  function say(text) { if (status) status.textContent = text; }

  // Every name and caption that comes from the database goes through this before it is put into popup HTML, so text can never become markup.
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
})();

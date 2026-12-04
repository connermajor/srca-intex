// public/js/place-picker.js: the place picker on the admin Projects form (views/admin/projects/form.ejs).
// Staff find a town by name, or click the map to drop a pin, instead of typing latitude and longitude. It fills the same four boxes the
// form always had (town, province, latitude, longitude), so the server checks and saves exactly what it did before, and the form still
// works with no JavaScript or when the map tiles cannot load.
// Searches go to OUR server (/admin/projects/places/...), which asks OpenStreetMap and checks the answer (src/lib/geocode.js).
// Suggestions: clicking into the search box lists each province's main town, and typing narrows the list (debounced) to the places
// SR&C already uses and the main towns that match. Those suggestions come from our own data only (/places/suggest): OpenStreetMap's
// free service does not allow autocomplete, so it is asked only when the person presses Search or Enter.
(function () {
  'use strict';
  var root = document.querySelector('[data-place-picker]');
  if (!root || !window.L || !window.fetch) return;   // no map library or an old browser: the plain boxes still work
  root.hidden = false;

  var form = root.closest('form');
  var box = function (name) { return form.querySelector('[name="' + name + '"]'); };
  var town = box('location_town');
  var province = box('location_province');
  var lat = box('location_latitude');
  var lng = box('location_longitude');
  var search = document.getElementById('place-search');
  var searchBtn = root.querySelector('[data-place-search]');
  var results = root.querySelector('[data-place-results]');
  var status = root.querySelector('[data-place-status]');
  var pinText = root.querySelector('[data-pin-text]');
  var clearBtn = root.querySelector('[data-clear-pin]');

  // The map starts zoomed out to show the whole country (south-west and north-east corners), unless the project already has a position.
  var SOLOMONS = [[-11.9, 155.4], [-6.4, 168.0]];
  var map = L.map('place-map', { scrollWheelZoom: false, zoomSnap: 0.5 });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  // OpenStreetMap's tile policy asks for attribution and a Referer header (the rest of the site sends no referrer).
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  var pin = null;
  var pinIcon = L.divIcon({ className: 'place-pin-wrap', iconSize: [28, 36], iconAnchor: [14, 34], html: '<span class="place-pin" aria-hidden="true"></span>' });
  var say = function (text) { status.textContent = text; };
  var num = function (el) { var n = parseFloat(el.value); return isFinite(n) ? n : null; };
  var round5 = function (n) { return Math.round(n * 1e5) / 1e5; };

  // Put one draggable pin on the map (made once, then moved). Dragging it updates the latitude and longitude boxes.
  function showPin(la, ln) {
    if (!pin) {
      pin = L.marker([la, ln], { icon: pinIcon, draggable: true, keyboard: true, title: 'The project\'s place', alt: 'The project\'s place' }).addTo(map);
      pin.on('dragend', function () { var p = pin.getLatLng(); setPosition(p.lat, p.lng, true); });
    } else {
      pin.setLatLng([la, ln]);
    }
    clearBtn.hidden = false;
    pinText.textContent = 'Pin at ' + la.toFixed(5) + ', ' + ln.toFixed(5) + '.';
  }

  /** Put the pin here and write the position into the boxes. ask: also look up the town at this spot. */
  function setPosition(la, ln, ask) {
    la = round5(la); ln = round5(ln);
    lat.value = String(la); lng.value = String(ln);
    showPin(la, ln);
    if (ask) nameThisSpot(la, ln);
  }

  // A place was chosen from the list: fill the town and province boxes and, if the place has a position, pin it and zoom there.
  function usePlace(p) {
    town.value = p.town;
    province.value = p.province || '';
    if (p.lat !== null && p.lng !== null) {
      setPosition(p.lat, p.lng, false);
      map.setView([p.lat, p.lng], Math.max(map.getZoom(), 12));
      say('Chose ' + p.label + '. Drag the pin if the exact spot is different.');
    } else {
      say('Chose ' + p.label + '. It has no map position yet: click the map to drop a pin.');
    }
    results.hidden = true;
    results.innerHTML = '';
  }

  // A button for one place. textContent, never innerHTML: the names come from an outside service.
  function placeButton(p, words) {
    var li = document.createElement('li');
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'place-result';
    b.textContent = words || p.label;
    if (p.saved) {
      var tag = document.createElement('span');
      tag.className = 'place-saved';
      tag.textContent = 'Already used by SR&C';
      b.appendChild(document.createTextNode(' '));
      b.appendChild(tag);
    }
    b.addEventListener('click', function () { usePlace(p); });
    li.appendChild(b);
    return li;
  }

  // Fetch JSON from OUR server only (never directly from OpenStreetMap), so the server can check the answer first.
  function getJson(url) {
    return fetch(url, { headers: { accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) { return r.json().then(function (body) { return { ok: r.ok, body: body }; }); });
  }

  // ---- suggestions as you type (our own data only; see the note at the top) ----
  var SUGGEST_MS = 250;
  var suggestTimer = null;
  var suggestTurn = 0;            // a reply to an older keystroke that arrives late is ignored
  var mainCache = null;           // the main-towns list never changes while the page is open
  var lastSuggested = null;

  function showSuggestions(list, q) {
    results.innerHTML = '';
    list.forEach(function (p) { results.appendChild(placeButton(p)); });
    results.hidden = list.length === 0;
    if (!q) say('Main towns of each province. Type to narrow the list, or press Search to look on OpenStreetMap.');
    else if (list.length) say(list.length + (list.length === 1 ? ' suggestion' : ' suggestions') + '. Choose one below, or press Search to look further on OpenStreetMap.');
    else say('No suggestions. Press Search to look on OpenStreetMap, or click the map to drop a pin.');
  }

  function suggest() {
    var q = search.value.trim();
    if (q === lastSuggested && !results.hidden) return;
    lastSuggested = q;
    if (!q && mainCache) { showSuggestions(mainCache, ''); return; }
    var mine = ++suggestTurn;
    getJson('/admin/projects/places/suggest' + (q ? '?q=' + encodeURIComponent(q) : '')).then(function (res) {
      if (mine !== suggestTurn || !res.ok) return;          // a newer keystroke, or an error: say nothing; Search still works
      var list = res.body.places || [];
      if (!q) mainCache = list;
      showSuggestions(list, q);
    }).catch(function () {});
  }

  search.addEventListener('focus', function () { if (!search.value.trim()) suggest(); });
  search.addEventListener('input', function () {
    clearTimeout(suggestTimer);
    suggestTimer = setTimeout(suggest, SUGGEST_MS);
  });
  search.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !results.hidden) { e.preventDefault(); results.hidden = true; results.innerHTML = ''; lastSuggested = null; }
  });

  // Search OpenStreetMap through our server. Only runs when someone presses Search or Enter, because the free service does not allow search-as-you-type. A late suggestion must not overwrite these results, so suggestTurn is bumped first.
  function runSearch() {
    clearTimeout(suggestTimer);
    suggestTurn += 1;                                         // a suggestion still on its way must not replace these results
    lastSuggested = null;
    var q = search.value.trim();
    if (q.length < 2) { say('Type at least two letters of the town or village.'); search.focus(); return; }
    say('Searching...');
    searchBtn.disabled = true;
    getJson('/admin/projects/places/search?q=' + encodeURIComponent(q)).then(function (res) {
      results.innerHTML = '';
      if (!res.ok) { say(res.body.error || 'The search did not work. Type the town and province below instead.'); return; }
      var list = res.body.places || [];
      list.forEach(function (p) { results.appendChild(placeButton(p)); });
      results.hidden = list.length === 0;
      var note = res.body.lookup === 'unavailable' ? ' The map search service is not answering right now, so only places SR&C already uses are listed.' : '';
      say((list.length ? list.length + (list.length === 1 ? ' place found. Choose it below.' : ' places found. Choose one below.') : 'No places found. Try another spelling, or click the map to drop a pin.') + note);
    }).catch(function () {
      say('The search did not work. Type the town and province below, or click the map to drop a pin.');
    }).then(function () { searchBtn.disabled = false; });
  }

  // After a pin is dropped: suggest the town there. Fill the boxes only when they are empty, otherwise offer it as a button.
  function nameThisSpot(la, ln) {
    getJson('/admin/projects/places/reverse?lat=' + la + '&lng=' + ln).then(function (res) {
      var p = res.ok && res.body.places && res.body.places[0];
      results.innerHTML = '';
      if (!p) { results.hidden = true; say(res.ok ? 'Pin dropped. Type the town and province below.' : (res.body.error || 'Pin dropped.')); return; }
      if (!town.value.trim() && !province.value.trim()) {
        town.value = p.town; province.value = p.province || '';
        results.hidden = true;
        say('Pin dropped near ' + p.label + '. The town and province are filled in below; change them if they are not right.');
      } else if (p.town.toLowerCase() !== town.value.trim().toLowerCase()) {
        var named = { town: p.town, province: p.province, lat: null, lng: null, label: p.label, saved: p.saved };
        results.appendChild(placeButton(named, 'Use the name ' + p.label));
        results.hidden = false;
        say('Pin dropped. This spot looks like ' + p.label + '.');
      } else {
        results.hidden = true;
        say('Pin dropped in ' + p.label + '.');
      }
    }).catch(function () { say('Pin dropped.'); });
  }

  map.on('click', function (e) { setPosition(e.latlng.lat, e.latlng.lng, true); });
  searchBtn.addEventListener('click', runSearch);
  search.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });   // Enter searches; it must not submit the project form
  // Remove the pin and empty the position boxes: a project may have no map position at all, and then it is simply not shown on the public map.
  clearBtn.addEventListener('click', function () {
    if (pin) { map.removeLayer(pin); pin = null; }
    lat.value = ''; lng.value = '';
    clearBtn.hidden = true;
    pinText.textContent = 'No pin yet.';
    say('Pin removed. The place has no map position now.');
  });
  // Typing the numbers by hand still moves the pin.
  [lat, lng].forEach(function (el) {
    el.addEventListener('change', function () {
      var la = num(lat), ln = num(lng);
      if (la !== null && ln !== null) { showPin(la, ln); map.setView([la, ln], Math.max(map.getZoom(), 11)); }
    });
  });

  // Start where the project already is, or on the whole country.
  var la0 = num(lat), ln0 = num(lng);
  if (la0 !== null && ln0 !== null) { showPin(la0, ln0); map.setView([la0, ln0], 12); } else { map.fitBounds(SOLOMONS); }
})();

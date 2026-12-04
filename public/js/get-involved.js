// =====================================================================================================
// public/js/get-involved.js: the Get Involved form card (views/partials/gi-form.ejs) changes in place, without a new page.
//
// The form works without this file: step 1's buttons are plain links, and the server draws step 2 for the chosen path.
// With this file:
//   1. A step-1 button (or a "way to help" card, "Change", "Back to step 1") swaps ONLY the card: it fetches the card from
//      /get-involved/form?path=... and puts it where the old one was. The address bar follows (history.pushState), so Back works
//      and a refresh or a shared link shows the same step. If the fetch fails, the link is simply followed as a normal page.
//   2. Each card is kept once loaded, so going back to step 1 and returning to the same form keeps what was typed.
//   3. After a swap, focus moves to the card's heading (and the card scrolls into view), and the new step is announced politely.
//   4. Inside a card, an element with data-when="NAME=value1 value2" shows only while the radio NAME has one of those values
//      (a volunteer's "how many people?" once they choose a group). A hidden part is also DISABLED, so it is not sent.
//   5. If the server sent the form back with mistakes, focus moves to the error summary so it is read first.
// Plain ES5 with no libraries: it is small, and it runs on the old phones the site is built for.
// =====================================================================================================
(function () {
  var wrap = document.getElementById('gi-form-wrap');
  if (!wrap) return;
  var cards = {};                                   // path code ('' = step 1) -> its .gi-panel element, kept while the page is open

  function panel() { return wrap.querySelector('.gi-panel'); }

  // ---- data-when, for whichever card is showing ----
  function chosen(scope, name) {
    var box = scope.querySelector('input[name="' + name + '"]:checked');
    return box ? box.value : '';
  }
  // Show or hide the parts of the card that depend on a radio answer (data-when="NAME=value"), for example the group-size question once someone says they are a group. A hidden part is also disabled, so it is not sent. Without JavaScript the parts stay visible, and the server (src/lib/inquiry.js) uses only the answers that fit the chosen path.
  function apply(scope) {
    var conditional = scope.querySelectorAll('[data-when]');
    for (var i = 0; i < conditional.length; i += 1) {
      var el = conditional[i];
      var rule = el.getAttribute('data-when').split('=');
      var now = chosen(scope, rule[0]);
      var show = now !== '' && (' ' + rule[1] + ' ').indexOf(' ' + now + ' ') !== -1;
      el.hidden = !show;
      var inputs = el.querySelectorAll('input, select, textarea');
      for (var j = 0; j < inputs.length; j += 1) inputs[j].disabled = !show;
    }
  }
  var SAID = { group_kind: { individual: 'Group questions hidden.', group: 'Showing one more question: how many people.' } };
  function say(scope, text) {
    var status = scope.querySelector('#gi-status') || document.getElementById('gi-live');
    if (!status) return;
    // Clear first, then set on the next tick, so the same sentence is read again if someone switches back and forth.
    status.textContent = '';
    window.setTimeout(function () { status.textContent = text; }, 60);
  }
  wrap.addEventListener('change', function (event) {
    var name = event.target && event.target.name;
    if (!SAID[name]) return;
    apply(panel());
    say(panel(), SAID[name][chosen(panel(), name)] || '');
  });

  // ---- swapping the card ----
  function show(el, code) {
    var old = panel();
    if (old === el) return;
    if (old) {
      // A card that came back with mistakes is not kept: its error summary would be out of date.
      if (!old.querySelector('#error-summary')) cards[old.getAttribute('data-path')] = old;
      wrap.replaceChild(el, old);
    } else wrap.appendChild(el);
    cards[code] = el;
    apply(el);
    var heading = el.querySelector('#form-h');
    if (heading) {
      heading.focus({ preventScroll: true });
      var top = wrap.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.6) wrap.scrollIntoView({ block: 'start' });
      document.getElementById('gi-live').textContent = heading.textContent;
    }
  }

  // Swap the form card to another path without a full page reload: use the card already loaded, or fetch it; keep the address and Back button in step (push adds a history entry); if the fetch fails, fall back to a normal page load.
  function load(code, href, push) {
    if (cards[code]) {
      show(cards[code], code);
      if (push) history.pushState({ giPath: code }, '', href);
      return;
    }
    var url = new URL(href, window.location.href);
    url.pathname = '/get-involved/form';
    url.hash = '';
    wrap.setAttribute('aria-busy', 'true');
    fetch(url.toString(), { credentials: 'same-origin', headers: { Accept: 'text/html' } })
      .then(function (res) { if (!res.ok) throw new Error('status ' + res.status); return res.text(); })
      .then(function (html) {
        var holder = document.createElement('div');
        holder.innerHTML = html;
        var el = holder.querySelector('.gi-panel');
        if (!el) throw new Error('no card');
        show(el, code);
        if (push) history.pushState({ giPath: code }, '', href);
      })
      .catch(function () { window.location.href = href; })      // no connection or a server problem: a normal page load instead
      .then(function () { wrap.removeAttribute('aria-busy'); });
  }

  var canSwap = !!(window.fetch && window.history && history.pushState && window.URL);
  document.addEventListener('click', function (event) {
    if (!canSwap || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest && event.target.closest('a[data-path]');
    if (!link) return;
    event.preventDefault();
    load(link.getAttribute('data-path'), link.getAttribute('href'), true);
  });

  // Back and Forward move between the steps the same way.
  window.addEventListener('popstate', function () {
    var code = new URL(window.location.href).searchParams.get('path') || '';
    load(code, window.location.href, false);
  });

  // A live region outside the card, so it survives a swap: it reads the new step's heading.
  var live = document.createElement('p');
  live.id = 'gi-live'; live.className = 'sr-only'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
  wrap.parentNode.insertBefore(live, wrap);

  var first = panel();
  if (first) {
    cards[first.getAttribute('data-path')] = first;
    history.replaceState({ giPath: first.getAttribute('data-path') }, '', window.location.href);
    apply(first);
  }
  wrap.classList.add('is-dynamic');

  var summary = document.getElementById('error-summary');
  var heading = document.getElementById('form-h');
  if (summary) summary.focus();
  else if (heading && window.location.hash === '#inquiry-form') heading.focus({ preventScroll: true });
})();

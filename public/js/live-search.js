// =====================================================================================================
// public/js/live-search.js: "results as you type" for an admin search box (views/admin/list.ejs: Users, Organizations).
//
// HOW IT WORKS: the page is a normal GET form (it still works with its Search button and no JavaScript). This script waits until the
// person stops typing for a moment (DEBOUNCE_MS), asks the server for the SAME page with the new ?q=, and swaps in only two parts of it:
//   [data-live-results]   the table (or the "nothing here" card)
//   [data-live-count]     the "3 records matching ..." line. It is a role="status" region that stays on the page, so a screen reader
//                         hears the new count politely, without losing its place in the search box.
// The server does the searching with the same parameterized query as the Search button, so nothing new is trusted on the server side.
// The fetched page is parsed with DOMParser (it never runs scripts) and comes from our own origin. The address bar is kept in step
// (history.replaceState), so Back, a bookmark or a reload shows the same results.
// An older request that answers late is ignored (AbortController + a request counter), so fast typing never shows stale results.
// =====================================================================================================
(function () {
  var DEBOUNCE_MS = 300;
  if (!window.fetch || !window.DOMParser) return;              // old browser: the Search button still works

  Array.prototype.forEach.call(document.querySelectorAll('form[data-live-search]'), function (form) {
    var input = form.querySelector('input[type="search"]');
    var results = document.querySelector('[data-live-results]');
    var count = document.querySelector('[data-live-count]');
    if (!input || !results || !count) return;
    var timer = null;
    var controller = null;
    var latest = 0;
    var lastAsked = input.value.trim();

    function addressFor(q) {
      var url = new URL(form.getAttribute('action') || window.location.pathname, window.location.href);
      if (q) url.searchParams.set('q', q); else url.searchParams.delete('q');
      return url;
    }

    function run() {
      var q = input.value.trim();
      if (q === lastAsked) return;                              // e.g. a trailing space: same search, nothing to do
      lastAsked = q;
      var url = addressFor(q);
      var mine = ++latest;
      if (controller) controller.abort();
      controller = window.AbortController ? new AbortController() : null;
      results.setAttribute('aria-busy', 'true');
      fetch(url.toString(), { credentials: 'same-origin', headers: { Accept: 'text/html' }, signal: controller ? controller.signal : undefined })
        .then(function (res) {
          // Signed out meanwhile (a redirect to /login) or an error page: let the normal form submit handle it.
          if (!res.ok || res.redirected) throw new Error('fallback');
          return res.text();
        })
        .then(function (html) {
          if (mine !== latest) return;
          var doc = new DOMParser().parseFromString(html, 'text/html');
          var newResults = doc.querySelector('[data-live-results]');
          var newCount = doc.querySelector('[data-live-count]');
          if (!newResults || !newCount) throw new Error('fallback');
          results.innerHTML = newResults.innerHTML;
          count.textContent = newCount.textContent;            // the status region announces the new count
          var clear = form.querySelector('[data-live-clear]');
          if (clear) clear.hidden = !q;
          if (window.history && history.replaceState) history.replaceState(null, '', url.pathname + url.search);
        })
        .catch(function (err) {
          if (err && err.name === 'AbortError') return;
          if (mine === latest) form.submit();                   // something went wrong: do what the Search button would do
        })
        .then(function () { if (mine === latest) results.removeAttribute('aria-busy'); });
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(run, DEBOUNCE_MS);
    });
    // Pressing Enter or the Search button: search now, without a full page load.
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearTimeout(timer);
      lastAsked = null;                                         // always run, even if the words did not change
      run();
    });
  });
})();

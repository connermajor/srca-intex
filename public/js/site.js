// =====================================================================================================
// public/js/site.js: the only browser JavaScript on the site. Three small jobs:
//   1. open and close the menu on small screens
//   2. ask "are you sure?" before a Delete button submits its form
// (The site works without it: the menu stays open and Delete still needs its own click.)
// =====================================================================================================
(function () {
  // 1. Mobile menu
  //    Any .nav-toggle opens the element its aria-controls names: the public menu (#site-nav) or the staff menu (#admin-nav).
  Array.prototype.forEach.call(document.querySelectorAll('.nav-toggle'), function (toggle) {
    var nav = document.getElementById(toggle.getAttribute('aria-controls'));
    if (!nav) return;
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  // 3. The "Admin sign in" button opens the sign-in pop-up (a <dialog>). Without JavaScript it is a plain link to /login.
  var dialog = document.getElementById('signin-dialog');
  if (dialog && typeof dialog.showModal === 'function') {
    document.addEventListener('click', function (event) {
      var opener = event.target.closest && event.target.closest('[data-open-signin]');
      var closer = event.target.closest && event.target.closest('[data-close-signin]');
      if (opener) { event.preventDefault(); dialog.showModal(); var f = dialog.querySelector('input'); if (f) f.focus(); }
      else if (closer || event.target === dialog) dialog.close();   // the X button, or a click on the dim backdrop
    });
  }

  // 2. Delete confirmation. Any <form data-confirm="message"> asks first; Cancel stops the submit.
  document.addEventListener('submit', function (event) {
    var message = event.target.getAttribute && event.target.getAttribute('data-confirm');
    if (message && !window.confirm(message)) event.preventDefault();
  });
})();

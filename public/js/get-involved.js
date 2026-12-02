// =====================================================================================================
// public/js/get-involved.js: makes the Get Involved form show only the questions that fit (views/contact.ejs).
//
// The page already works without this file: every section is shown with a legend saying who it is for, and the server
// (validateInquiry in src/lib/inquiry.js) only reads the chosen type's answers. This file is a convenience on top:
//   1. Any element with data-when="NAME=value1 value2" is shown only while the radio button NAME has one of those values.
//      A hidden section is also DISABLED, so its inputs are skipped by the keyboard and are not sent with the form.
//   2. Each change is announced in a polite live region (#gi-status), so a screen reader user knows new questions appeared.
//   3. The "way to help" buttons above the form tick the matching choice in place, instead of reloading the page.
//   4. If the server sent the form back with mistakes, focus moves to the error summary so it is read first.
// Plain ES5 with no libraries: it is small, and it runs on the old phones the site is built for.
// =====================================================================================================
(function () {
  var form = document.getElementById('inquiry-form');
  if (!form) return;
  var status = document.getElementById('gi-status');
  var conditional = form.querySelectorAll('[data-when]');
  var message = document.getElementById('f-message');

  // What is read out when the first answer changes, and when a volunteer says who is coming.
  var SAID = {
    involvement: {
      give: 'Showing the questions for donors: how you would like to give, and the pillars that interest you.',
      partner: 'Showing the questions for partner organizations: your organization, your role, and the kind of partnership.',
      volunteer: 'Showing the questions for volunteers and groups: who would be helping, how, and when.',
      question: 'Showing the questions for a general question: your details and your message.',
    },
    group_kind: {
      individual: 'Group questions hidden.',
      group: 'Showing one more question: how many people.',
      student_group: 'Showing two more questions: how many people, and your school or university.',
    },
  };

  function chosen(name) {
    var box = form.querySelector('input[name="' + name + '"]:checked');
    return box ? box.value : '';
  }

  function apply() {
    for (var i = 0; i < conditional.length; i += 1) {
      var el = conditional[i];
      var rule = el.getAttribute('data-when').split('=');
      var show = (' ' + rule[1] + ' ').indexOf(' ' + chosen(rule[0]) + ' ') !== -1 && chosen(rule[0]) !== '';
      el.hidden = !show;
      // A disabled <fieldset> disables everything inside it. A plain <div> wrapper has its own inputs switched one by one.
      if (el.tagName === 'FIELDSET') el.disabled = !show;
      else {
        var inputs = el.querySelectorAll('input, select, textarea');
        for (var j = 0; j < inputs.length; j += 1) inputs[j].disabled = !show;
      }
    }
    // The message is the question itself for a general question, and optional for the others (the server applies the same rule).
    if (message) message.required = chosen('involvement') === 'question';
  }

  function announce(name) {
    if (!status || !SAID[name]) return;
    var text = SAID[name][chosen(name)] || '';
    // Clear first, then set on the next tick, so the same sentence is read again if someone switches back and forth.
    status.textContent = '';
    window.setTimeout(function () { status.textContent = text; }, 60);
  }

  form.addEventListener('change', function (event) {
    var name = event.target && event.target.name;
    if (name === 'involvement' || name === 'group_kind') { apply(); announce(name); }
  });

  // The "way to help" cards. Without this script they are ordinary links to /get-involved?type=...#inquiry-form.
  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('[data-involve]');
    if (!link) return;
    var radio = document.getElementById('f-involvement-' + link.getAttribute('data-involve'));
    if (!radio) return;
    event.preventDefault();
    radio.checked = true;
    apply();
    announce('involvement');
    if (window.history && history.replaceState) history.replaceState(null, '', link.getAttribute('href'));
    radio.focus();                              // focus moves to the choice just made, which also scrolls the form into view
  });

  form.classList.add('is-dynamic');
  apply();

  var summary = document.getElementById('error-summary');
  if (summary) summary.focus();
})();

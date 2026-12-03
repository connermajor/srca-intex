// public/js/help-video.js: the "Play From 1:15" buttons in the transcript on the staff Help page (views/admin/help.ejs).
// The buttons are hidden in the HTML and shown only here, so a browser without JavaScript never shows a button that does nothing.
// Pressing one starts the video at that chapter and moves keyboard focus to the player, so the next Space or Enter controls it.
(function () {
  var video = document.getElementById('howto-video');
  if (!video) return;
  var buttons = document.querySelectorAll('[data-seek]');
  Array.prototype.forEach.call(buttons, function (button) {
    button.hidden = false;
    button.addEventListener('click', function () {
      var at = Number(button.getAttribute('data-seek')) || 0;
      // With preload="none" the browser knows nothing about the file yet; setting the time before it has loaded can be ignored,
      // so wait for the first metadata when needed.
      var go = function () { video.currentTime = at; video.play().catch(function () {}); };
      if (video.readyState >= 1) go(); else { video.addEventListener('loadedmetadata', go, { once: true }); video.load(); }
      video.focus();
    });
  });
}());

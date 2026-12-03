// =====================================================================================================
// public/js/site.js: the only browser JavaScript on the site. Three small jobs:
//   1. open and close the menu on small screens
//   2. ask "are you sure?" before a Delete button submits its form
//   3. open the admin sign-in pop-up
//   4. close the flash pop-up (and hide a success message on its own after a few seconds)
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

  // Public page section menus: hover/focus opens on desktop; the labeled Sections button toggles on touch screens.
  var sectionMenuButtons = Array.prototype.slice.call(document.querySelectorAll('.nav-dropdown-toggle'));
  var closeSectionMenus = function (except) {
    sectionMenuButtons.forEach(function (button) {
      var item = button.closest('.nav-item');
      if (item !== except) {
        item.classList.remove('is-open');
        button.setAttribute('aria-expanded', 'false');
      }
    });
  };
  sectionMenuButtons.forEach(function (button) {
    button.addEventListener('click', function (event) {
      event.stopPropagation();
      var item = button.closest('.nav-item');
      var open = !item.classList.contains('is-open');
      closeSectionMenus(item);
      item.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });
  document.addEventListener('click', function (event) {
    if (!event.target.closest('.site-nav')) closeSectionMenus();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      closeSectionMenus();
      var focusedToggle = document.activeElement;
      if (focusedToggle && focusedToggle.classList.contains('nav-dropdown-toggle')) focusedToggle.focus();
    }
  });

  // Hide the sticky header while moving down the page; bring it back on upward scroll.
  var siteHeader = document.querySelector('.site-header');
  var siteNav = document.getElementById('site-nav');     // the menu inside the header: it must stay visible while it is open
  if (siteHeader) {
    var previousScrollY = window.scrollY;
    var headerTicking = false;
    var updateHeaderVisibility = function () {
      var currentScrollY = window.scrollY;
      var movingDown = currentScrollY > previousScrollY + 5;
      var movingUp = currentScrollY < previousScrollY - 5;
      var menuOpen = siteNav && siteNav.classList.contains('is-open');
      if (currentScrollY < 100 || movingUp || menuOpen) {
        siteHeader.classList.remove('header-hidden');
      } else if (movingDown) {
        siteHeader.classList.add('header-hidden');
      }
      previousScrollY = currentScrollY;
      headerTicking = false;
    };
    window.addEventListener('scroll', function () {
      if (!headerTicking) {
        window.requestAnimationFrame(updateHeaderVisibility);
        headerTicking = true;
      }
    }, { passive: true });
  }

  // Keep the homepage header over the banner, then restore its solid surface below it.
  var homeHero = document.querySelector('.hero-banner-section');
  if (homeHero && document.body.classList.contains('home-page')) {
    var pillarGrid = document.querySelector('.home-pillar-grid');
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var updateHomeHeader = function () {
      document.body.classList.toggle('home-header-scrolled', homeHero.getBoundingClientRect().bottom <= 1);
    };
    var updatePillarDrop = function () {
      if (!pillarGrid) return;
      var styles = window.getComputedStyle(pillarGrid);
      var scrollDistance = parseFloat(styles.getPropertyValue('--pillar-drop-scroll')) || 100;
      var dropDistance = parseFloat(styles.getPropertyValue('--pillar-drop-distance')) || 160;
      if (reducedMotion) {
        pillarGrid.style.setProperty('--pillar-drop', dropDistance + 'px');
        document.querySelector('.home-pillars').style.setProperty('--pillar-heading-opacity', '1');
        return;
      }
      var progress = Math.min(Math.max(window.scrollY / scrollDistance, 0), 1);
      pillarGrid.style.setProperty('--pillar-drop', (progress * dropDistance) + 'px');
      document.querySelector('.home-pillars').style.setProperty('--pillar-heading-opacity', Math.min(Math.max((progress - .9) / .1, 0), 1));
    };
    var updateHomeView = function () { updateHomeHeader(); updatePillarDrop(); };
    updateHomeView();
    window.addEventListener('scroll', updateHomeView, { passive: true });
    window.addEventListener('resize', updateHomeView);
  }

  // Count homepage results up when their section first enters view.
  var countTargets = Array.prototype.slice.call(document.querySelectorAll('[data-countup]'));
  if (countTargets.length && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var numberFormat = new Intl.NumberFormat('en-US');
    var animateCount = function (element) {
      if (element.getAttribute('data-countup-state') === 'started' || element.getAttribute('data-countup-state') === 'complete') return;
      element.setAttribute('data-countup-state', 'started');
      var target = Number(element.getAttribute('data-countup'));
      var suffix = element.getAttribute('data-count-plus') === 'true' ? '+' : '';
      var duration = 1500;
      var startTime = null;
      element.textContent = '0';
      var tick = function (now) {
        if (startTime === null) startTime = now;
        var progress = Math.min((now - startTime) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        var value = progress === 1 ? target : Math.floor(target * eased);
        element.textContent = numberFormat.format(value) + (progress === 1 ? suffix : '');
        if (progress < 1) window.requestAnimationFrame(tick);
        else element.setAttribute('data-countup-state', 'complete');
      };
      window.requestAnimationFrame(tick);
    };
    if ('IntersectionObserver' in window) {
      var countObserver = new IntersectionObserver(function (entries, observer) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            observer.unobserve(entry.target);
            animateCount(entry.target);
          }
        });
      }, { threshold: 0.2, rootMargin: '0px 0px -8% 0px' });
      countTargets.forEach(function (element) { countObserver.observe(element); });
    } else {
      countTargets.forEach(animateCount);
    }
  }

  // Work photos open in a keyboard-accessible, full-size viewer.
  var lightbox = document.getElementById('results-lightbox');
  var galleryPhotos = Array.prototype.slice.call(document.querySelectorAll('[data-gallery-photo]'));
  if (lightbox && galleryPhotos.length && typeof lightbox.showModal === 'function') {
    var lightboxImage = lightbox.querySelector('.photo-lightbox-image');
    var lightboxCaption = lightbox.querySelector('.photo-lightbox-caption');
    var photoIndex = 0;
    var showPhoto = function (index) {
      photoIndex = (index + galleryPhotos.length) % galleryPhotos.length;
      var photo = galleryPhotos[photoIndex];
      lightboxImage.src = photo.getAttribute('data-full');
      lightboxImage.alt = photo.getAttribute('data-alt') || '';
      lightboxCaption.textContent = (photoIndex + 1) + ' of ' + galleryPhotos.length + ' · ' + (photo.getAttribute('data-caption') || 'Community work');
    };
    galleryPhotos.forEach(function (photo, index) {
      photo.addEventListener('click', function () {
        showPhoto(index);
        lightbox.showModal();
        lightbox.querySelector('[data-lightbox-close]').focus();
      });
    });
    lightbox.querySelector('[data-lightbox-close]').addEventListener('click', function () { lightbox.close(); });
    lightbox.querySelector('[data-lightbox-prev]').addEventListener('click', function () { showPhoto(photoIndex - 1); });
    lightbox.querySelector('[data-lightbox-next]').addEventListener('click', function () { showPhoto(photoIndex + 1); });
    lightbox.addEventListener('click', function (event) {
      if (event.target === lightbox) lightbox.close();
    });
    lightbox.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowLeft') { event.preventDefault(); showPhoto(photoIndex - 1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); showPhoto(photoIndex + 1); }
    });
  }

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

  // 2b. "Copy Draft" on the CRM's AI triage panel copies the (edited) draft reply. The button is hidden in the HTML and shown only here,
  //     so without JavaScript or a clipboard nobody sees a button that does nothing; the text box can still be selected and copied by hand.
  if (navigator.clipboard) {
    var copyButtons = document.querySelectorAll('[data-copy]');
    for (var c = 0; c < copyButtons.length; c++) {
      copyButtons[c].hidden = false;
      copyButtons[c].addEventListener('click', function (event) {
        var button = event.currentTarget;
        var box = document.getElementById(button.getAttribute('data-copy'));
        if (!box) return;
        var label = button.textContent;
        navigator.clipboard.writeText(box.value).then(function () {
          button.textContent = 'Copied';
          setTimeout(function () { button.textContent = label; }, 2000);
        }, function () { box.select(); });
      });
    }
  }

  // 4. Flash pop-up. The X removes it. A success message also goes away after 6 seconds, but not while the
  //    pointer is over it or it has keyboard focus. Errors stay until closed.
  var toast = document.querySelector('[data-toast]');
  if (toast) {
    var hide = function () {
      toast.classList.add('is-hiding');
      setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 260);
    };
    toast.querySelector('[data-close-toast]').addEventListener('click', hide);
    if (!toast.classList.contains('flash-error')) {
      var timer = setTimeout(hide, 6000);
      var pause = function () { clearTimeout(timer); };
      var resume = function () { clearTimeout(timer); timer = setTimeout(hide, 3000); };
      toast.addEventListener('mouseenter', pause); toast.addEventListener('focusin', pause);
      toast.addEventListener('mouseleave', resume); toast.addEventListener('focusout', resume);
    }
  }
})();

// Hartzog Interiors — small behaviours: phone menu and the home slideshow.
(function () {
  if (/(invite|recovery|confirmation|email_change)_token=/.test(location.hash) && location.pathname.indexOf("/admin") !== 0) { location.replace("/admin/" + location.hash); return; }
  // Count taps on the phone number and email as events in Google Analytics (and Meta, when set up).
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="tel:"], a[href^="mailto:"]');
    if (!a) return;
    var kind = a.getAttribute("href").indexOf("tel:") === 0 ? "phone_click" : "email_click";
    if (window.gtag) gtag("event", kind, { link_url: a.getAttribute("href") });
    if (window.fbq && kind === "phone_click") fbq("track", "Contact");
  });

  var toggle = document.querySelector(".menu-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) { nav.classList.remove("is-open"); toggle.setAttribute("aria-expanded", "false"); }
    });
  }

  var hero = document.querySelector(".hero");
  if (!hero) return;
  var slides = hero.querySelectorAll(".slide");
  var dots = hero.querySelectorAll(".dot");
  if (slides.length < 2) return;
  var current = 0, timer = null;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function show(i) {
    current = (i + slides.length) % slides.length;
    for (var n = 0; n < slides.length; n++) {
      slides[n].classList.toggle("is-active", n === current);
      if (dots[n]) dots[n].classList.toggle("is-active", n === current);
    }
  }
  function start() { if (!reduce) { stop(); timer = setInterval(function () { show(current + 1); }, 5000); } }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  hero.querySelector(".prev").addEventListener("click", function () { show(current - 1); start(); });
  hero.querySelector(".next").addEventListener("click", function () { show(current + 1); start(); });
  for (var d = 0; d < dots.length; d++) {
    (function (i) { dots[i].addEventListener("click", function () { show(i); start(); }); })(d);
  }
  hero.addEventListener("mouseenter", stop);
  hero.addEventListener("mouseleave", start);
  var x0 = null;
  hero.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  hero.addEventListener("touchend", function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) { show(current + (dx < 0 ? 1 : -1)); start(); }
    x0 = null;
  });
  start();
})();

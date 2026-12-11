// Naviqo funnel events -> Supabase trip_events (shown in /dashboard).
// Same rules as the page-view counter: skips automated browsers and the owner's own
// browser (localStorage nq_owner), and uses the same anonymous visitor id (nq_vid).
// Usage: nqTrack("trip_step_completed", { step: 2, once: true })
//        <a data-track="free_cta_clicked"> is tracked on click.
(function () {
  var URL_ = "https://ehuqjvohwwcqedljaywf.supabase.co/rest/v1/trip_events";
  var KEY = "sb_publishable_C03oJlNPK4bU4DDEuLog3A_NJQ5kO1J";
  var sent = {};
  window.nqTrack = function (ev, o) {
    try {
      o = o || {};
      if (navigator.webdriver || localStorage.getItem("nq_owner")) return;
      if (o.once) { var k = ev + "|" + (o.step || "") + "|" + (o.tier || ""); if (sent[k]) return; sent[k] = 1; }
      var v = localStorage.getItem("nq_vid");
      if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("nq_vid", v); }
      fetch(URL_, {
        method: "POST", keepalive: true,
        headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ event: ev, visitor: v.slice(0, 40), path: location.pathname.slice(0, 200),
          lang: window.NQ_LANG === "en" ? "en" : "th", step: o.step || null, tier: o.tier || null })
      }).catch(function () {});
    } catch (e) {}
  };
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-track]");
    if (a) window.nqTrack(a.getAttribute("data-track"));
  });
})();

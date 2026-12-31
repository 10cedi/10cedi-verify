/*
 * CediCheck — Reddit Base64 grabber (bookmarklet source)
 *
 * This is the readable version of the bookmarklet. It scans whatever Reddit
 * page you are on (a single post or a whole subreddit list), collects every
 * Base64 code in the text, and copies them to your clipboard, one per line.
 * You then switch to the CediCheck Base64 decoder and paste.
 *
 * The codes these posts use are Base64 of a paste.sh link, so they all start
 * with "aHR0" (the encoding of "http"). We match tokens that begin that way.
 *
 * To install, use reddit-bookmarklet.html (drag the link to your bookmarks
 * bar). The one-line javascript: version lives there.
 */
(function () {
  try {
    var text = document.body.innerText || "";
    var re = /aHR0[A-Za-z0-9+/\-_=]{12,}/g;
    var seen = {};
    var out = [];
    var m;
    while ((m = re.exec(text))) {
      var canonical = m[0].replace(/=+$/, "");
      if (!seen[canonical]) {
        seen[canonical] = 1;
        out.push(m[0]);
      }
    }
    if (!out.length) {
      alert("No Base64 codes found on this page.");
      return;
    }
    // A subreddit feed can expose a lot of codes. Cap and ask before grabbing all.
    var CAP = 25;
    if (out.length > CAP) {
      var firstOnly = confirm(
        "Found " + out.length + " codes on this page.\n\n" +
          "OK = copy the first " + CAP + "\n" +
          "Cancel = copy all " + out.length
      );
      if (firstOnly) out = out.slice(0, CAP);
    }
    var payload = out.join("\n");
    function done() {
      alert(
        "Copied " + out.length + " code" + (out.length > 1 ? "s" : "") +
          " to the clipboard.\nSwitch to CediCheck and paste into the Base64 decoder."
      );
    }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = payload;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        prompt("Copy these codes:", payload);
      }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).then(done, fallback);
    } else {
      fallback();
    }
  } catch (e) {
    alert("Bookmarklet error: " + (e && e.message ? e.message : e));
  }
})();

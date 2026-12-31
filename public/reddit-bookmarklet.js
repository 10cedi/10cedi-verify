/*
 * CediCheck — Base64 code grabber for Reddit (bookmarklet source)
 *
 * This file is the bookmarklet. The install page, reddit-bookmarklet.html, reads it and turns it into the
 * link you drag to your bookmarks bar, so there is one copy of the code and this is it. After changing it,
 * drag the button from the install page again: a bookmark keeps the code it was made with.
 *
 * It scans the page you are on (a single post or a whole subreddit list), collects every Base64 code for a
 * link, and copies them to your clipboard, one per line. You then switch to the CediCheck Base64 decoder
 * and paste.
 *
 * A code for a link is Base64 of an address, so it starts with "aHR0" (the encoding of "http"). Only words
 * that begin that way are taken, which keeps other text out.
 */
(function () {
  // More codes than this and it asks before copying them all.
  var CAP = 25;
  var BOX = "cedicheck-grab";

  var last = document.getElementById(BOX);
  if (last) last.remove();

  try {
    var text = document.body.innerText || "";
    // From "aHR0" to the end of the code. Padding ends a code, so a word stuck on after it is not taken.
    var re = /aHR0[A-Za-z0-9+/_-]{12,}={0,2}/g;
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
    if (out.length > CAP) {
      // A subreddit list can hold a lot of codes. The buttons copy when pressed, however long the choice takes.
      panel("Found " + out.length + " codes on this page.", [
        ["Copy the first " + CAP, out.slice(0, CAP)],
        ["Copy all " + out.length, out],
      ]);
    } else {
      copy(out);
    }
  } catch (e) {
    alert("Bookmarklet error: " + (e && e.message ? e.message : e));
  }

  function copied(n) {
    alert("Copied " + n + " code" + (n > 1 ? "s" : "") + " to the clipboard.\nSwitch to CediCheck and paste into the Base64 decoder.");
  }

  // Tries both ways a page can copy, and reports whether the codes really reached the clipboard.
  function put(codes, then) {
    var payload = codes.join("\n");
    function older() {
      var ta = document.createElement("textarea");
      ta.value = payload;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      var ok = false;
      try {
        // Answers false, without an error, when the browser refuses.
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      document.body.removeChild(ta);
      then(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).then(function () {
        then(true);
      }, older);
    } else {
      older();
    }
  }

  function copy(codes) {
    put(codes, function (ok) {
      if (ok) copied(codes.length);
      // A browser may refuse a copy that no click asked for. A button in the page is such a click.
      else panel("Your browser did not let the bookmark copy by itself.", [["Copy " + codes.length + " code" + (codes.length > 1 ? "s" : ""), codes]]);
    });
  }

  // A small box in the corner of the page: a line of words, a button for each choice, and Cancel.
  function panel(words, choices) {
    var box = document.createElement("div");
    box.id = BOX;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "CediCheck code grabber");
    box.style.cssText =
      "position:fixed;top:16px;right:16px;z-index:2147483647;box-sizing:border-box;width:300px;max-width:calc(100vw - 32px);" +
      "padding:16px;border-radius:10px;background:#1c1b1a;color:#f2f0ee;font:14px/1.45 system-ui,-apple-system,sans-serif;" +
      "text-align:left;box-shadow:0 8px 30px rgba(0,0,0,.45)";
    var line = document.createElement("div");
    line.textContent = words;
    line.style.cssText = "margin:0 0 12px;font-weight:600";
    box.appendChild(line);

    function button(label, main, press) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText =
        "display:block;box-sizing:border-box;width:100%;min-height:40px;margin:8px 0 0;padding:0 12px;border-radius:6px;cursor:pointer;" +
        "font:inherit;border:1px solid " + (main ? "#f2f0ee;background:#f2f0ee;color:#1c1b1a" : "#77726e;background:transparent;color:#f2f0ee");
      b.addEventListener("click", press);
      box.appendChild(b);
      return b;
    }
    function close() {
      box.remove();
    }

    choices.forEach(function (choice, i) {
      button(choice[0], i === 0, function () {
        put(choice[1], function (ok) {
          if (ok) {
            close();
            copied(choice[1].length);
            return;
          }
          // Last resort: the codes themselves, selected, for the keyboard to copy.
          line.textContent = "Still blocked. The codes are selected below: press \u2318C (Ctrl+C on Windows), then Close.";
          var ta = document.createElement("textarea");
          ta.value = choice[1].join("\n");
          ta.readOnly = true;
          ta.style.cssText = "display:block;box-sizing:border-box;width:100%;height:120px;margin:0;font:12px ui-monospace,Menlo,monospace";
          while (box.childNodes.length > 1) box.removeChild(box.lastChild);
          box.appendChild(ta);
          button("Close", false, close);
          ta.focus();
          ta.select();
        });
      });
    });
    button("Cancel", false, close);
    document.body.appendChild(box);
  }
})();

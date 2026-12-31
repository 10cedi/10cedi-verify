# Reddit Base64 bookmarklet

A one-click way to pull the Base64 codes out of Reddit posts (e.g. r/IPTV_ZONENEW)
and get them into the CediCheck Base64 decoder, without leaving Firefox, Brave or
whichever browser you read Reddit in.

## Why a bookmarklet (not an extension)

A bookmarklet is just a saved bookmark that runs a little script on the page you
are looking at. It works in every browser with no install step, and because it
reads the page already loaded in your browser there is no cross-site fetching,
no Reddit login and no API to break.

An extension would give a toolbar button instead of a bookmark, but it has to be
built and installed per browser, and Safari especially needs it wrapped in a Mac
app via Xcode. Not worth it here.

## How the flow works

1. You open a Reddit post, or a whole subreddit list, in any browser.
2. You click the **Grab Reddit codes** bookmark. It scans the page text, collects
   every Base64 code, dedupes them, and copies them to the clipboard, one per line.
3. You switch to the CediCheck Base64 decoder (the Safari Dock web app) and paste.
4. The decoder shows **one row per code**, each with its own **Open** button, so
   you choose which paste.sh link to open and when.

The codes in these posts are Base64 of a `paste.sh` link, so they all start with
`aHR0` (the encoding of `http`). The bookmarklet matches tokens that begin that
way, which keeps it from grabbing unrelated text.

### Cap on a busy page

A subreddit feed can expose a lot of codes. If more than **25** are found, the
bookmarklet asks first: OK copies the first 25, Cancel copies all of them. On a
single post (always a handful) it just copies without asking. The cap is the
`CAP`/`C` constant in `public/reddit-bookmarklet.js` and the minified link in
`public/reddit-bookmarklet.html` — change both if you adjust it.

## Install

The draggable install page is served at **`/reddit-bookmarklet.html`**
(e.g. <https://10cedi-verify.vercel.app/reddit-bookmarklet.html>):

1. Show your bookmarks bar (`⇧⌘B`).
2. Drag the **Grab Reddit codes** button onto it.

If dragging isn't possible, make a new bookmark by hand and paste the code from
[`/reddit-bookmarklet.js`](../public/reddit-bookmarklet.js), prefixed with
`javascript:`, into the URL field.

## Files

- `public/reddit-bookmarklet.js` — readable source of the bookmarklet.
- `public/reddit-bookmarklet.html` — install page with the draggable, minified link.
- The decoder's multi-code paste handling lives in `app/page.tsx`
  (`runDecode`, `base64Results`).

## Privacy

Everything runs in the browser. The bookmarklet only reads text already on the
Reddit page and writes to your clipboard; nothing is sent anywhere.

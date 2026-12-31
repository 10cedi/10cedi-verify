# Reddit Base64 bookmarklet

A one-click way to pull the Base64 codes out of Reddit posts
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
4. The decoder shows **one row per link**, each with its own **Open** button, so
   you choose which link to open and when. A link you have opened is marked
   **Opened** until the page is reloaded.

A code for a link is Base64 of an address, so it starts with `aHR0` (the
encoding of `http`). The bookmarklet takes words that begin that way and end at
the code's padding, which keeps it from grabbing unrelated text.

### What the decoder does with a paste

The decoder reads a paste of several words for the codes in it
(`lib/base64Codes.ts`). Only what reads as a code becomes a row:

- Lines of ordinary words are left out, and a line under the rows says how many.
- A code that appears twice is shown once.
- Several codes on one line are all read.
- A code that was broken over two lines is put back together.
- A code that holds two links gets a row for each.

A single code with nothing around it is decoded as before.

### Cap on a busy page

A subreddit feed can expose a lot of codes. If more than **25** are found, a
small box in the corner of the page asks first: **Copy the first 25**,
**Copy all**, or **Cancel**. On a single post (always a handful) it just copies
without asking. The cap is the `CAP` constant in `public/reddit-bookmarklet.js`.

### When the browser will not copy

A browser may refuse a copy that no click on the page asked for, for instance
when some seconds have passed since the bookmark was pressed. The bookmarklet
checks that the codes really reached the clipboard before it says "Copied". If
they did not, the same small box appears with a **Copy** button, and pressing it
is a click the browser accepts. If even that is refused, the box shows the codes
selected, ready for ⌘C.

## Install

The draggable install page is served at **`/reddit-bookmarklet.html`**
(e.g. <https://10cedi-verify.vercel.app/reddit-bookmarklet.html>):

1. Show your bookmarks bar (`⇧⌘B`).
2. Drag the **Grab Reddit codes** button onto it.

If dragging isn't possible, make a new bookmark by hand and paste the code from
[`/reddit-bookmarklet.js`](../public/reddit-bookmarklet.js), prefixed with
`javascript:`, into the URL field.

A bookmark keeps the code it was made with. After the bookmarklet changes,
delete the old bookmark and drag the button again.

## Files

- `public/reddit-bookmarklet.js` — the bookmarklet. The only copy of its code.
- `public/reddit-bookmarklet.html` — install page. It reads the file above and
  makes the draggable link from it, so the two cannot drift apart.
- `lib/base64Codes.ts` — reads the codes out of a paste.
- `app/page.tsx` — the decoder (`decodeSeveral`, `runDecode`, `base64Results`).
- `tests/browser/test_codes.py` — browser tests for the decoder and the bookmarklet.

## Privacy

Everything runs in the browser. The bookmarklet only reads text already on the
Reddit page and writes to your clipboard; nothing is sent anywhere.

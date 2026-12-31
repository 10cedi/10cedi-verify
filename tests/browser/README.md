# Browser tests

These drive the real site in a real browser against fake servers. Nothing here touches the live site or a real IPTV server.

## Run them

```bash
pip install playwright && playwright install chromium   # once
tests/browser/run.sh
```

The script builds the site twice (human check off, and on), starts three copies of it (human check off, on, and one that has lost its secret), runs every group and prints `PASS` or `FAIL` for each test, then a total. It takes about four minutes. `SKIP_BUILD=1` reuses the last builds. `CHROME=/path/to/chrome` uses that browser.

## What is here

| File | What it is |
|------|------------|
| `test_basics.py` | Everyday paths: single and bulk checks, channels, Base64, colour modes, Save to Mac, the human check |
| `test_import.py` | The Bulk import tab: reading a pasted list, checking all of it in one go, keeping it, moving through it |
| `test_retry.py` | Working through results: tick boxes, the days filter, opening a failed row, checking rows again |
| `test_codes.py` | Base64 codes: decoding several at once, and the bookmarklet that grabs them from a made-up Reddit page |
| `test_edges.py` | Awkward paths: paste a login, the logo loader under attack, hostile servers (endless, slow and packed answers, a portal that lies about its size), the human check's pass, `/verify`, browser protections, bot blocking |
| `mock-basic.js`, `mock-edge.js` | Fake IPTV servers on port 4001. `mock-basic.js` also answers on 4002, so a list can hold two portals |
| `stub-cloudflare.js` | Loaded into the test servers only. Answers for Cloudflare, makes `pub.test` act as a public website, and gives `mix.test` and `alt.test` private addresses |
| `run.sh` | Builds, starts the servers, runs the groups side by side |

Lines that start `PASS INFO` record how the site behaves today without judging it.

## Not covered

- The real Cloudflare check. It only runs on the live site.
- Real Reddit pages, and the bookmarklet in Firefox or Safari. The tests run it in Chromium on a made-up page.
- A real Safari web app keeping an opened link in its own window.
- A real Mac opening the Save to Mac link.
- Waiting at the rate limit. That needs a build with a lower limit.

# Open the site from the Mac app

The end of the address picks the page that opens. The cursor is already in the box, so the copied login can be pasted with ⌘V.

| Address ends in | Page | What to paste |
| --- | --- | --- |
| `#xtream` | Single, on Xtream | One whole Xtream login |
| `#stalker` | Single, on Stalker | One whole Stalker login |
| `#single` | Single, on Xtream or Stalker, whichever was used last | One whole login. The page switches to Xtream or Stalker to fit. See [paste-a-login.md](paste-a-login.md) |
| `#bulk` | Bulk import | Any number of Xtream and Stalker logins, mixed or not. See [bulk-import.md](bulk-import.md) |

For example, `https://<site>/#bulk`.

Use `#xtream` or `#stalker` when the type of the login is known. `#single` is for when it is not, and for older versions of the app. On all three, pasting a login of the other type still switches the page to fit.

- **Never put a login in the address.** It would stay in the browser's history. The app copies it, and the user pastes it.
- The site removes the ending once it has opened the page, so the same address works again when the site is already open.
- On Bulk import, a list left from last time is selected, so pasting replaces it.
- While a check is running the page stays where it is, and a short message says so.
- Without an ending, the site opens on the page used last.

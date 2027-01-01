# Bulk import

The **Bulk import** tab takes a pasted blob of already-decoded logins, splits it into batches of 50 and checks all of them in one go. It does **not** decode Base64 or follow paste.sh links: the text you paste is already decoded.

Reading the list happens in your browser. Checking sends each login to the site, the same way the Single and Bulk checkers do.

## What you do

1. Paste a list of logins into the box. Xtream and Stalker can be mixed, in any of the layouts below.
2. The page shows what it found, the batches it made, and any lines that look like logins but could not be used.
3. Press **Check all**. The page works through batch 1, 2, 3 and so on by itself, five logins at a time, and says how far it is ("Batch 3 of 8 · 132 of 400 checked").

There is no limit on how much you paste. A very large paste (over 20,000 lines) shows a note that it may take a moment.

## The results

- Every login goes into **one results table**, which fills in as the run goes. It is the same table as the Bulk checker's, so the Working and Failed filters, the days left filter, the tick boxes, sorting, **Copy results** and **Save to Mac** all work across the whole list.
- Xtream and Stalker logins get a table each, because their columns differ. With both kinds in the list, two buttons above the table switch between them.
- The Stalker table covers **every portal in the list in one run**, and its Portal column says which portal each MAC belongs to. Copy results, Save to Mac and opening a row in the single tester all use that row's own portal.
- **Stop** pauses the run. Logins that had no answer yet stay "Not checked"; they are never marked as failed. **Carry on** checks only those. Once every login has an answer the button reads **Check again** and starts from the top.
- If the human check runs out during a run, the run pauses and carries on by itself once the check is passed again.
- Save to Mac sends up to 50 logins in a link. A longer list is saved as a `logins.cedicheck` file for the app to open.

## Picking rows and checking some again

These work the same in the ordinary Bulk checker.

- **Days left** takes a "from" and a "to", both included. Either can be left empty. **No expiry** is for logins with no date: **Show** lists them with the rest, **Only** lists nothing else, **Hide** leaves them out. A range hides failed logins; with Failed selected the days filter is off.
- Every row starts **ticked**. Copy results and Save to Mac take the rows that are showing and ticked, so untick the ones to leave out. The box above the table ticks or unticks every row showing. Rows hidden by a filter keep the tick they had, and ticks are kept after a reload. A new check of the whole list ticks everything again.
- **Retry failed** checks every failed login in the table again, whatever the filters and ticks say. **Check ticked** does the same for the rows showing and ticked. Nothing else in the table changes, and a row keeps its old answer until the new one arrives, so **Stop** loses nothing.
- **Copy link** on a working Xtream row copies that whole login as one link (`get.php` with the username, the password and `type=m3u_plus`), ready to paste into VLC. It works while the rest of the list is still being checked.
- **Check all** and **Check again** ignore the filters and ticks.
- A failed row opens in the single tester, like a working one.
- The date on the results is the date of the whole list. Checking only some rows again does not change it.

## Moving through a long list

When the page is more than two screens long, a small bar stays in the bottom corner. **Top** and **Bottom** go straight to either end. The menu between them jumps to any 50 rows of the results or to any batch, and shows where you are as you scroll. The rows follow the current filter and sorting. The table's column names stay on screen too.

Choosing the place you are already in goes back to its start. Leaving the tab, for instance by opening a row in the single tester, and coming back lands where the list was left. The ordinary Bulk checker gets the same bar with **Top** and **Bottom** when its results run past two screens.

## What is kept

The pasted list and its results stay in your browser when you switch tabs and after a reload. **Clear** empties the Bulk import tab; **Reset** on the other tabs empties everything. A list too large for the browser's storage still works, and the page says it will not survive a reload.

Results stay with their login, so a login added to the list later is the only one checked when you press **Carry on**.

## One batch at a time

Each batch also has **Copy** and **Load into checker**, which puts that batch into the ordinary Bulk checker (50 at most, one portal at a time). If the Bulk checker is still showing results, the page asks before it replaces them.

## Xtream

Any login link with `username` and `password` in it (`get.php` or `player_api.php`):

```
http://domain.com:8080/get.php?username=user1&password=pass1&type=m3u
http://domain.com:8080/get.php?username=user1&password=pass1&type=m3u_plus
```

- An account's `m3u` and `m3u_plus` lines are the same login, so they collapse to **one** entry, kept as the `m3u_plus` form.
- Duplicates (same server, username and password) are dropped.
- Several links on one line are all read. Quotes, a comma or a semicolon around a link are dropped, and so is a label stuck to its front (`M3U:http://…`). A link without `http://` in front is read too.
- A server address with `Username:` and `Password:` on the lines under it is read as one login.

## Stalker

A portal address followed by its MAC addresses. Three layouts are understood:

**Bare** — portal on its own line, then MACs:

```
http://portal.example.com/c/
00:1A:79:12:34:56
00:1A:79:AB:CD:EF
```

**Labelled** — `Portal :` / `MAC Addr:` blocks (extra lines like `Exp date` and `Channels` are ignored):

```
Portal : http://portal.example.com/c/
MAC Addr: 00:1A:79:12:34:56
Exp date: May 31, 2027
Channels: 11071
```

**PowerScan hits** — `Panel ➤` / `Mac ➤` blocks (the `SN`, `DEV`, `Expires` and channel-list lines are ignored):

```
╭─• Panel ➤ http://portal.example.com/c/
├─• Mac ➤ 00:1A:79:12:34:56
├─• Expires ➤ Unlimited (9999 Days)
```

- MACs are grouped under the portal above them, and deduped within each portal.
- A portal and its MAC on the same line belong together, with a space or `|` between them.
- A list that puts each MAC **above** its portal is read that way round. Blank lines split the text into blocks, and a block that starts with a MAC puts each MAC under the portal below it.
- Links that are not the portal do not take the MACs that follow: a `Real URL` or `M3U` line, a Telegram or paste link, a picture or a stream.
- A MAC without separators is read when it is a MAG address (`001A79…`) or alone on its line. A longer run of hex pairs, such as a device ID, is not taken for a MAC.
- Each batch is **one** portal plus up to 50 of its MACs; a portal with more than 50 MACs splits across batches.

## Lines not used

Anything that is not a login link, portal or MAC (labels, counts, channel lists, scan headers) is ignored quietly.

Lines that look like a login but cannot be used are counted under the box as "N lines not used". Opening that shows each line with its line number and the reason:

- a MAC with no portal address anywhere above it,
- a link with a username but no password, or the other way round,
- a `Username:` and `Password:` pair with no server address above it.

## Limits

- `http://` and `https://` versions of the same server count as two logins.
- A bare `username:password` line is not read, because nothing says which server it belongs to.
- Xtream and Stalker are never mixed in the same batch.

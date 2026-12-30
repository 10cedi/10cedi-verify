# Bulk import

The **Bulk import** tab turns a pasted blob of already-decoded logins into ready-to-check batches of 50. It only tidies, dedupes and batches. It does **not** decode Base64, follow paste.sh links, or check anything — the text you paste is already decoded.

The whole tool runs in your browser. Nothing is sent anywhere.

## What you do

1. Paste a list of logins into the box. Xtream and Stalker can be mixed, in any of the layouts below.
2. The tool shows a summary and the batches it made.
3. For each batch, press **Load into checker** to drop it straight into the bulk checker (Xtream or Stalker, in Bulk mode), ready to press **Check all**. Or press **Copy** to copy the batch as text.

There is no limit on how much you paste; it all runs in the browser. A very large paste (over 20,000 lines) shows a note that it may take a moment.

## Xtream

Any line holding a `get.php` login link with `username` and `password`:

```
http://domain.com:8080/get.php?username=user1&password=pass1&type=m3u
http://domain.com:8080/get.php?username=user1&password=pass1&type=m3u_plus
```

- An account's `m3u` and `m3u_plus` lines are the same login, so they collapse to **one** entry, kept as the `m3u_plus` form.
- Duplicates (same server, username and password) are dropped.
- Output: login links, one per line, in batches of 50.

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
- Each batch is **one** portal plus up to 50 of its MACs; a portal with more than 50 MACs splits across batches. Different portals never share a batch, because the checker runs one portal at a time.
- Output per batch: the portal URL, then its MAC addresses one per line.

## What it does not do

- Xtream and Stalker are never mixed in the same batch.
- Anything that is not a login link, portal or MAC — labels, counts, channel lists, scan headers — is ignored.
- A MAC with no portal above it is skipped, because it cannot be batched.

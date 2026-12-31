# Save to Mac

On a Mac, **Save to Mac** hands the logins on screen, after filtering and leaving out unticked rows, to the CediCheck Mac app. The button is hidden on other devices.

## How they arrive

1. **Link:** `cedicheck://save?data=<data>`. `<data>` is the JSON below as UTF-8, in URL-safe Base64 without `=` padding.
2. **File:** `logins.cedicheck`, the same JSON as plain text. The page offers it after every press, because a web page cannot tell whether an app opened.

A list of more than 50 logins is too long for a link, so only the file is made. It downloads straight away. This only happens on the Bulk import tab, which can check a whole list in one go.

The app has to register the `cedicheck` link type and the `.cedicheck` file type. Any web page can open a `cedicheck://` link, so the app should check the data and ask before it adds anything.

## The data

```json
{
  "version": 1,
  "checkedAt": "2026-12-30T10:30:00.000Z",
  "logins": [
    {
      "type": "xtream",
      "server": "http://one.example.com:8080",
      "username": "livingroom",
      "password": "example",
      "loginLink": "http://one.example.com:8080/get.php?username=livingroom&password=example",
      "status": "working",
      "reason": null,
      "expires": "2027-06-01",
      "maxConnections": 2,
      "connectionsInUse": 1,
      "timezone": "Europe/London",
      "tags": ["UK | Sports", "UK | News"]
    },
    {
      "type": "stalker",
      "portalUrl": "http://two.example.com/c",
      "mac": "00:1A:2B:3C:4D:5E",
      "status": "working",
      "reason": null,
      "expires": "never",
      "maxConnections": null,
      "connectionsInUse": null,
      "timezone": null,
      "tags": []
    }
  ]
}
```

- `status` is `working` or `failed`. A login whose expiry date has passed is `failed`.
- `reason` says why a login failed, in the words the page shows, and is `null` for a working one. Some reasons are about the login, such as `Wrong username or password.` or `Expired`. Others are temporary, such as `Request timed out. Try again.` or `Too many requests.`, and do not mean the login is dead. The wording can change and can come from the server being checked, so treat a reason you don't recognise as unknown.
- `expires` is a UTC date, `never`, or `null` when the server did not say.
- `checkedAt` and every field from `expires` on can be `null`.
- `tags` lists the channel groups (Xtream categories or Stalker genres) marked as tags after a single check. Each name appears once, as the server gives it apart from spaces at either end, so tidying names and matching them to saved tags is up to the app. The names come from the server being checked, so treat them as untrusted text.
- `tags` is always there. It is empty when nothing was marked, for a failed check, and for every login in a bulk check, because bulk checks do not load channel groups.
- 24/7 groups cannot be marked, so they are never sent.
- Stalker logins from one press can belong to different portals. Each carries its own `portalUrl`.
- A login that failed because it has expired still gives its date in `expires`, when the server said it.
- Rows that were not checked are left out. That covers a bulk run stopped early and lines that are not valid logins.
- Channels are never sent, and neither are channel groups that were not marked.

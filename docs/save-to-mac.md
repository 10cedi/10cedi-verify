# Save to Mac

On a Mac, **Save to Mac** hands the logins on screen, after filtering, to the CediCheck Mac app. The button is hidden on other devices.

## How they arrive

1. **Link:** `cedicheck://save?data=<data>`. `<data>` is the JSON below as UTF-8, in URL-safe Base64 without `=` padding.
2. **File:** `logins.cedicheck`, the same JSON as plain text. The page offers it after every press, because a web page cannot tell whether an app opened.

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
      "expires": "2027-06-01",
      "maxConnections": 2,
      "connectionsInUse": 1,
      "timezone": "Europe/London"
    },
    {
      "type": "stalker",
      "portalUrl": "http://two.example.com/c",
      "mac": "00:1A:2B:3C:4D:5E",
      "status": "working",
      "expires": "never",
      "maxConnections": null,
      "connectionsInUse": null,
      "timezone": null
    }
  ]
}
```

- `status` is `working` or `failed`. A login whose expiry date has passed is `failed`.
- `expires` is a UTC date, `never`, or `null` when the server did not say.
- `checkedAt` and every field from `expires` on can be `null`.
- Rows that were not checked are left out. That covers a bulk run stopped early and lines that are not valid logins.
- Channels and channel groups are never sent.

# Paste a login

When checking a single login, pasting a whole login anywhere on the page fills every field. On a computer the address box has the cursor when the page opens, so you can paste straight away. It works from either page and switches to the one that fits. The check starts only when you press **Check**.

## Xtream

A link with `username` and `password` in it. It fills the server, username and password.

```
http://one.example.com:8080/get.php?username=livingroom&password=example&type=m3u_plus
```

Special characters in the username or password must be URL-encoded, as in the `loginLink` that [Save to Mac](save-to-mac.md) sends.

## Stalker

The portal address and the MAC address, on two lines. This is the format the CediCheck Mac app should copy. It fills the portal address and MAC address.

```
http://two.example.com/c
00:1A:2B:3C:4D:5E
```

These also work:

- the two in either order, or on one line separated by a space, comma, semicolon or `|`
- labels in front, such as `Portal: ` and `MAC: `
- `-` instead of `:` in the MAC address
- an address without `http://`

## Anything else

Other text is pasted into the box as usual. That covers a server address on its own, and text with more than one login in it.

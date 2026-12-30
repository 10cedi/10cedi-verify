/** iPads report themselves as Macs, so touch support tells them apart. */
function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/** A real Mac, not an iPad reporting itself as one. */
export function isMac(): boolean {
  return /Macintosh/.test(navigator.userAgent) && !isIos();
}

/** The video player this device can open from a web link, or null when there is none. */
export function detectPlayer(): Player | null {
  if (isIos()) return { name: "VLC", link: (url) => `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(url)}` };
  // VLC for Mac has no link that web pages can use, so Macs open IINA.
  if (isMac()) return { name: "IINA", link: (url) => `iina://weblink?url=${encodeURIComponent(url)}` };
  return null;
}

export type Player = { name: string; link: (streamUrl: string) => string };

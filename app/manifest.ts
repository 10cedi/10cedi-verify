import type { MetadataRoute } from "next";

// Safari's File > Add to Dock takes the Dock icon from here. Without it, Safari draws a plain letter.
// The icons are full squares with no see-through parts, because macOS rounds the corners itself.
// "display" is left out on purpose: the web app keeps the toolbar Safari gives a site with no manifest.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CediCheck",
    short_name: "CediCheck",
    id: "/",
    start_url: "/",
    scope: "/",
    icons: [
      { src: "/icons/app-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/app-1024.png", sizes: "1024x1024", type: "image/png" },
    ],
  };
}

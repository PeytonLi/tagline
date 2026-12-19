import type { MetadataRoute } from "next";

// Lets the foreman "Add to Home screen" on Android/iOS so the capture link opens like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tagline",
    short_name: "Tagline",
    description: "Record extra work. Get paid for it.",
    start_url: "/",
    display: "standalone",
    background_color: "#1c1917",
    theme_color: "#1c1917",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}

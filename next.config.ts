import type { NextConfig } from "next";

/**
 * Who gets a page's title, description and canonical address in its <head>. Next sends them later, inside <body>, to
 * everyone it does not know as a simple bot, and Google reads a canonical only in the head. The second line is
 * Next's own list, repeated because this option replaces it (node_modules/next/dist/shared/lib/router/utils/html-bots.js).
 */
const HEAD_FIRST_BOTS = new RegExp(
  "Googlebot|GoogleOther|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|Claude-SearchBot|PerplexityBot|Perplexity-User|AhrefsBot|SemrushBot|Pinterestbot|" +
    String.raw`[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight`,
  "i",
);

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  htmlLimitedBots: HEAD_FIRST_BOTS,
  partialPrefetching: true,
  images: {
    // Photos are resized and converted to WebP on first request (see src/lib/optimized-image.ts).
    qualities: [75, 90],
    // Keep each resized copy for a month: files in /public and uploads never change under the same name.
    minimumCacheTTL: 2678400,
    // Product photos uploaded from the admin live in Vercel Blob.
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  experimental: {
    // Product photos are uploaded through a Server Action. Bigger ones are made smaller in the browser
    // first (see shrink-image.ts), because this has to stay under Vercel's 4.5 MB request limit.
    serverActions: { bodySizeLimit: "4mb" },
  },
  async redirects() {
    // The brand was typed with a mistake until December 2026.
    return [{ source: "/marka/lataffa", destination: "/marka/lattafa", permanent: true }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Nobody else may show the shop inside a page of theirs.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // The service worker must never be served stale, or phones keep an old one.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { Toaster } from "sonner";
import { site } from "@/lib/site";
import "./globals.css";

const onest = Onest({
  variable: "--font-onest",
  subsets: ["latin", "cyrillic"],
  display: "swap",
});

export const metadata: Metadata = {
  // Share images and links need absolute addresses.
  metadataBase: new URL(site.url),
  title: { default: site.title, template: `%s · ${site.name}` },
  description: site.description,
  openGraph: { type: "website", siteName: site.name, locale: "bg_BG", title: site.title, description: site.description },
  twitter: { card: "summary_large_image" },
  // Large picture previews in Google Search, Images and Discover.
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
  // Google Search Console ownership check; Meta's domain check (Business settings → Domains) when its code is set.
  verification: {
    google: "JQHITCDLYJ23jEB0Ez00ZxoEX8oILCSB87yNTECx_4w",
    ...(process.env.META_DOMAIN_VERIFICATION ? { other: { "facebook-domain-verification": process.env.META_DOMAIN_VERIFICATION.trim() } } : {}),
  },
  applicationName: site.name,
  category: "shopping",
  icons: {
    icon: [
      // Small files: the browser downloads one on every first visit (the 512 px one is 255 KB).
      { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/favicon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon-48.png",
    apple: "/apple-touch-icon.png",
  },
  // On an iPhone's home screen the shop opens full screen under this name.
  appleWebApp: { capable: true, title: "Малки и големи", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#eadbd2",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="bg" className={`${onest.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        <Toaster
          position="bottom-center"
          toastOptions={{
            style: {
              borderRadius: "999px",
              background: "#171717",
              color: "#f1e4dc",
              border: "none",
              fontFamily: "var(--font-onest)",
            },
            // Sonner's default description colour is dark grey, which disappears on the dark toast.
            classNames: { description: "text-cream/80!" },
          }}
        />
      </body>
    </html>
  );
}

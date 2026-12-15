import type { Metadata } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { DropGuard } from '@/components/DropGuard';
import { Footer } from '@/components/Footer';
import { MobileBar } from '@/components/MobileBar';
import { OfferBar } from '@/components/OfferBar';
import { Sidebar } from '@/components/Sidebar';
import { Slidey } from '@/components/slidey/Slidey';
import { pageMetadata, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from '@/lib/seo';
import { OFFER_BAR_SCRIPT } from '@/lib/offer';
import { THEME_SCRIPT } from '@/lib/theme';
import './globals.css';

// Self-hosted at build time by Next: no request to Google from the visitor's browser.
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
// Display serif for headings (variable: optical size and softness axes).
const fraunces = Fraunces({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-fraunces',
  axes: ['opsz', 'SOFT'],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  ...pageMetadata({ title: SITE_TITLE, description: SITE_DESCRIPTION, path: '/' }),
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
  applicationName: SITE_NAME,
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-app-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icon-app-180.png', sizes: '180x180' }],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`} suppressHydrationWarning>
      <head>
        {/* Sets the theme (and the theme-color meta it owns) before first paint: no flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Keeps the launch-offer bar hidden before paint once it was closed this session. */}
        <script dangerouslySetInnerHTML={{ __html: OFFER_BAR_SCRIPT }} />
      </head>
      <body className="min-h-dvh font-sans text-[15px] leading-relaxed antialiased">
        <a
          href="#main"
          className="sr-only rounded-md bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
        >
          Skip to content
        </a>
        <div className="flex min-h-dvh">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <OfferBar />
            <MobileBar />
            <main
              id="main"
              className="flex-1 overflow-x-clip px-4 pt-8 pb-24 sm:px-8 lg:px-12 lg:pt-14"
            >
              <div className="mx-auto w-full max-w-[920px]">{children}</div>
            </main>
            <Footer />
          </div>
        </div>
        <Slidey />
        <DropGuard />
      </body>
    </html>
  );
}

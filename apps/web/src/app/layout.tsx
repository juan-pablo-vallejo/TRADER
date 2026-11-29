import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import { LanguageProvider } from "./i18n";
import { requestLanguage } from "./i18n/server";
import "./theme.css";
import "./looks.css";
import "./brand-fonts.css";
import { cookies } from "next/headers";
import { devIdentityEnabled } from "@trader/api";

// Inter, from the repository itself (fonts/, with its license): the content security policy
// admits no font host, so nothing is fetched from one. One variable file, every weight.
// Not preloaded: at 352 KB, with every script Inter draws, it would be asked for on every
// page, the homepage among them, where it is most of what stands before the first photo on
// a slow connection (Lighthouse, mobile: 86, and 98 with this one request blocked). A page
// that sets text in it fetches it when its stylesheet asks; the homepage sets its text in
// the Latin cut instead ((public)/page.tsx).
// This build lists every preloadable font under every page, so a preload is all or none.
const inter = localFont({
  src: "./fonts/InterVariable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  // A page names itself (i18n/server.ts, titled); "TRADER" follows, and stands alone where
  // a page names nothing.
  title: { default: "TRADER", template: "%s · TRADER" },
  description: "Time tracking, scheduling and invoicing for painting contractors",
};

// The document and the type, and nothing else. Three layouts sit beneath it, one per route
// group: `(public)`, the pages anyone may read, with no menu and nothing of Clerk loaded;
// `(auth)`, sign-in on D'Sierra's brand, beside their navy; `(office)`, the header and the menu.
// A route group's name is not part of an address.
//
// The language is chosen here, on the server, from the person's cookie or their browser
// (i18n/language.ts): the first paint is already in it, and `lang` says which it is.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const language = await requestLanguage();
  // office-looks only: the direction shown, under the development identity alone.
  const asked = devIdentityEnabled(process.env)
    ? (await cookies()).get("trader_look")?.value
    : undefined;
  const look = ["trim", "band", "bold"].includes(asked ?? "") ? asked : undefined;
  return (
    <html lang={language} className={inter.variable} data-look={look}>
      <body>
        <LanguageProvider language={language}>{children}</LanguageProvider>
      </body>
    </html>
  );
}

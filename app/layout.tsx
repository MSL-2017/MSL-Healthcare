import type { Metadata } from "next";
import Header from "./header";
import CookieConsent from "./cookie-consent";
import Footer from "./footer";
import Motion from "./motion";
import Partners from "./partners";
import RecCredential from "./rec-credential";
import { origin } from "./site";
import "./globals.css";
import "./design.css";
import "./v2.css";

const googleVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  title: "MSL Healthcare",
  description: "Specialist nursing recruitment for NHS and private providers across the UK.",
  verification: googleVerification ? { google: googleVerification } : undefined,
};
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="en-GB"><body><CookieConsent><Header/><main id="main" tabIndex={-1}>{children}</main><Partners/><RecCredential/><Footer/><Motion/></CookieConsent></body></html>
}

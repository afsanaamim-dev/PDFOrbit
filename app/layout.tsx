
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { PdfFileHandoffProvider } from "@/components/PdfFileHandoffProvider";
import SiteFooter from "@/components/SiteFooter";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "PDFOrbit | Privacy-First PDF Workspace",
    template: "%s | PDFOrbit",
  },
  description:
    "A privacy-first PDF workspace. Merge, split, convert, edit, and manage PDF files with browser-side processing.",
  metadataBase: new URL("https://pdf-orbit.vercel.app"),
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: {
    google: "_4FgZxQ3JbJiVV1UjxXxZGYCtef0KXZvPzuxKUJp_Po",
  },
  openGraph: {
    type: "website",
    url: "https://pdf-orbit.vercel.app/",
    title: "PDFOrbit | Privacy-First PDF Workspace",
    description: "Browser-side PDF tools for organizing, converting, editing and securing PDF documents.",
    siteName: "PDFOrbit",
    images: [
      {
        url: "https://pdf-orbit.vercel.app/og-image.png",
        width: 1200,
        height: 630,
        alt: "PDFOrbit - Privacy-First PDF Workspace",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "PDFOrbit | Privacy-First PDF Workspace",
    description: "Browser-side PDF tools for organizing, converting, editing and securing PDF documents.",
    images: [
      {
        url: "https://pdf-orbit.vercel.app/og-image.png",
        alt: "PDFOrbit - Privacy-First PDF Workspace",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <PdfFileHandoffProvider>
          <div className="flex-1">{children}</div>
        </PdfFileHandoffProvider>
        <SiteFooter />
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { AppHeader } from "@/components/app-header";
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
  title: "Skyreon | Enterprise Data Migration Tool",
  description:
    "Skyreon enterprise data migration platform to upload Excel/CSV or SQL data, auto-discover schemas, map fields, validate rules, and synchronize to IFS Cloud or Excel.",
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
      <body className="flex min-h-full flex-col subtle-mesh-bg text-foreground">
        <AppHeader />
        <div className="flex-1">
          {children}
        </div>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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
  title: "FreshMart Store & Udhar Khata Manager",
  description: "Industry-grade Store POS, Inventory, and AI Udhar Book Management",
};

import { Toaster } from 'react-hot-toast';
import { AppQueryProvider } from '@/lib/queryClient';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AppQueryProvider>
          {children}
          <Toaster position="top-right" />
        </AppQueryProvider>
      </body>
    </html>
  );
}

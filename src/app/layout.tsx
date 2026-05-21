import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "NetAgent — Autonomous Service Quality Network",
  description: "Autonomous service quality monitoring and reputation oracle for the Kite AI blockchain. Powered by x402 payments and on-chain reputation scoring.",
  keywords: ["NetAgent", "Kite AI", "blockchain", "x402", "service quality", "reputation oracle", "decentralized monitoring"],
  authors: [{ name: "NetAgent Team" }],
  icons: {
    icon: "https://z-cdn.chatglm.cn/z-ai/static/logo.svg",
  },
  openGraph: {
    title: "NetAgent — Autonomous Service Quality Network",
    description: "Decentralized service quality monitoring on Kite AI blockchain",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "NetAgent — Autonomous Service Quality Network",
    description: "Decentralized service quality monitoring on Kite AI blockchain",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} antialiased bg-na-base text-na-text-primary`}
        style={{ fontFamily: "var(--font-inter), 'Inter', system-ui, sans-serif" }}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}

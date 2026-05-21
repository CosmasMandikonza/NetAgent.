import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/layout/Providers";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";

export const metadata: Metadata = {
  title: "NetAgent — Autonomous Service Quality Network",
  description:
    "Real-time service quality monitoring and on-chain reputation dashboard for the Kite AI network",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-na-base text-na-text-primary antialiased">
        <Providers>
          <div className="flex h-screen overflow-hidden">
            {/* Sidebar — fixed left */}
            <Sidebar />

            {/* Right side: TopBar + Content */}
            <div className="flex flex-1 flex-col ml-sidebar min-w-0">
              {/* TopBar — fixed top right of sidebar */}
              <TopBar />

              {/* Main content area */}
              <main className="flex-1 overflow-y-auto mt-topbar dot-grid p-6">
                {children}
              </main>
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}

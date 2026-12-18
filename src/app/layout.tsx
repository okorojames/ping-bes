import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KeepAlive Monitor",
  description: "Monitor your applications and keep your endpoints reachable.",
  icons: {
    icon: "/ping-bes.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

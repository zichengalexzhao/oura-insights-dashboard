import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Oura Insights Dashboard",
  description:
    "A private space to explore your sleep, recovery, stress, and activity with Oura.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";
import "./landing.css";

export const metadata: Metadata = {
  title: "Accord: hire freelancers, pay safely in tUSD8",
  description:
    "Post a job, hire a freelancer and pay per milestone from escrow on QDay Aevum. Fair disputes, on-chain track record.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

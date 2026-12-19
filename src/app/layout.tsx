import type { Metadata } from "next";
import { DialogFocus } from "@/components/dialog-focus";
import "./globals.css";
import "./workspace.css";
import "./redesign.css";

export const metadata: Metadata = {
  title: "Kryntel Growth Desk",
  description: "Evidence-first business development workspace for Kryntel.ai",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-full flex flex-col">{children}<DialogFocus/></body>
    </html>
  );
}

import type { ReactNode } from "react";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import Workspace from "./workspace";
import "./globals.css";

export const metadata = {
  title: "cliff. · Engineering workspace",
  description: "Support tickets, investigations and engineer review.",
};

const appearance = `try{document.documentElement.toggleAttribute('data-still',localStorage.getItem('cliff.core')==='still');const t=localStorage.getItem('cliff.theme');document.documentElement.dataset.theme=t==='obsidian'?'obsidian':'stone'}catch{}`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={GeistSans.variable + " " + GeistMono.variable}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearance }} />
      </head>
      <body>
        <Workspace>{children}</Workspace>
      </body>
    </html>
  );
}

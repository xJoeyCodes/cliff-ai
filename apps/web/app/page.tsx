"use client";
import Link from "next/link";
import {
  MessageCircle,
  ArrowUpRight,
  PanelsTopLeft,
  Store,
} from "lucide-react";
import { CliffCore } from "./core";
import { ThemeButton } from "./workspace";
import "./channels.css";

export default function Entry() {
  return (
    <div className="doors">
      <header className="customerbar">
        <span className="brand">
          cliff<span>.</span>
        </span>
        <div className="ml-auto">
          <ThemeButton />
        </div>
      </header>
      <main className="threshold">
        <CliffCore />
        <h1>Welcome to Cliff</h1>
        <p className="text-muted mt-2">Choose how you work with Mercury.</p>
        <div className="gateways">
          <Link href="/mercury">
            <div className="flex justify-between items-center">
              <MessageCircle />
              <ArrowUpRight />
            </div>
            <h2>I&apos;m a customer</h2>
            <p>
              Report a problem, suggest a feature or chat with Mercury
              engineering.
            </p>
            <strong>Open Mercury support</strong>
          </Link>
          <Link href="/inbox">
            <div className="flex justify-between items-center">
              <PanelsTopLeft />
              <ArrowUpRight />
            </div>
            <h2>I&apos;m on the team</h2>
            <p>
              Answer customers, investigate issues and review changes before
              release.
            </p>
            <strong>Open engineering inbox</strong>
          </Link>
        </div>
        <Link href="/shop" className="shopLink">
          <Store /> Try the Mercury storefront <ArrowUpRight />
        </Link>
      </main>
    </div>
  );
}

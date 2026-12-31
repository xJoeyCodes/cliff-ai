"use client";
import { demo } from "../demo";
import Link from "next/link";
import { useState } from "react";
import { MessageCircle, X } from "lucide-react";
import "../channels.css";

export default function Storefront() {
  const [support, set] = useState(false);
  if (demo)
    return (
      <main className="mx-auto max-w-xl p-10">
        <h1>Mercury</h1>
        <p>
          In the browser demo, try reporting a checkout issue to engineering.
        </p>
        <Link href="/mercury" className="btn primary">
          Open Mercury support
        </Link>
      </main>
    );
  const src = "http://127.0.0.1:8100/";
  return (
    <main className={"shopPreview " + (support ? "opened" : "")}>
      <header>
        <Link href="/" className="brand">
          cliff<span>.</span>
        </Link>
        <span>Mercury · Local shop</span>
        <button
          onClick={() => set(!support)}
          className="btn primary ml-auto"
          aria-expanded={support}
        >
          {support ? (
            <>
              <X />
              Close help
            </>
          ) : (
            <>
              <MessageCircle />
              Help & feedback
            </>
          )}
        </button>
      </header>
      <div>
        {src && (
          <iframe
            title="Mercury storefront"
            src={src}
            referrerPolicy="no-referrer"
          />
        )}
        {support && (
          <aside>
            <iframe title="Mercury support" src="/mercury?embedded=1" />
          </aside>
        )}
      </div>
    </main>
  );
}

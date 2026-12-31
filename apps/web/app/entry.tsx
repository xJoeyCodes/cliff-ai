"use client";
import { CliffCore } from "./core";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Play, ArrowUpRight } from "lucide-react";
export function Demo() {
  const [open, setOpen] = useState(false),
    box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const el = box.current!;
    function close(e: Event) {
      if (!el.contains(e.target as Node)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        el.querySelector("button")?.focus();
      }
    }
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, [open]);
  return (
    <div className="pick" ref={box}>
      <button
        className="solid"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Try demo <ChevronDown />
      </button>
      {open && (
        <div>
          <Link prefetch={false} href="/mercury">
            <b>
              Customer portal <ArrowUpRight />
            </b>
            Submit a request and talk to Mercury engineering.
          </Link>
          <Link prefetch={false} href="/inbox">
            <b>
              Engineering workspace <ArrowUpRight />
            </b>
            Read requests, reply and inspect investigation work.
          </Link>
        </div>
      )}
    </div>
  );
}
export function Watch() {
  return (
    <button
      className="outlined"
      onClick={() => {
        document.getElementById("how")?.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
        window.dispatchEvent(new Event("cliff-watch"));
      }}
    >
      <Play /> Watch Cliff work
    </button>
  );
}

// Sample two ridgelines in cross section, like the stacked contours of Cliff Core.
export function Landscape() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext("2d");
    if (!ctx) return;
    function draw() {
      const w = el.clientWidth,
        h = el.clientHeight,
        d = Math.min(devicePixelRatio, 2);
      el.width = w * d;
      el.height = h * d;
      const pen = ctx!;
      pen.scale(d, d);
      pen.strokeStyle = "#547ea9";
      pen.lineWidth = 0.85;
      for (const side of [0, 1]) {
        pen.save();
        if (side) {
          pen.translate(w, 0);
          pen.scale(-1, 1);
        }
        for (let i = 0; i < 85; i++) {
          const t = i / 84;
          pen.beginPath();
          for (let x = 0; x < w * 0.57; x += 3) {
            const u = x / w,
              peak = Math.exp(-Math.pow((u - 0.105 + 0.105 * t) / 0.091, 2));
            const y =
              h *
              (0.46 +
                u * 0.88 +
                t * 0.54 -
                (0.145 + 0.05 * side) * peak +
                0.044 * Math.sin(19 * u + side * 3 - t * 5) +
                0.026 * Math.sin(40 * u + t * 3));
            pen.lineTo(x, y);
          }
          pen.globalAlpha = 0.22 + t * 0.53;
          pen.stroke();
        }
        pen.restore();
      }
    }
    const obs = new ResizeObserver(draw);
    obs.observe(el);
    return () => {
      obs.disconnect();
    };
  }, []);
  return <canvas aria-hidden="true" ref={canvas} />;
}

export function HeroStack() {
  const stack = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const motion = matchMedia(
      "(min-width: 761px) and (prefers-reduced-motion: no-preference)",
    );
    const drawing = stack.current!;
    let frame = 0;
    let progress = 0;
    function updateDepth() {
      frame = 0;
      if (!drawing) return;
      if (
        !motion.matches ||
        document.documentElement.hasAttribute("data-still")
      ) {
        progress = 0;
        drawing.style.removeProperty("--travel");
        return;
      }
      const rect = drawing.getBoundingClientRect();
      const target = Math.max(
        0,
        Math.min(1, scrollY / Math.max(180, rect.width)),
      );
      progress += (target - progress) * 0.18;
      if (Math.abs(target - progress) < 0.001 || rect.bottom < -80)
        progress = target;
      drawing.style.setProperty("--travel", String(progress));
      if (progress !== target) queueDepth();
    }
    function queueDepth() {
      if (!frame) frame = requestAnimationFrame(updateDepth);
    }
    motion.addEventListener("change", queueDepth);
    window.addEventListener("scroll", queueDepth, { passive: true });
    window.addEventListener("resize", queueDepth);
    queueDepth();
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", queueDepth);
      window.removeEventListener("scroll", queueDepth);
      window.removeEventListener("resize", queueDepth);
    };
  }, []);
  return (
    <div ref={stack} className="strataDrawing">
      <i />
      <i />
      <i />
      <i />
      <CliffCore />
    </div>
  );
}

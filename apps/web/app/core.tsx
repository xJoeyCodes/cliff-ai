"use client";
import { memo, useEffect, useId, useRef } from "react";
import { pending } from "./client";
import "./core.css";

function phase(state: string, stage?: string | null) {
  if (state === pending) return "review";
  if (state === "approved" || state === "verified") return "completed";
  if (
    state === "rolled_back" ||
    /failed|invalidated|interrupted|rejected/.test(state)
  )
    return "failed";
  if (state === "releasing") return "validating";
  if (state !== "running") return "idle";
  switch (stage) {
    case "reproducing":
    case "diagnosing":
    case "validating":
      return stage;
    default:
      return "investigating";
  }
}

// The perimeter follows a chipped corner. Offset contours suggest a fault line.
const plane =
  "M21 51 L35 36 L66 21 L91 17 L135 34 L141 43 L127 56 L89 76 L76 78 L45 65 Z";
export const CliffCore = memo(function CliffCore({
  state = "idle",
  stage,
}: {
  state?: string;
  stage?: string | null;
}) {
  const id = useId();
  const root = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) =>
      el.toggleAttribute("data-visible", entry.isIntersecting),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <svg
      ref={root}
      aria-hidden="true"
      className="core"
      data-phase={phase(state, stage)}
      viewBox="0 0 160 154"
    >
      <defs>
        <linearGradient id={id + "face"} x2="1" y2=".48">
          <stop stopColor="#eff7ff" />
          <stop offset=".48" stopColor="#a3bddc" />
          <stop offset="1" stopColor="#547bad" />
        </linearGradient>
        <linearGradient id={id + "wall"}>
          <stop stopColor="#5479a3" />
          <stop offset=".48" stopColor="#294973" />
          <stop offset=".51" stopColor="#193052" />
          <stop offset="1" stopColor="#335683" />
        </linearGradient>
        <radialGradient id={id + "shade"}>
          <stop stopColor="currentColor" stopOpacity=".26" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="80" cy="137" rx="61" ry="10" fill={`url(#${id}shade)`} />
      <g className="suspension">
        {[3, 2, 1, 0].map((i) => (
          <g
            key={i}
            transform={`translate(${[0, -4, 3, -1][i]} ${i * 18 - 7})`}
          >
            <g className="stratum">
              <path
                d="M21 51 L21 59 L45 73 L76 86 L89 84 L127 64 L141 51 L141 43 Z"
                fill={`url(#${id}wall)`}
              />
              <path
                d={plane}
                fill={i === 2 ? "#eda771" : `url(#${id}face)`}
                stroke="#d9eaff"
                strokeWidth=".8"
              />
              {i === 0 &&
                [0.87, 0.74, 0.61, 0.48, 0.35, 0.22].map((size) => (
                  <path
                    key={size}
                    d={plane}
                    transform={`translate(92 44) scale(${size}) translate(-92 -44)`}
                    fill="none"
                    stroke="#f6fcff"
                    strokeWidth="1.1"
                  />
                ))}
            </g>
          </g>
        ))}
      </g>
    </svg>
  );
});

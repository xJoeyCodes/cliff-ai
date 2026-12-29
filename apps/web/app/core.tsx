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

const plane =
  "M23 53 Q18 50 24 46 L73 21 Q80 18 87 21 L137 40 Q144 43 137 48 L89 76 Q83 79 76 76 Z";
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
          <g key={i} transform={`translate(0 ${i * 17 - 7})`}>
            <g className="stratum">
              <path
                d="M21 49 L21 56 Q21 59 25 61 L76 84 Q83 87 89 84 L138 55 Q141 53 141 50 L141 44 Z"
                fill={`url(#${id}wall)`}
              />
              <path
                d={plane}
                fill={i === 2 ? "#eda771" : `url(#${id}face)`}
                stroke="#d9eaff"
                strokeWidth=".8"
              />
              {i === 0 &&
                [0.84, 0.68, 0.52, 0.36].map((size) => (
                  <path
                    key={size}
                    d={plane}
                    transform={`translate(81 48) scale(${size}) translate(-81 -48)`}
                    fill="none"
                    stroke="#f6fcff"
                    strokeWidth="1.3"
                  />
                ))}
            </g>
          </g>
        ))}
      </g>
    </svg>
  );
});

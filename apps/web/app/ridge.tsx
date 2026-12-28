// A family of elevation traces, sampled in a fixed viewBox for both themes.
const hill = (x: number, center: number, w: number) =>
  Math.exp(-(((x - center) / w) ** 2));
function trace(row: number) {
  const t = row / 39;
  const points = [];
  for (let i = 0; i <= 260; i++) {
    const x = (i - 130) / 130;
    const u = x + 0.13 * t + 0.045 * Math.sin(x * 9 + 2 * t);
    const slope =
      99 * hill(u, 0.135, 0.16) +
      42 * hill(u, -0.1, 0.115) +
      53 * hill(u, -0.38, 0.165) +
      43 * hill(u, 0.49, 0.16) +
      23 * hill(u, 0.67, 0.2) +
      20 * hill(u, -0.63, 0.17);
    const detail =
      Math.sin(u * 50 + 2 * t) * 3 +
      Math.cos(103 * u) * 1.7 +
      Math.sin(167 * u + t) * 1.05 +
      Math.cos(277 * u) * 0.62;
    const height =
      (1 - t) ** 0.9 * slope +
      23 * Math.sin(Math.PI * t) * hill(x, -0.25, 0.45) +
      10 * Math.sin(2 * Math.PI * t + x * 7) +
      detail * (1 - t) * 1.5;
    points.push(
      i * 2 +
        "," +
        (132 - Math.max(0, height) * (1 - Math.abs(x) ** 5)).toFixed(1),
    );
  }
  return "M" + points.join(" L");
}
const lines = Array.from({ length: 39 }, (_, i) => trace(i));
export function Ridge() {
  return (
    <svg viewBox="0 0 520 136" aria-hidden="true" className="ridge">
      <defs>
        <linearGradient id="fade">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".19" stopColor="white" />
          <stop offset=".81" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id="edges">
          <rect width="520" height="136" fill="url(#fade)" />
        </mask>
      </defs>
      <g mask="url(#edges)">
        <circle cx="192" cy="54" r="25" fill="#d58a55" />
        <path d={lines[0] + " L520,136 H0Z"} fill="var(--background)" />
        <g
          stroke="currentColor"
          fill="none"
          strokeWidth="1"
          strokeLinejoin="round"
        >
          {lines.map((line, i) => (
            <path key={i} d={line} opacity={0.91 - i * 0.012} />
          ))}
        </g>
      </g>
    </svg>
  );
}

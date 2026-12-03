"use client";

// 轻量 SVG 图表：零依赖，纯前端渲染，手机上可直接看。
// 数据全部来自调用方传入的真实计算结果，不含任何示意数据。
const W = 600;
const PAD_X = 8;
const PAD_TOP = 18;
const PAD_BOTTOM = 22;

function niceTicks(min: number, max: number): { min: number; max: number } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  if (min === max) return { min: min - 1, max: max + 1 };
  const pad = (max - min) * 0.08;
  return { min: min - pad, max: max + pad };
}

// 折线图（带面积填充）：净值曲线、回撤曲线共用。
// values 为按时间顺序的数值；xLabels 为起止标签（如日期），不传则显示序号。
export function LineChart({
  values,
  height = 200,
  stroke = "#d6b46a",
  fill = "#d6b46a22",
  yFmt = (v: number) => v.toFixed(2),
  xLabels,
  zeroLine = false,
}: {
  values: number[];
  height?: number;
  stroke?: string;
  fill?: string;
  yFmt?: (v: number) => string;
  xLabels?: [string, string];
  zeroLine?: boolean;
}) {
  if (values.length < 2) return null;
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const { min, max } = niceTicks(rawMin, rawMax);
  const innerH = height - PAD_TOP - PAD_BOTTOM;
  const x = (i: number) => PAD_X + (i / (values.length - 1)) * (W - PAD_X * 2);
  const y = (v: number) => PAD_TOP + (1 - (v - min) / (max - min)) * innerH;
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `M ${x(0).toFixed(1)},${(PAD_TOP + innerH).toFixed(1)} L ${values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" L ")} L ${x(values.length - 1).toFixed(1)},${(PAD_TOP + innerH).toFixed(1)} Z`;
  const zeroY = zeroLine && min < 0 && max > 0 ? y(0) : null;
  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      style={{ width: "100%", height: "auto", display: "block" }}
      role="img"
      aria-label="line chart"
    >
      <text x={PAD_X} y={12} fill="var(--muted)" fontSize={10}>
        {yFmt(max)}
      </text>
      <text x={PAD_X} y={PAD_TOP + innerH - 2} fill="var(--muted)" fontSize={10}>
        {yFmt(min)}
      </text>
      {zeroY !== null ? (
        <line x1={PAD_X} y1={zeroY} x2={W - PAD_X} y2={zeroY} stroke="var(--muted)" strokeWidth={1} strokeDasharray="4 4" opacity={0.6} />
      ) : null}
      <path d={area} fill={fill} stroke="none" />
      <polyline points={pts} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {xLabels ? (
        <>
          <text x={PAD_X} y={height - 8} fill="var(--muted)" fontSize={10} textAnchor="start">
            {xLabels[0]}
          </text>
          <text x={W - PAD_X} y={height - 8} fill="var(--muted)" fontSize={10} textAnchor="end">
            {xLabels[1]}
          </text>
        </>
      ) : null}
    </svg>
  );
}

// 直方图：蒙特卡洛期末价格分布。bins 个等宽区间，柱高为落入该区间的路径数。
export function Histogram({
  values,
  bins = 20,
  height = 180,
  color = "#d6b46a",
  xFmt = (v: number) => v.toFixed(0),
}: {
  values: number[];
  bins?: number;
  height?: number;
  color?: string;
  xFmt?: (v: number) => string;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return null;
  const counts = new Array<number>(bins).fill(0);
  const width = (max - min) / bins;
  for (const v of values) {
    const idx = Math.min(bins - 1, Math.floor((v - min) / width));
    counts[idx]++;
  }
  const maxCount = Math.max(...counts);
  const innerH = height - PAD_TOP - PAD_BOTTOM;
  const barW = (W - PAD_X * 2) / bins;
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      style={{ width: "100%", height: "auto", display: "block" }}
      role="img"
      aria-label="histogram"
    >
      <text x={PAD_X} y={12} fill="var(--muted)" fontSize={10}>
        {maxCount}
      </text>
      {counts.map((c, i) => {
        const h = maxCount > 0 ? (c / maxCount) * innerH : 0;
        return (
          <rect
            key={i}
            x={PAD_X + i * barW + 1}
            y={PAD_TOP + innerH - h}
            width={Math.max(1, barW - 2)}
            height={h}
            fill={color}
            opacity={0.85}
          />
        );
      })}
      <text x={PAD_X} y={height - 8} fill="var(--muted)" fontSize={10} textAnchor="start">
        {xFmt(min)}
      </text>
      <text x={W / 2} y={height - 8} fill="var(--muted)" fontSize={10} textAnchor="middle">
        {xFmt(median)}
      </text>
      <text x={W - PAD_X} y={height - 8} fill="var(--muted)" fontSize={10} textAnchor="end">
        {xFmt(max)}
      </text>
    </svg>
  );
}

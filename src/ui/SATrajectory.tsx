import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface TrajPoint {
  iter: number;
  currentProfit: number;
  bestProfit: number;
  T: number;
}

/** SAのコスト軌跡+温度チャート。温度をいじると軌跡が暴れる/収束するのが見どころ */
export default function SATrajectory({ data }: { data: TrajPoint[] }) {
  if (data.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-xs text-ink/40 border border-dashed border-ink/20 rounded">
        Start を押すと探索の軌跡がここに描かれます
      </div>
    );
  }
  return (
    <div className="h-44">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#e4ddd0" strokeDasharray="3 3" />
          <XAxis
            dataKey="iter"
            tick={{ fontSize: 9, fontFamily: "IBM Plex Mono" }}
            tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
          />
          <YAxis
            yAxisId="profit"
            tick={{ fontSize: 9, fontFamily: "IBM Plex Mono" }}
            width={44}
            tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
          />
          <YAxis
            yAxisId="temp"
            orientation="right"
            tick={{ fontSize: 9, fontFamily: "IBM Plex Mono" }}
            width={36}
            tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)))}
          />
          <Tooltip
            formatter={(value: number, name: string) =>
              name === "T" ? Math.round(value) : `¥${Math.round(value).toLocaleString()}`
            }
            labelFormatter={(l) => `iter ${l}`}
            contentStyle={{ fontSize: 11, fontFamily: "IBM Plex Mono", background: "#f7f3ec" }}
          />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          <Line
            yAxisId="profit"
            type="monotone"
            dataKey="currentProfit"
            name="現在解"
            stroke="var(--color-warn)"
            dot={false}
            strokeWidth={1.2}
            isAnimationActive={false}
          />
          <Line
            yAxisId="profit"
            type="monotone"
            dataKey="bestProfit"
            name="ベスト"
            stroke="var(--color-forest)"
            dot={false}
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="T"
            name="T"
            stroke="var(--color-blueprint)"
            dot={false}
            strokeWidth={1}
            strokeDasharray="4 3"
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

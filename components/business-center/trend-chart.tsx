"use client"

import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { TrendPoint } from "@/lib/business-center/executive"

const money = (v: number) => new Intl.NumberFormat("en-AE", { maximumFractionDigits: 0 }).format(v)
const compact = (v: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(v)

export function TrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <div className="h-72 w-full" role="img" aria-label="Invoiced revenue, cash collected and costs over the last 12 months">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="month" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={compact} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} axisLine={false} tickLine={false} width={44} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)" }}
            formatter={(v) => `AED ${money(Number(v))}`}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted-foreground)" }} />
          <Bar dataKey="invoiced" name="Invoiced" fill="var(--primary)" radius={[4, 4, 0, 0]} />
          <Bar dataKey="collected" name="Collected" fill="var(--muted-foreground)" radius={[4, 4, 0, 0]} />
          <Line dataKey="costs" name="Expenses + salaries" stroke="var(--warning)" strokeWidth={2} dot={false} type="monotone" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

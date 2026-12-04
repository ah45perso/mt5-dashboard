import type { ReactNode } from "react";
import { GripHorizontal } from "lucide-react";

interface KpiCardProps {
  label: string;
  value: string;
  subtext?: string;
  tone?: "profit" | "loss" | "neutral" | "accent";
  icon?: ReactNode;
  editMode: boolean;
}

const TONE_CLASS: Record<NonNullable<KpiCardProps["tone"]>, string> = {
  profit: "text-profit",
  loss: "text-loss",
  accent: "text-accent",
  neutral: "text-terminal-text",
};

export function KpiCard({
  label,
  value,
  subtext,
  tone = "neutral",
  icon,
  editMode,
}: KpiCardProps) {
  return (
    <div
      className={`flex h-full w-full flex-col justify-between rounded-xl border bg-terminal-panel px-4 py-3 transition-colors ${
        editMode
          ? "widget-drag-handle cursor-grab border-accent/60 ring-1 ring-accent/20 active:cursor-grabbing"
          : "border-terminal-border"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-terminal-muted">
          {label}
        </span>
        <div className="flex items-center gap-1.5 text-terminal-muted">
          {editMode && <GripHorizontal className="h-3.5 w-3.5 text-accent" />}
          {icon}
        </div>
      </div>
      <div className={`mt-1 truncate font-mono text-xl font-bold ${TONE_CLASS[tone]}`}>
        {value}
      </div>
      {subtext && (
        <div className="truncate text-[11px] text-terminal-muted">{subtext}</div>
      )}
    </div>
  );
}

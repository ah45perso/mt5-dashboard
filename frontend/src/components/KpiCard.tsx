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
      className={`glass-card flex h-full w-full flex-col justify-between px-4 py-3 transition-all ${
        editMode
          ? "widget-drag-handle cursor-grab ring-1 ring-accent/70 active:cursor-grabbing"
          : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-terminal-muted">
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          {editMode && <GripHorizontal className="h-3.5 w-3.5 text-accent" />}
          {icon && (
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/[0.06] text-accent">
              {icon}
            </span>
          )}
        </div>
      </div>
      <div
        className={`mt-1 truncate font-mono tabular-nums text-xl font-bold tracking-tight ${TONE_CLASS[tone]}`}
      >
        {value}
      </div>
      {subtext && (
        <div className="truncate font-mono tabular-nums text-[11px] text-terminal-muted">
          {subtext}
        </div>
      )}
    </div>
  );
}

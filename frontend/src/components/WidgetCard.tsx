import type { ReactNode } from "react";
import { GripHorizontal } from "lucide-react";

interface WidgetCardProps {
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  editMode: boolean;
  children: ReactNode;
}

export function WidgetCard({
  title,
  subtitle,
  headerRight,
  editMode,
  children,
}: WidgetCardProps) {
  return (
    <div
      className={`glass-card flex h-full w-full flex-col overflow-hidden transition-all ${
        editMode ? "ring-1 ring-accent/70" : ""
      }`}
    >
      <div
        className={`flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-2.5 ${
          editMode
            ? "widget-drag-handle cursor-grab bg-white/[0.04] active:cursor-grabbing"
            : ""
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {editMode && <GripHorizontal className="h-4 w-4 shrink-0 text-accent" />}
          <h2 className="truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-terminal-muted">
            {title}
          </h2>
          {subtitle && (
            <span className="truncate text-[11px] text-terminal-muted/70">
              {subtitle}
            </span>
          )}
        </div>
        {headerRight && <div className="ml-2 shrink-0">{headerRight}</div>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3.5">{children}</div>
    </div>
  );
}

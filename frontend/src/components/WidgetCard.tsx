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
      className={`flex h-full w-full flex-col overflow-hidden rounded-xl border bg-terminal-panel shadow-sm transition-colors ${
        editMode
          ? "border-accent/60 ring-1 ring-accent/20"
          : "border-terminal-border"
      }`}
    >
      <div
        className={`flex shrink-0 items-center justify-between border-b border-terminal-border/80 px-3.5 py-2 ${
          editMode ? "widget-drag-handle cursor-grab active:cursor-grabbing bg-terminal-elevated/70" : ""
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {editMode && <GripHorizontal className="h-4 w-4 shrink-0 text-accent" />}
          <h2 className="truncate text-xs font-semibold uppercase tracking-wider text-terminal-muted">
            {title}
          </h2>
          {subtitle && (
            <span className="truncate text-xs text-terminal-muted/70">{subtitle}</span>
          )}
        </div>
        {headerRight && <div className="ml-2 shrink-0">{headerRight}</div>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3.5">{children}</div>
    </div>
  );
}

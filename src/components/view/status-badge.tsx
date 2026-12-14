import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import type { MonthStatus } from "@/engine";

const STYLE: Record<MonthStatus, { cls: string; Icon: typeof Clock }> = {
  OK: { cls: "text-emerald-700 dark:text-emerald-400", Icon: CheckCircle2 },
  BREAK: { cls: "text-red-700 dark:text-red-400 font-semibold", Icon: AlertTriangle },
  "Pending opening stock": { cls: "text-amber-700 dark:text-amber-400", Icon: Clock },
  "Pending aerosol %": { cls: "text-amber-700 dark:text-amber-400", Icon: Clock },
  "Pending cost": { cls: "text-amber-700 dark:text-amber-400", Icon: Clock },
};

/** Status = icon + label + colour (the colour never carries the meaning alone). */
export function StatusBadge({
  status,
  label,
  compact,
}: {
  status: MonthStatus;
  label: string;
  compact?: boolean;
}) {
  const { cls, Icon } = STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${cls}`} title={label}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className={compact ? "sr-only" : undefined}>{label}</span>
    </span>
  );
}

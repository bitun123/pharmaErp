import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** A centered icon, title and text for empty, error and "not found" states. */
export function StateMessage({
  icon: Icon,
  title,
  text,
  children,
  role,
  bordered = true,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: ReactNode;
  role?: "alert";
  /** A line on top, for when it sits under a card header. */
  bordered?: boolean;
}) {
  return (
    <div role={role} className={cn("flex flex-col items-center gap-3 px-6 py-14 text-center", bordered && "border-t border-border/60")}>
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-6" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      </div>
      {children}
    </div>
  );
}

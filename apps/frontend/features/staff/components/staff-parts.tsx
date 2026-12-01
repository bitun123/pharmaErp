import { initials } from "@/features/shops/components/shop-parts";
import { cn } from "@/lib/utils";

/** A round avatar with the staff member's initials. */
export function StaffAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary-container text-xs font-semibold text-secondary-container-foreground",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

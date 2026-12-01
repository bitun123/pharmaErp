import { Skeleton } from "@/components/ui/skeleton";
import { CARD_CLASS } from "./shop-parts";

/** Same layout and sizes as the loaded page, so nothing jumps when the data arrives. */
export function ShopDetailSkeleton() {
  return (
    <div role="status" aria-label="Loading shop" className="space-y-4 sm:space-y-6">
      <Skeleton className="h-5 w-40" />
      <div className="flex items-center gap-4">
        <Skeleton className="size-16 shrink-0 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-56 max-w-full" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <div className={`${CARD_CLASS} space-y-4 p-4 sm:p-6 lg:col-span-2`}>
          <Skeleton className="h-5 w-32" />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="grid gap-1.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
          ))}
        </div>
        <div className={`${CARD_CLASS} space-y-4 p-4 sm:p-6`}>
          <Skeleton className="h-5 w-32" />
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <Skeleton className="h-4 w-32" />
          </div>
          <Skeleton className="h-4 w-48 max-w-full" />
          <Skeleton className="h-4 w-36" />
        </div>
      </div>
    </div>
  );
}

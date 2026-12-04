"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";

const SAMPLE_ROWS = [0, 1, 2, 3, 4];

/** A drawn sample bill (no real data), shown while the real photo is still uploading to storage. */
function SampleBill() {
  return (
    <div aria-hidden="true" className="space-y-3 bg-background/60 p-4">
      <div className="flex justify-between gap-3">
        <div className="space-y-1.5">
          <div className="h-3 w-28 rounded bg-foreground/20" />
          <div className="h-2 w-40 rounded bg-foreground/10" />
          <div className="h-2 w-32 rounded bg-foreground/10" />
        </div>
        <div className="space-y-1.5">
          <div className="h-2 w-20 rounded bg-foreground/10" />
          <div className="h-2 w-16 rounded bg-foreground/10" />
        </div>
      </div>
      <div className="grid grid-cols-12 gap-2 border-y py-1.5">
        {[4, 2, 2, 2, 2].map((span, index) => (
          <div key={index} className="h-2 rounded bg-foreground/25" style={{ gridColumn: `span ${span}` }} />
        ))}
      </div>
      {SAMPLE_ROWS.map((row) => (
        <div key={row} className="grid grid-cols-12 gap-2">
          {[4, 2, 2, 2, 2].map((span, index) => (
            <div key={index} className="h-2 rounded bg-foreground/10" style={{ gridColumn: `span ${span}` }} />
          ))}
        </div>
      ))}
      <div className="flex justify-end pt-2">
        <div className="h-3 w-24 rounded bg-foreground/20" />
      </div>
    </div>
  );
}

/**
 * The scanned bill. The photo is stored in an outside bucket and can arrive after the draft is created, or load
 * slowly, so a sample bill is shown until the real picture is ready. A photo that fails to load keeps the sample
 * and says so. The scan beam shows only while the bill is being read.
 */
export function BillImageView({ url, isProcessing }: { url: string | null | undefined; isProcessing: boolean }) {
  // Remember which address loaded or failed, so a new address starts fresh without a reset effect.
  const [loadedUrl, setLoadedUrl] = React.useState<string | null>(null);
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);

  const loaded = Boolean(url) && loadedUrl === url;
  const failed = Boolean(url) && failedUrl === url;

  if (!url && !isProcessing) {
    return <p className="py-8 text-center text-xs text-muted-foreground">No bill image attached.</p>;
  }

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-md border bg-muted/30">
        {url && !failed && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt="Scanned bill"
            onLoad={() => setLoadedUrl(url)}
            onError={() => setFailedUrl(url)}
            className={`max-h-[420px] w-full object-contain transition duration-500 ${loaded ? "" : "absolute inset-0 opacity-0"} ${loaded && isProcessing ? "brightness-75" : ""}`}
          />
        )}
        {!loaded && <SampleBill />}
        {isProcessing && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 h-16 animate-bill-scan border-b-2 border-primary bg-linear-to-b from-transparent to-primary/30 motion-reduce:hidden"
            />
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-background/90 px-2.5 py-1 text-[11px] font-medium shadow">
              <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Reading the bill…
            </span>
          </>
        )}
      </div>
      {!loaded && (
        <p role="status" className="text-[11px] text-muted-foreground">
          {failed ? "The bill photo could not be loaded. The sample above is not your bill." : url ? "Loading your bill photo…" : "Your bill photo is still uploading. The sample above is not your bill."}
        </p>
      )}
    </div>
  );
}

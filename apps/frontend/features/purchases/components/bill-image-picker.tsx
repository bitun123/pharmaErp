"use client";

import * as React from "react";
import { ExternalLink, ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { IMAGE_ACCEPT, IMAGE_MAX_BYTES, formatBytes, validateImageFile } from "@/lib/image-file";

type Props = {
  id: string;
  file: File | null;
  /** Message for a wrong or missing file. */
  error?: string;
  disabled?: boolean;
  /** A new file was chosen or dropped, or the current one was removed (null). */
  onChange: (file: File | null) => void;
};

/**
 * Choose a bill photo by clicking or dragging it in, and see it before uploading so a wrong or sideways photo is
 * caught early. A file that fails the upload rules (type, size) gets no preview and shows the error instead.
 */
export function BillImagePicker({ id, file, error, disabled = false, onChange }: Props) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  // Each preview remembers which file it belongs to, so a new file never shows the previous file's picture.
  const [preview, setPreview] = React.useState<{ file: File; url: string } | null>(null);
  const [failedFile, setFailedFile] = React.useState<File | null>(null);

  // Read the chosen image for the preview. A file that fails the upload rules gets none. Nothing is left in browser
  // memory afterwards, and a read still running when the file changes is cancelled.
  React.useEffect(() => {
    if (!file || validateImageFile(file)) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setPreview({ file, url: reader.result });
    };
    reader.onerror = () => setFailedFile(file);
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);

  const previewUrl = file && preview?.file === file ? preview.url : null;
  const previewFailed = file !== null && failedFile === file;

  // The full-size view needs its own address, made only when asked for and released again after a minute.
  const openFullSize = () => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    window.open(url, "_blank", "noopener");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const pick = (files: FileList | null | undefined) => {
    const next = files?.[0];
    if (next) onChange(next); // closing the picker without a choice keeps the file already chosen
    if (inputRef.current) inputRef.current.value = ""; // so choosing the same file again still counts as a change
  };

  const dropHandlers = disabled
    ? {}
    : {
        onDragOver: (event: React.DragEvent) => {
          event.preventDefault();
          setDragging(true);
        },
        onDragLeave: (event: React.DragEvent) => {
          // Moving over a child element also fires "leave": only clear the highlight when really leaving the box.
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        },
        onDrop: (event: React.DragEvent) => {
          event.preventDefault();
          setDragging(false);
          pick(event.dataTransfer.files);
        },
      };

  return (
    <div className="grid gap-1.5" {...dropHandlers}>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={IMAGE_ACCEPT}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className="peer sr-only"
        onChange={(event) => pick(event.target.files)}
      />

      {file ? (
        <div className={cn("overflow-hidden rounded-lg border", dragging && "border-primary", error && "border-destructive")}>
          <div className="flex min-h-24 items-center justify-center bg-muted/30">
            {previewUrl && !previewFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Preview of the selected bill"
                className="max-h-72 w-full object-contain"
                onError={() => setFailedFile(file)}
              />
            ) : (
              <p className="px-4 py-6 text-center text-xs text-muted-foreground">No preview for this file.</p>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 border-t px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium">{file.name}</p>
              <p className="text-[11px] text-muted-foreground">{formatBytes(file.size)}</p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              {previewUrl && !previewFailed && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={openFullSize}
                >
                  <ExternalLink className="mr-1 size-3" /> Full size
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={disabled} onClick={() => inputRef.current?.click()}>
                <RefreshCw className="mr-1 size-3" /> Change
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs text-destructive hover:text-destructive"
                disabled={disabled}
                onClick={() => onChange(null)}
              >
                <Trash2 className="mr-1 size-3" /> Remove
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <label
          htmlFor={id}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors hover:border-primary/60 hover:bg-muted/30 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
            dragging && "border-primary bg-primary/5",
            error && "border-destructive",
            disabled && "pointer-events-none opacity-50",
          )}
        >
          <ImagePlus className="size-7 text-muted-foreground" aria-hidden="true" />
          <span className="text-sm font-medium">Click to choose a bill photo</span>
          <span className="text-[11px] text-muted-foreground">
            or drag it here. JPEG, PNG, WEBP or GIF, up to {formatBytes(IMAGE_MAX_BYTES)}.
          </span>
        </label>
      )}

      {error && (
        <p role="alert" className="text-[11px] font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

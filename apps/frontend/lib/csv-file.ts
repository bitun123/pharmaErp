import { formatBytes } from "@/lib/image-file";

/** Same limit as the backend CSV upload (5 MB). The server checks again. */
export const CSV_MAX_BYTES = 5 * 1024 * 1024;

/** An error message for a file that cannot be uploaded as a CSV, or null when it is fine. */
export function validateCsvFile(file: File, maxBytes = CSV_MAX_BYTES): string | null {
  if (file.size === 0) return "This file is empty.";
  if (file.size > maxBytes) return `This file is too large (${formatBytes(file.size)}). The maximum is ${formatBytes(maxBytes)}.`;
  if (!file.name.toLowerCase().endsWith(".csv")) return "Only .csv files are allowed.";
  return null;
}

/** True when pasted CSV text has a header line and at least one data line. */
export function hasCsvDataRows(text: string): boolean {
  return text.split(/\r?\n/).filter((line) => line.trim() !== "").length >= 2;
}

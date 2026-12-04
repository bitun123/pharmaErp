import type { VendorFormValues } from "@/features/vendors/lib/vendor-form";
import { VENDOR_LIMITS } from "@/features/vendors/lib/vendor-form";

// The scan job writes this sentence into the invoice note when it cannot match a saved vendor.
const NOT_FOUND_NOTE = /Vendor "(.+?)" not found/;

/**
 * What can be prefilled for a new vendor from the scan. The backend keeps only the vendor name (inside the note),
 * so GSTIN, phone and address stay blank for the reviewer to copy from the bill image. The name may be misread.
 */
export function vendorPrefillFromNote(note: string | null | undefined): Partial<VendorFormValues> {
  const name = note?.match(NOT_FOUND_NOTE)?.[1]
    ?.replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, VENDOR_LIMITS.name);
  return name && name.length >= 2 ? { name } : {};
}

// The two sentences the scan job writes when no vendor matched. Once a vendor is chosen they are no longer true.
const VENDOR_NOT_MATCHED_SENTENCES = [
  /Vendor ".+?" not found in shop\. Please create or select the vendor before approving\.\s*/,
  /Vendor could not be matched automatically\. Please create or select a vendor before approving\.\s*/,
];

export function withoutVendorNotFoundNote(note: string): string {
  return VENDOR_NOT_MATCHED_SENTENCES.reduce((text, sentence) => text.replace(sentence, ""), note).trim();
}

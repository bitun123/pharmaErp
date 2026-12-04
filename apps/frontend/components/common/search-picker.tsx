"use client";

import * as React from "react";
import { cn } from "cn";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

/** How many matches a picker asks the server for. More than this and the user is asked to type more. */
export const PICKER_RESULT_LIMIT = 20;

/** `meta` carries one extra value of the item to the caller (for example a medicine's category). */
export type PickerOption<Meta = undefined> = { value: string; label: string; description?: string; meta?: Meta };

/** What a picker needs from a server search. */
export type PickerQuery<Meta = undefined> = {
  options: PickerOption<Meta>[];
  /** More matches exist than were returned. */
  hasMore: boolean;
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
};

export type SearchPickerProps<Meta = undefined> = {
  /** The selected id, or "" for none. */
  value: string;
  /** Called with the chosen id ("" for the "none" row) and the chosen option. */
  onValueChange: (id: string, option: PickerOption<Meta>) => void;
  /** Shown while `value` is not among the current search results (for example an item linked before the user searched). */
  selectedLabel?: string;
  /** When set, the list starts with a "none" row that selects "" (for example "Auto-create new"). */
  noneLabel?: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  /**
   * The server search. It is called on every render, so it must be a hook (a stable function).
   * `enabled` is false while the popup is closed, so a closed picker sends no request.
   */
  useOptions: (search: string, enabled: boolean) => PickerQuery<Meta>;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
};

/**
 * A dropdown that searches on the server (debounced) instead of loading the whole list up front, so it works
 * for shops with any number of medicines or vendors. The form keeps holding just the selected id.
 */
export function SearchPicker<Meta = undefined>({
  value,
  onValueChange,
  selectedLabel,
  noneLabel,
  placeholder,
  searchPlaceholder,
  emptyText,
  useOptions,
  disabled,
  invalid,
  className,
}: SearchPickerProps<Meta>) {
  const [open, setOpen] = React.useState(false);
  const [inputValue, setInputValue] = React.useState("");
  // The last option the user picked, so its name stays visible even when a later search no longer contains it.
  const [picked, setPicked] = React.useState<PickerOption<Meta> | null>(null);

  const search = useDebouncedValue(inputValue.trim(), 300);
  const { options, hasMore, isLoading, isError, retry } = useOptions(search, open);

  const noneOption: PickerOption<Meta> | null = noneLabel ? { value: "", label: noneLabel } : null;
  // Typing means the user is looking for a real item, so the "none" row is only offered for an empty search.
  const items = noneOption && search === "" ? [noneOption, ...options] : options;

  const selected: PickerOption<Meta> | null =
    value === ""
      ? noneOption
      : (options.find((option) => option.value === value) ??
        (picked?.value === value ? picked : { value, label: selectedLabel ?? "Selected item" }));

  return (
    <Combobox
      items={items}
      filter={null}
      value={selected}
      inputValue={inputValue}
      open={open}
      disabled={disabled}
      isItemEqualToValue={(a, b) => a.value === b.value}
      itemToStringLabel={(option) => option.label}
      onInputValueChange={(next) => setInputValue(next)}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setInputValue("");
      }}
      onValueChange={(option) => {
        if (!option) return;
        setPicked(option);
        onValueChange(option.value, option);
      }}
    >
      <ComboboxTrigger className={cn("w-full", className)} aria-invalid={invalid}>
        <span className={cn("line-clamp-1 flex-1 text-left", !selected && "text-muted-foreground")}>
          {selected?.label ?? placeholder}
        </span>
      </ComboboxTrigger>

      <ComboboxContent>
        <ComboboxSearchInput placeholder={searchPlaceholder} />
        <ComboboxEmpty>
          {isLoading ? (
            "Searching..."
          ) : isError ? (
            <span>
              Could not load the list.{" "}
              <button type="button" className="font-medium text-primary underline" onClick={retry}>
                Try again
              </button>
            </span>
          ) : (
            emptyText
          )}
        </ComboboxEmpty>
        <ComboboxList>
          {(option: PickerOption<Meta>) => (
            <ComboboxItem key={option.value || "none"} value={option}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{option.label}</span>
                {option.description && <span className="truncate text-xs text-muted-foreground">{option.description}</span>}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
        {hasMore && (
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            Showing the first {PICKER_RESULT_LIMIT}. Keep typing to narrow.
          </p>
        )}
      </ComboboxContent>
    </Combobox>
  );
}

"use client";

import type { MedicineCategory } from "@repo/contracts";
import { PICKER_RESULT_LIMIT, SearchPicker, type PickerQuery, type SearchPickerProps } from "@/components/common/search-picker";
import { useMedicines } from "../hooks/useInventory";

/** Searches the shop's medicines on the server (name, brand, generic, manufacturer or barcode). */
function useMedicineOptions(search: string, enabled: boolean): PickerQuery<MedicineCategory> {
  const { data, isLoading, isError, refetch } = useMedicines({ page: 1, limit: PICKER_RESULT_LIMIT, search }, { enabled });
  return {
    options: (data?.data ?? []).map((medicine) => ({
      value: medicine.id,
      label: medicine.name,
      description: [medicine.strength, medicine.manufacturer].filter(Boolean).join(" • ") || undefined,
      meta: medicine.category,
    })),
    hasMore: Boolean(data?.pagination.hasNextPage),
    isLoading,
    isError,
    retry: () => void refetch(),
  };
}

type Props = Omit<SearchPickerProps<MedicineCategory>, "useOptions" | "onValueChange" | "placeholder" | "searchPlaceholder" | "emptyText"> & {
  /** Called with the chosen medicine's id ("" for the "none" row) and its category. */
  onValueChange: (id: string, category: MedicineCategory | undefined) => void;
  placeholder?: string;
};

export function MedicinePicker({ onValueChange, placeholder = "Select medicine...", ...props }: Props) {
  return (
    <SearchPicker<MedicineCategory>
      placeholder={placeholder}
      searchPlaceholder="Search name, brand or barcode..."
      emptyText="No medicines found."
      useOptions={useMedicineOptions}
      onValueChange={(id, option) => onValueChange(id, option.meta)}
      {...props}
    />
  );
}

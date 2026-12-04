"use client";

import * as React from "react";
import { Switch } from "@/components/ui/switch";
import { FormSectionTitle } from "@/features/shops/components/shop-form-parts";
import { PERMISSION_GROUPS, permissionLabel, turnOff, turnOn } from "../lib/staff-permissions";

type Props = {
  value: readonly string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  error?: string;
};

/**
 * "What can they do?" switches for the add and edit staff panels. Turning something on also turns on what it needs,
 * and turning something off also turns off what depends on it. A line under the list says what moved.
 */
export function StaffPermissionsField({ value, onChange, disabled = false, error }: Props) {
  const [notice, setNotice] = React.useState("");
  const selected = new Set(value);

  const toggle = (key: string, checked: boolean) => {
    if (checked) {
      const { next, added } = turnOn(value, key);
      setNotice(added.length > 0 ? `Also turned on: ${added.map(permissionLabel).join(", ")}.` : "");
      onChange(next);
    } else {
      const { next, removed } = turnOff(value, key);
      setNotice(removed.length > 0 ? `Also turned off: ${removed.map(permissionLabel).join(", ")}.` : "");
      onChange(next);
    }
  };

  return (
    <section className="space-y-4" aria-label="Permissions">
      <FormSectionTitle
        title="What can they do?"
        text="Staff only see and use what you turn on here. Approving bills and managing vendors stay with the admin."
      />

      {PERMISSION_GROUPS.map((group) => (
        <fieldset key={group.title} className="space-y-2.5" disabled={disabled}>
          <legend className="mb-1 text-xs font-semibold text-muted-foreground">{group.title}</legend>
          {group.options.map((option) => {
            const id = `permission-${option.key.replace(":", "-")}`;
            return (
              <div key={option.key} className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2.5">
                <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer space-y-0.5">
                  <span className="block text-[13px] font-medium">{option.label}</span>
                  <span className="block text-[11px] text-muted-foreground">{option.hint}</span>
                </label>
                <Switch
                  id={id}
                  checked={selected.has(option.key)}
                  disabled={disabled}
                  onCheckedChange={(checked) => toggle(option.key, checked)}
                />
              </div>
            );
          })}
        </fieldset>
      ))}

      <p role="status" aria-live="polite" className="min-h-4 text-xs font-medium text-primary">
        {notice}
      </p>
      {error && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

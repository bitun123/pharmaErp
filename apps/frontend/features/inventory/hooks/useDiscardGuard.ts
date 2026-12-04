"use client";

import * as React from "react";

/**
 * Typed data is never thrown away silently: closing a form that has changes first asks "Discard?".
 * The X button, Esc and a click outside all go through `requestClose`. While saving, closing is blocked.
 */
export function useDiscardGuard({ hasChanges, isBusy, onClose }: { hasChanges: boolean; isBusy: boolean; onClose: () => void }) {
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);

  const closeNow = () => {
    setConfirmingDiscard(false);
    onClose();
  };

  const requestClose = () => {
    if (isBusy) return;
    if (hasChanges) setConfirmingDiscard(true);
    else closeNow();
  };

  return { confirmingDiscard, keepEditing: () => setConfirmingDiscard(false), closeNow, requestClose };
}

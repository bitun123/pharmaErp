"use client";

import { Ban, CheckCircle2, MoreVertical, Pencil, Trash2 } from "lucide-react";
import type { Shop } from "@repo/contracts";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Props = {
  shop: Shop;
  onEdit: (shop: Shop) => void;
  /** Opens the Block / Unblock dialog. Leave out to hide the item. */
  onChangeStatus?: (shop: Shop) => void;
  /** Opens the Delete dialog. Leave out to hide the item. */
  onDelete?: (shop: Shop) => void;
};

/** The three-dot button of a shop row. Add more items here as more actions arrive. */
export function ShopActionsMenu({ shop, onEdit, onChangeStatus, onDelete }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Actions for ${shop.name}`}
        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-popup-open:bg-accent data-popup-open:text-foreground"
      >
        <MoreVertical className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {/* A blocked shop is read-only on the server, so editing waits until it is unblocked. */}
        <DropdownMenuItem disabled={!shop.isActive} onClick={() => onEdit(shop)}>
          <Pencil className="size-4" />
          {shop.isActive ? "Edit" : "Edit (unblock first)"}
        </DropdownMenuItem>
        {onChangeStatus && (
          <DropdownMenuItem onClick={() => onChangeStatus(shop)} className={shop.isActive ? "text-destructive focus:text-destructive" : undefined}>
            {shop.isActive ? <Ban className="size-4" /> : <CheckCircle2 className="size-4" />}
            {shop.isActive ? "Block" : "Unblock"}
          </DropdownMenuItem>
        )}
        {onDelete && (
          <DropdownMenuItem onClick={() => onDelete(shop)} className="text-destructive focus:text-destructive">
            <Trash2 className="size-4" />
            Delete
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

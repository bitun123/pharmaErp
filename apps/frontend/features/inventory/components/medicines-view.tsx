"use client";

import * as React from "react";
import { Edit2, Loader2, MapPin, Pill, Plus, Search, Trash2 } from "lucide-react";
import { MEDICINE_CATEGORIES, type Medicine, type MedicineCategory } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  useCreateMedicine,
  useDeleteMedicine,
  useMedicines,
  useUpdateMedicine,
  useUpsertMedicineLocation,
} from "../hooks/useInventory";

function formatStockBreakdown(total: number, perPack: number, baseUnit: string) {
  const unit = baseUnit.toLowerCase();
  if (total <= 0) return { primary: `0 ${unit}`, detail: "Out of stock" };
  if (perPack <= 1) return { primary: `${total} ${unit}`, detail: `${total} × 1 ${unit}` };
  const boxes = Math.floor(total / perPack);
  const loose = total % perPack;
  const parts: string[] = [];
  if (boxes > 0) parts.push(`${boxes} ${boxes === 1 ? "box" : "boxes"}`);
  if (loose > 0) parts.push(`${loose} loose`);
  return {
    primary: parts.join(" + "),
    detail: `${total} ${unit} (${perPack}/box)`,
  };
}

export function MedicinesView({
  canCreate,
  canUpdate,
  canDelete,
}: {
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}) {
  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<"all" | MedicineCategory>("all");

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Medicine | null>(null);
  const [name, setName] = React.useState("");
  const [strength, setStrength] = React.useState("");
  const [manufacturer, setManufacturer] = React.useState("");
  const [category, setCategory] = React.useState<MedicineCategory>("TABLET");
  const [packSize, setPackSize] = React.useState("10");
  const [mrp, setMrp] = React.useState("");
  const [barcode, setBarcode] = React.useState("");
  const [allowLoose, setAllowLoose] = React.useState(false);

  const [locTarget, setLocTarget] = React.useState<Medicine | null>(null);
  const [rack, setRack] = React.useState("");
  const [shelf, setShelf] = React.useState("");
  const [binOrBox, setBinOrBox] = React.useState("");

  const [delTarget, setDelTarget] = React.useState<Medicine | null>(null);
  const [delReason, setDelReason] = React.useState("");

  React.useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isError, error } = useMedicines({ page, limit: 20, search, category: categoryFilter });
  const createMut = useCreateMedicine();
  const updateMut = useUpdateMedicine();
  const locMut = useUpsertMedicineLocation();
  const delMut = useDeleteMedicine();

  const openCreate = () => {
    setEditing(null);
    setName("");
    setStrength("");
    setManufacturer("");
    setCategory("TABLET");
    setPackSize("10");
    setMrp("");
    setBarcode("");
    setAllowLoose(false);
    setFormOpen(true);
  };

  const openEdit = (med: Medicine) => {
    setEditing(med);
    setName(med.name);
    setStrength(med.strength ?? "");
    setManufacturer(med.manufacturer ?? "");
    setCategory(med.category);
    setPackSize(String(med.packSize));
    setMrp(med.mrp !== null && med.mrp !== undefined ? String(med.mrp) : "");
    setBarcode(med.barcode ?? "");
    setAllowLoose(med.allowLoose);
    setFormOpen(true);
  };

  const openLocation = (med: Medicine) => {
    setLocTarget(med);
    setRack(med.location?.rack ?? "");
    setShelf(med.location?.shelf ?? "");
    setBinOrBox(med.location?.binOrBox ?? "");
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    const canLoose = category === "TABLET" || category === "CAPSULE";
    if (editing) {
      await updateMut.mutateAsync({
        id: editing.id,
        input: {
          name: name.trim(),
          strength: strength.trim() || null,
          manufacturer: manufacturer.trim() || null,
          category,
          packSize: Number(packSize) || 10,
          mrp: mrp.trim() ? Number(mrp) : null,
          barcode: barcode.trim() || null,
          allowLoose: canLoose ? allowLoose : false,
        },
      });
    } else {
      await createMut.mutateAsync({
        name: name.trim(),
        strength: strength.trim() || undefined,
        manufacturer: manufacturer.trim() || undefined,
        category,
        packSize: Number(packSize) || 10,
        mrp: mrp.trim() ? Number(mrp) : undefined,
        barcode: barcode.trim() || undefined,
        allowLoose: canLoose ? allowLoose : false,
      });
    }
    setFormOpen(false);
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locTarget) return;
    await locMut.mutateAsync({
      id: locTarget.id,
      input: {
        rack: rack.trim() || null,
        shelf: shelf.trim() || null,
        binOrBox: binOrBox.trim() || null,
      },
    });
    setLocTarget(null);
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!delTarget) return;
    await delMut.mutateAsync({ id: delTarget.id, input: { reason: delReason.trim() } });
    setDelTarget(null);
    setDelReason("");
  };

  const medicines = data?.data ?? [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Pill className="size-5 text-primary" /> Medicines
          </h1>
          <p className="text-sm text-muted-foreground">Shop medicine catalog, rack/shelf locations, and total stock.</p>
        </div>
        {canCreate && (
          <Button onClick={openCreate}>
            <Plus className="mr-1.5 size-4" /> Add Medicine
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by medicine name, brand, generic, or barcode..."
                className="pl-8"
              />
            </div>
            <Select
              value={categoryFilter}
              onValueChange={(val) => {
                setCategoryFilter((val as "all" | MedicineCategory) ?? "all");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[170px]">
                <SelectValue>{categoryFilter === "all" ? "All Categories" : categoryFilter}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {MEDICINE_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : isError ? (
            <div className="py-12 text-center text-sm text-destructive">
              {error instanceof Error ? error.message : "Failed to load medicines."}
            </div>
          ) : medicines.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No medicines found. Add medicines manually or approve a scanned purchase bill.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2.5 pr-4 font-medium">Medicine</th>
                    <th className="py-2.5 pr-4 font-medium">Category</th>
                    <th className="py-2.5 pr-4 font-medium">Items / Box</th>
                    <th className="py-2.5 pr-4 font-medium">MRP</th>
                    <th className="py-2.5 pr-4 font-medium">Stock (Boxes + Units)</th>
                    <th className="py-2.5 pr-4 font-medium">Location</th>
                    {(canUpdate || canDelete) && <th className="py-2.5 text-right font-medium">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {medicines.map((m) => {
                    const stockInfo = formatStockBreakdown(m.totalStock ?? 0, m.packSize || 1, m.baseUnit);
                    return (
                    <tr key={m.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-4">
                        <div className="font-medium">{m.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {[m.strength, m.manufacturer].filter(Boolean).join(" • ") || "—"}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs">{m.category}</td>
                      <td className="py-3 pr-4 text-xs">
                        <span className="font-medium">{m.packSize}</span>{" "}
                        <span className="text-muted-foreground">{m.baseUnit.toLowerCase()} / box</span>
                      </td>
                      <td className="py-3 pr-4">{m.mrp ? `₹${Number(m.mrp).toFixed(2)}` : "—"}</td>
                      <td className="py-3 pr-4">
                        <div className="font-medium">{stockInfo.primary}</div>
                        <div className="text-xs text-muted-foreground">
                          {stockInfo.detail} • {m.batchCount ?? 0} {(m.batchCount ?? 0) === 1 ? "batch" : "batches"}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {m.location
                          ? [m.location.rack && `R:${m.location.rack}`, m.location.shelf && `S:${m.location.shelf}`, m.location.binOrBox && `B:${m.location.binOrBox}`]
                              .filter(Boolean)
                              .join(" / ") || "—"
                          : "Unassigned"}
                      </td>
                      {(canUpdate || canDelete) && (
                        <td className="py-3 text-right space-x-1 whitespace-nowrap">
                          {canUpdate && (
                            <>
                              <Button variant="ghost" size="sm" onClick={() => openLocation(m)}>
                                <MapPin className="mr-1 size-3.5" /> Loc
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => openEdit(m)}>
                                <Edit2 className="mr-1 size-3.5" /> Edit
                              </Button>
                            </>
                          )}
                          {canDelete && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setDelTarget(m)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {pagination && pagination.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm">
              <span className="text-muted-foreground">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={!pagination.hasPrevPage} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button variant="outline" size="sm" disabled={!pagination.hasNextPage} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <form onSubmit={handleSaveMedicine}>
            <DialogHeader>
              <DialogTitle>{editing ? "Edit Medicine" : "Add Medicine"}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 py-4">
              <div className="grid gap-1.5">
                <Label>Name *</Label>
                <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Paracetamol" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Strength</Label>
                  <Input value={strength} onChange={(e) => setStrength(e.target.value)} placeholder="650 mg" />
                </div>
                <div className="grid gap-1.5">
                  <Label>Manufacturer</Label>
                  <Input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Cipla" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="grid gap-1.5">
                  <Label>Category</Label>
                  <Select value={category} onValueChange={(v) => setCategory((v as MedicineCategory) ?? "TABLET")}>
                    <SelectTrigger><SelectValue>{category}</SelectValue></SelectTrigger>
                    <SelectContent>
                      {MEDICINE_CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>Pack Size</Label>
                  <Input type="number" min={1} value={packSize} onChange={(e) => setPackSize(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>MRP (₹)</Label>
                  <Input type="number" step="0.01" min={0} value={mrp} onChange={(e) => setMrp(e.target.value)} />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label>Barcode</Label>
                <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="8901234567890" />
              </div>
              {(category === "TABLET" || category === "CAPSULE") && (
                <div className="flex items-center justify-between rounded-md border p-2.5">
                  <div>
                    <p className="text-sm font-medium">Allow Loose Selling</p>
                    <p className="text-xs text-muted-foreground">Permitted only for TABLET and CAPSULE.</p>
                  </div>
                  <Switch checked={allowLoose} onCheckedChange={setAllowLoose} />
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending || updateMut.isPending || !name.trim()}>
                {(createMut.isPending || updateMut.isPending) && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(locTarget)} onOpenChange={(o) => !o && setLocTarget(null)}>
        <DialogContent>
          <form onSubmit={handleSaveLocation}>
            <DialogHeader>
              <DialogTitle>Rack / Shelf Location</DialogTitle>
              <DialogDescription>{locTarget?.name}</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-3 gap-3 py-4">
              <div className="grid gap-1.5">
                <Label>Rack</Label>
                <Input value={rack} onChange={(e) => setRack(e.target.value)} placeholder="A1" />
              </div>
              <div className="grid gap-1.5">
                <Label>Shelf</Label>
                <Input value={shelf} onChange={(e) => setShelf(e.target.value)} placeholder="S2" />
              </div>
              <div className="grid gap-1.5">
                <Label>Bin / Box</Label>
                <Input value={binOrBox} onChange={(e) => setBinOrBox(e.target.value)} placeholder="B4" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLocTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={locMut.isPending}>
                {locMut.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Save Location
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(delTarget)} onOpenChange={(o) => !o && setDelTarget(null)}>
        <DialogContent>
          <form onSubmit={handleDelete}>
            <DialogHeader>
              <DialogTitle>Remove Medicine</DialogTitle>
              <DialogDescription>
                Soft-delete <strong>{delTarget?.name}</strong> from active catalog (min 5 characters reason).
              </DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Textarea
                required
                minLength={5}
                value={delReason}
                onChange={(e) => setDelReason(e.target.value)}
                placeholder="Reason for removing (e.g. Discontinued by manufacturer)..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDelTarget(null)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={delMut.isPending || delReason.trim().length < 5}>
                {delMut.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Confirm Remove
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

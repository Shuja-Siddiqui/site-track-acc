import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiUrl } from "@/lib/queryClient";

export interface SelectablePurchaser {
  id: string;
  name: string;
  number?: string | null;
  city?: string | null;
  status?: "active" | "inactive";
  company_id?: string | null;
  company_name?: string | null;
  company_ids?: string[];
}

interface PurchaserSelectionProps {
  /** Kept as array for API sync; UI enforces at most one. */
  selectedPurchasers: SelectablePurchaser[];
  onPurchasersChange: (purchasers: SelectablePurchaser[]) => void;
  /** Only show purchasers linked to this company (companies.purchaser_id). */
  companyId?: string | null;
  disabled?: boolean;
  required?: boolean;
}

export function PurchaserSelection({
  selectedPurchasers,
  onPurchasersChange,
  companyId,
  disabled = false,
  required = false,
}: PurchaserSelectionProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const companyReady = !!companyId;

  const { data: purchasersData, isLoading } = useQuery<{
    success: boolean;
    data: SelectablePurchaser[];
  }>({
    queryKey: ["/api/purchasers"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/purchasers"), { credentials: "include" });
      if (!response.ok) {
        throw new Error("Failed to fetch purchasers");
      }
      return await response.json();
    },
  });

  const companyPurchasers = (purchasersData?.data || []).filter((p) => {
    if (p.status && p.status !== "active") return false;
    if (!companyId) return false;
    if (Array.isArray(p.company_ids) && p.company_ids.length > 0) {
      return p.company_ids.includes(companyId);
    }
    return p.company_id === companyId;
  });

  // Keep selection in company + enforce UI 1:1 (at most one purchaser)
  useEffect(() => {
    if (!companyId) {
      if (selectedPurchasers.length > 0) onPurchasersChange([]);
      return;
    }
    if (isLoading || !purchasersData) return;
    const allowed = new Set(companyPurchasers.map((p) => p.id));
    const inCompany = selectedPurchasers.filter((p) => allowed.has(p.id));
    const next = inCompany.slice(0, 1);
    const same =
      next.length === selectedPurchasers.length &&
      next.every((p, i) => p.id === selectedPurchasers[i]?.id);
    if (!same) {
      onPurchasersChange(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, purchasersData, isLoading]);

  const selected = selectedPurchasers[0] ?? null;

  const filtered = companyPurchasers.filter(
    (p) =>
      p.name.toLowerCase().includes(searchValue.toLowerCase()) ||
      p.number?.toLowerCase().includes(searchValue.toLowerCase()) ||
      p.city?.toLowerCase().includes(searchValue.toLowerCase())
  );

  const handleSelect = (purchaser: SelectablePurchaser) => {
    if (selected?.id === purchaser.id) {
      onPurchasersChange([]);
    } else {
      onPurchasersChange([purchaser]);
    }
    setOpen(false);
    setSearchValue("");
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onPurchasersChange([]);
  };

  if (isLoading) {
    return (
      <div className="space-y-1">
        <label className="text-sm font-medium leading-none">
          Purchaser{required ? <span className="text-destructive"> *</span> : null}
        </label>
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium leading-none">
        Purchaser{required ? <span className="text-destructive"> *</span> : null}
      </label>
      <Popover
        open={open && companyReady && !disabled}
        onOpenChange={(next) => companyReady && !disabled && setOpen(next)}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between h-9"
            disabled={disabled || !companyReady}
            data-testid="select-product-purchaser"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Search className="h-4 w-4 shrink-0" />
              <span
                className={cn(
                  "truncate text-sm text-left",
                  !selected && "text-muted-foreground"
                )}
              >
                {!companyReady
                  ? "Select company first…"
                  : selected
                    ? selected.name
                    : companyPurchasers.length === 0
                      ? "No purchaser linked to this company"
                      : "Select purchaser…"}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {selected && !disabled && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={handleClear}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleClear(e as unknown as React.MouseEvent);
                    }
                  }}
                  className="rounded-sm p-0.5 hover:bg-muted"
                  aria-label="Clear purchaser"
                >
                  <X className="h-3.5 w-3.5 opacity-60" />
                </span>
              )}
              <ChevronsUpDown className="h-4 w-4 opacity-50" />
            </div>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
          <Command>
            <CommandInput
              placeholder="Search purchaser…"
              value={searchValue}
              onValueChange={setSearchValue}
            />
            <CommandList>
              <CommandEmpty>No purchasers for this company.</CommandEmpty>
              <CommandGroup>
                {filtered.map((purchaser) => (
                  <CommandItem
                    key={purchaser.id}
                    value={`${purchaser.name} ${purchaser.number || ""} ${purchaser.city || ""}`}
                    onSelect={() => handleSelect(purchaser)}
                    className="flex items-center gap-2"
                  >
                    <Check
                      className={cn(
                        "h-4 w-4",
                        selected?.id === purchaser.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="font-medium truncate">{purchaser.name}</span>
                      <span className="text-xs text-muted-foreground truncate">
                        {[purchaser.number, purchaser.city].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

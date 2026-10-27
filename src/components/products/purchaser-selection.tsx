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
import { Badge } from "@/components/ui/badge";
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

  // Drop selections that don't belong to the current company
  useEffect(() => {
    if (!companyId) {
      if (selectedPurchasers.length > 0) onPurchasersChange([]);
      return;
    }
    const allowed = new Set(companyPurchasers.map((p) => p.id));
    // While loading, don't wipe — wait for data
    if (isLoading || !purchasersData) return;
    const next = selectedPurchasers.filter((p) => allowed.has(p.id));
    if (next.length !== selectedPurchasers.length) {
      onPurchasersChange(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, purchasersData, isLoading]);

  const filtered = companyPurchasers.filter(
    (p) =>
      p.name.toLowerCase().includes(searchValue.toLowerCase()) ||
      p.number?.toLowerCase().includes(searchValue.toLowerCase()) ||
      p.city?.toLowerCase().includes(searchValue.toLowerCase())
  );

  const isSelected = (purchaser: SelectablePurchaser) =>
    selectedPurchasers.some((p) => p.id === purchaser.id);

  const handleSelect = (purchaser: SelectablePurchaser) => {
    if (isSelected(purchaser)) {
      onPurchasersChange(selectedPurchasers.filter((p) => p.id !== purchaser.id));
    } else {
      onPurchasersChange([...selectedPurchasers, purchaser]);
    }
  };

  const handleRemove = (purchaserId: string) => {
    onPurchasersChange(selectedPurchasers.filter((p) => p.id !== purchaserId));
  };

  if (isLoading) {
    return (
      <div className="space-y-1">
        <label className="text-sm font-medium leading-none">
          Purchasers{required ? <span className="text-destructive"> *</span> : null}
        </label>
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium leading-none">
        Purchasers{required ? <span className="text-destructive"> *</span> : null}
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
            data-testid="select-product-purchasers"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate text-sm">
                {!companyReady
                  ? "Select company first…"
                  : selectedPurchasers.length > 0
                    ? `${selectedPurchasers.length} selected`
                    : companyPurchasers.length === 0
                      ? "No purchaser linked to this company"
                      : "Select purchasers…"}
              </span>
            </div>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
          <Command>
            <CommandInput
              placeholder="Search purchasers…"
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
                        isSelected(purchaser) ? "opacity-100" : "opacity-0"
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

      {selectedPurchasers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedPurchasers.map((purchaser) => (
            <Badge
              key={purchaser.id}
              variant="secondary"
              className="gap-1 pr-1 font-normal"
            >
              <span className="truncate max-w-[140px]">{purchaser.name}</span>
              <button
                type="button"
                onClick={() => handleRemove(purchaser.id)}
                disabled={disabled}
                className="rounded-sm p-0.5 hover:bg-muted"
                aria-label={`Remove ${purchaser.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

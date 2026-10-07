import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiUrl } from "@/lib/queryClient";

interface Purchaser {
  id: string;
  name: string;
  number?: string;
  cnic?: string;
  city?: string;
  status: "active" | "inactive";
  company_name?: string | null;
}

interface Product {
  id: string;
  name: string;
}

interface PurchaserSelectionProps {
  selectedPurchasers: Purchaser[];
  onPurchasersChange: (purchasers: Purchaser[]) => void;
  /** Only purchasers linked to these products are selectable */
  selectedProducts: Product[];
  disabled?: boolean;
}

export function PurchaserSelection({
  selectedPurchasers,
  onPurchasersChange,
  selectedProducts,
  disabled = false,
}: PurchaserSelectionProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");

  const productIdsKey = selectedProducts
    .map((p) => p.id)
    .sort()
    .join(",");
  const productIds = productIdsKey ? productIdsKey.split(",") : [];

  const { data: purchasersData, isLoading: purchasersLoading } = useQuery<{
    success: boolean;
    data: Purchaser[];
  }>({
    queryKey: ["/api/purchaser-products/purchasers-by-products", productIdsKey],
    queryFn: async () => {
      if (productIds.length === 0) {
        return { success: true, data: [] };
      }

      const response = await fetch(getApiUrl("/api/purchaser-products/purchasers-by-products"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds }),
      });

      if (!response.ok) {
        console.warn("Failed to fetch purchasers for products");
        return { success: true, data: [] };
      }

      const data = await response.json();
      return { success: true, data: data.data || [] };
    },
    enabled: productIds.length > 0,
  });

  const purchasers = purchasersData?.data || [];

  // Drop selected purchasers that are no longer valid for the current products
  useEffect(() => {
    if (productIds.length === 0) {
      if (selectedPurchasers.length > 0) {
        onPurchasersChange([]);
      }
      return;
    }

    if (purchasersLoading) return;

    const availableIds = new Set(purchasers.map((p) => p.id));
    const valid = selectedPurchasers.filter((p) => availableIds.has(p.id));
    if (valid.length !== selectedPurchasers.length) {
      onPurchasersChange(valid);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-check when product/available set changes
  }, [productIdsKey, purchasersLoading, purchasers.map((p) => p.id).join(",")]);

  const filteredPurchasers = purchasers.filter(
    (purchaser) =>
      purchaser.name.toLowerCase().includes(searchValue.toLowerCase()) ||
      purchaser.city?.toLowerCase().includes(searchValue.toLowerCase()) ||
      purchaser.number?.includes(searchValue) ||
      purchaser.cnic?.includes(searchValue)
  );

  const handleSelect = (purchaser: Purchaser) => {
    const isSelected = selectedPurchasers.some((p) => p.id === purchaser.id);
    if (isSelected) {
      onPurchasersChange(selectedPurchasers.filter((p) => p.id !== purchaser.id));
    } else {
      onPurchasersChange([...selectedPurchasers, purchaser]);
    }
  };

  const handleRemove = (purchaserId: string) => {
    onPurchasersChange(selectedPurchasers.filter((p) => p.id !== purchaserId));
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "active":
        return "bg-green-100 text-green-800";
      case "inactive":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const noProducts = selectedProducts.length === 0;

  return (
    <div className="space-y-2">
      <div>
        <label className="text-sm font-medium">
          Associated Purchasers <span className="text-destructive">*</span>
        </label>
        <p className="text-sm text-muted-foreground">
          {noProducts
            ? "Select products first — only purchasers already linked to those products can be chosen."
            : `Showing purchasers linked to the selected product(s) (${selectedProducts.length}).`}
        </p>
      </div>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between"
            disabled={disabled || noProducts}
          >
            <Search className="mr-2 h-4 w-4 shrink-0" />
            {noProducts
              ? "Select products first..."
              : searchValue ||
                (selectedPurchasers.length > 0
                  ? `${selectedPurchasers.length} purchaser(s) selected`
                  : "Search linked purchasers...")}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-full p-0" align="start">
          <Command>
            <CommandInput
              placeholder="Search purchasers..."
              value={searchValue}
              onValueChange={setSearchValue}
            />
            <CommandList>
              {purchasersLoading ? (
                <div className="p-4 space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-8 w-full" />
                  ))}
                </div>
              ) : filteredPurchasers.length === 0 ? (
                <CommandEmpty>
                  {noProducts
                    ? "Select products first."
                    : "No purchasers are linked to the selected products. Link them on the Purchaser form first."}
                </CommandEmpty>
              ) : (
                <CommandGroup>
                  {filteredPurchasers.map((purchaser) => {
                    const isSelected = selectedPurchasers.some((p) => p.id === purchaser.id);
                    return (
                      <CommandItem
                        key={purchaser.id}
                        value={purchaser.name}
                        onSelect={() => handleSelect(purchaser)}
                        className="flex items-center justify-between"
                      >
                        <div className="flex items-center space-x-2">
                          <Check
                            className={cn("h-4 w-4", isSelected ? "opacity-100" : "opacity-0")}
                          />
                          <div className="flex-1">
                            <div className="font-medium">{purchaser.name}</div>
                            <div className="text-sm text-muted-foreground">
                              {purchaser.company_name && `${purchaser.company_name} • `}
                              {purchaser.city}
                              {purchaser.number && ` • ${purchaser.number}`}
                            </div>
                          </div>
                        </div>
                        <Badge variant="outline" className={getStatusColor(purchaser.status)}>
                          {purchaser.status}
                        </Badge>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selectedPurchasers.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">
              Selected Purchasers ({selectedPurchasers.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="flex flex-wrap gap-2">
              {selectedPurchasers.map((purchaser) => (
                <Badge
                  key={purchaser.id}
                  variant="secondary"
                  className="flex items-center gap-1 pr-1"
                >
                  <span className="text-xs">{purchaser.name}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-4 w-4 p-0 hover:bg-transparent"
                    onClick={() => handleRemove(purchaser.id)}
                    disabled={disabled}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

import { useState } from "react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiUrl } from "@/lib/queryClient";

interface Product {
  id: string;
  name: string;
  brand?: string;
  unit?: string;
  current_price?: number;
  construction_category?: "grey" | "finishing" | "both";
  company_id?: string | null;
  company_name?: string | null;
}

interface ProductSelectionProps {
  selectedProducts: Product[];
  onProductsChange: (products: Product[]) => void;
  disabled?: boolean;
  /** When set, only products for this company are listed */
  companyId?: string | null;
}

const PREVIEW_CHIP_LIMIT = 8;

export function ProductSelection({
  selectedProducts,
  onProductsChange,
  disabled = false,
  companyId,
}: ProductSelectionProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");

  const { data: productsData, isLoading: productsLoading } = useQuery<{
    success: boolean;
    data: Product[];
  }>({
    queryKey: ["/api/products", companyId || "all"],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (companyId) params.set("company_id", companyId);
      const qs = params.toString();
      const response = await fetch(getApiUrl(`/api/products${qs ? `?${qs}` : ""}`), {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return await response.json();
    },
  });

  const products = productsData?.data || [];
  const searchActive = searchValue.trim().length > 0;

  const filteredProducts = products.filter(
    (product) =>
      product.name.toLowerCase().includes(searchValue.toLowerCase()) ||
      product.brand?.toLowerCase().includes(searchValue.toLowerCase()) ||
      product.company_name?.toLowerCase().includes(searchValue.toLowerCase()) ||
      product.construction_category?.toLowerCase().includes(searchValue.toLowerCase())
  );

  const selectAllTarget = searchActive ? filteredProducts : products;
  const selectAllCount = selectAllTarget.length;
  const canSelectAll = !!companyId && selectAllCount > 0 && !disabled;

  const handleSelect = (product: Product) => {
    const already = selectedProducts.some((p) => p.id === product.id);
    if (already) {
      onProductsChange(selectedProducts.filter((p) => p.id !== product.id));
    } else {
      onProductsChange([...selectedProducts, product]);
    }
  };

  const handleRemove = (productId: string) => {
    onProductsChange(selectedProducts.filter((p) => p.id !== productId));
  };

  /** Search empty → all company products; search active → all matching (merge into selection). */
  const handleSelectAll = () => {
    if (!companyId || selectAllTarget.length === 0) return;
    if (!searchActive) {
      onProductsChange(products);
      return;
    }
    const byId = new Map(selectedProducts.map((p) => [p.id, p]));
    for (const p of filteredProducts) {
      byId.set(p.id, p);
    }
    onProductsChange(Array.from(byId.values()));
  };

  const handleClear = () => {
    onProductsChange([]);
  };

  const isSelected = (product: Product) =>
    selectedProducts.some((p) => p.id === product.id);

  const totalForCompany = companyId ? products.length : null;
  const previewProducts = selectedProducts.slice(0, PREVIEW_CHIP_LIMIT);
  const hiddenCount = Math.max(0, selectedProducts.length - PREVIEW_CHIP_LIMIT);

  if (productsLoading) {
    return (
      <Card>
        <CardHeader className="py-3">
          <CardTitle className="text-sm">Products</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-20 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-sm">
              Products <span className="text-destructive">*</span>
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              {selectedProducts.length === 0
                ? companyId
                  ? `${products.length} product(s) for this company`
                  : "Select a company filter to enable Select all"
                : totalForCompany != null
                  ? `${selectedProducts.length} of ${totalForCompany} selected`
                  : `${selectedProducts.length} selected`}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              disabled={!canSelectAll}
              onClick={handleSelectAll}
              data-testid="button-ap-select-all-products"
            >
              {searchActive
                ? `Select matching (${selectAllCount})`
                : `Select all (${selectAllCount || "—"})`}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8"
              disabled={disabled || selectedProducts.length === 0}
              onClick={handleClear}
              data-testid="button-ap-clear-products"
            >
              Clear
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className="w-full justify-between"
              disabled={disabled}
            >
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4" />
                <span className="truncate">
                  {selectedProducts.length > 0
                    ? `${selectedProducts.length} selected — search to add/remove`
                    : "Search products…"}
                </span>
              </div>
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
            <Command>
              <CommandInput
                placeholder="Search products by name, brand, or category…"
                value={searchValue}
                onValueChange={setSearchValue}
              />
              <CommandList>
                <CommandEmpty>No products found.</CommandEmpty>
                <CommandGroup>
                  {filteredProducts.map((product) => (
                    <CommandItem
                      key={product.id}
                      value={`${product.name} ${product.brand || ""} ${product.construction_category || ""}`}
                      onSelect={() => handleSelect(product)}
                      className="flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Check
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isSelected(product) ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-medium truncate">{product.name}</span>
                          <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                            {product.company_name && <span>{product.company_name}</span>}
                            {product.brand && <span>• Brand: {product.brand}</span>}
                            {product.unit && <span>• Unit: {product.unit}</span>}
                            {product.construction_category && (
                              <span>• {product.construction_category}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      {product.current_price != null && Number(product.current_price) > 0 && (
                        <span className="text-sm font-medium shrink-0">
                          {product.current_price}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        {selectedProducts.length > 0 ? (
          <div className="space-y-2">
            <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
              <span className="font-medium">
                {selectedProducts.length} product
                {selectedProducts.length === 1 ? "" : "s"} selected
              </span>
              {totalForCompany != null && (
                <span className="text-muted-foreground">
                  {" "}
                  · {totalForCompany} in company
                </span>
              )}
            </div>

            {selectedProducts.length <= PREVIEW_CHIP_LIMIT ? (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {selectedProducts.map((product) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between rounded-lg border p-2.5"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-medium text-sm truncate">{product.name}</span>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {product.brand && <span>Brand: {product.brand}</span>}
                        {product.unit && <span>• Unit: {product.unit}</span>}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemove(product.id)}
                      disabled={disabled}
                      className="h-8 w-8 p-0 shrink-0"
                      aria-label={`Remove ${product.name}`}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">
                  Preview (first {PREVIEW_CHIP_LIMIT}). Use Clear or search to adjust.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {previewProducts.map((product) => (
                    <span
                      key={product.id}
                      className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 text-xs"
                    >
                      <span className="truncate max-w-[140px]">{product.name}</span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleRemove(product.id)}
                        className="rounded-sm p-0.5 hover:bg-muted"
                        aria-label={`Remove ${product.name}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {hiddenCount > 0 && (
                    <span className="inline-flex items-center rounded-md border border-dashed px-2 py-0.5 text-xs text-muted-foreground">
                      +{hiddenCount} more
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-3 text-muted-foreground text-sm">
            <Search className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p>No products selected</p>
            {companyId && products.length > 0 && (
              <p className="text-xs mt-1">Use Select all to link every product for this company.</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

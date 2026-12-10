import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Edit,
  Trash2,
  AlertTriangle,
  Eye,
  MoreHorizontal,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import type { Product } from "@shared/schema";
import { useAuth } from "@/contexts/auth-context";
import { getApiUrl } from "@/lib/queryClient";

type ProductWithNominal = Product & {
  nominal_id?: number | null;
  nominal_name?: string | null;
};

type NominalGroup = {
  key: string;
  nominalId: number | null;
  nominalName: string;
  unit: string | null;
  products: ProductWithNominal[];
  totalQty: number;
};

interface PurchaserProductLink {
  product_id: string;
  purchaser?: { id: string; name: string | null } | null;
}

interface ProductFilters {
  search?: string;
  company_id?: string;
  construction_category?: string;
  available_only?: boolean;
}

interface ProductsTableProps {
  products: Product[];
  isLoading: boolean;
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => void;
  onView: (product: Product) => void;
  filters: ProductFilters;
  onFiltersChange: (filters: ProductFilters) => void;
}

export function ProductsTable({
  products,
  isLoading,
  onEdit,
  onDelete,
  onView,
  filters,
  onFiltersChange,
}: ProductsTableProps) {
  const { user } = useAuth();
  const isSeller = user?.role === "seller";
  const [searchTerm, setSearchTerm] = useState(filters.search || "");
  const [companyFilter, setCompanyFilter] = useState(filters.company_id || "");
  const [availableOnlyFilter, setAvailableOnlyFilter] = useState(
    filters.available_only || false,
  );
  const [expandedNominals, setExpandedNominals] = useState<Set<string>>(
    () => new Set(["Cement"]),
  );

  const { data: companiesResponse } = useQuery<{
    success: boolean;
    data: Array<{ id: string; company_name: string }>;
  }>({
    queryKey: ["/api/companies"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/companies"), {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error("Failed to fetch companies");
      }
      return await response.json();
    },
  });

  const companies = companiesResponse?.data || [];

  const { data: purchaserLinksResponse } = useQuery<{
    success: boolean;
    data: PurchaserProductLink[];
  }>({
    queryKey: ["/api/purchaser-products"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/purchaser-products"), {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error("Failed to fetch purchaser-product links");
      }
      return await response.json();
    },
  });

  const purchasersByProductId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of purchaserLinksResponse?.data || []) {
      const name = link.purchaser?.name?.trim();
      if (!link.product_id || !name) continue;
      const existing = map.get(link.product_id) || [];
      if (!existing.includes(name)) {
        existing.push(name);
      }
      map.set(link.product_id, existing);
    }
    return map;
  }, [purchaserLinksResponse?.data]);

  const renderPurchasers = (productId: string) => {
    const names = purchasersByProductId.get(productId) || [];
    if (names.length === 0) {
      return <span className="text-muted-foreground">—</span>;
    }
    if (names.length === 1) {
      return <span className="text-sm">{names[0]}</span>;
    }
    return (
      <div className="flex flex-wrap gap-1 max-w-[200px]">
        {names.map((name) => (
          <Badge key={name} variant="secondary" className="text-xs font-normal">
            {name}
          </Badge>
        ))}
      </div>
    );
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      const newFilters: ProductFilters = {};
      if (companyFilter && companyFilter !== "all_companies") {
        newFilters.company_id = companyFilter;
      }
      if (availableOnlyFilter) {
        newFilters.available_only = true;
      }
      if (searchTerm.trim()) {
        newFilters.search = searchTerm.trim();
      }
      onFiltersChange(newFilters);
    }, searchTerm ? 500 : 0);

    return () => clearTimeout(timer);
  }, [searchTerm, companyFilter, availableOnlyFilter, onFiltersChange]);

  const filteredProducts = products as ProductWithNominal[];

  const nominalGroups = useMemo((): NominalGroup[] => {
    const map = new Map<string, NominalGroup>();
    for (const product of filteredProducts) {
      const nominalName =
        (product.nominal_name || "").trim() || "Uncategorized";
      const key =
        product.nominal_id != null
          ? `id:${product.nominal_id}`
          : `name:${nominalName}`;
      const existing = map.get(key);
      if (existing) {
        existing.products.push(product);
        existing.totalQty += Number(product.quantity) || 0;
        if (!existing.unit && product.unit) {
          existing.unit = product.unit;
        }
      } else {
        map.set(key, {
          key,
          nominalId: product.nominal_id ?? null,
          nominalName,
          unit: product.unit || null,
          products: [product],
          totalQty: Number(product.quantity) || 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.nominalName.localeCompare(b.nominalName),
    );
  }, [filteredProducts]);

  const toggleNominal = (key: string, name: string) => {
    setExpandedNominals((prev) => {
      const next = new Set(prev);
      if (next.has(key) || next.has(name)) {
        next.delete(key);
        next.delete(name);
      } else {
        next.add(key);
        next.add(name);
      }
      return next;
    });
  };

  const isNominalExpanded = (group: NominalGroup) =>
    expandedNominals.has(group.key) || expandedNominals.has(group.nominalName);

  const skuActions = (product: ProductWithNominal) => {
    if (isSeller) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="h-8 w-8 p-0"
            data-testid={`button-menu-${product.id}`}
          >
            <span className="sr-only">Open menu</span>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => onView(product)}
            data-testid={`button-view-${product.id}`}
          >
            <Eye className="mr-2 h-4 w-4" />
            View Details
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => onEdit(product)}
            data-testid={`button-edit-${product.id}`}
          >
            <Edit className="mr-2 h-4 w-4" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => onDelete(product)}
            className="text-destructive"
            data-testid={`button-delete-${product.id}`}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <div className="space-y-6">
      <Card data-testid="filters-card">
        <CardContent className="p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="search">Search</Label>
              <Input
                id="search"
                type="text"
                placeholder="Search brand, name, company…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                data-testid="input-search"
              />
            </div>
            <div>
              <Label htmlFor="company-filter">Company</Label>
              <Select value={companyFilter} onValueChange={setCompanyFilter}>
                <SelectTrigger
                  id="company-filter"
                  data-testid="select-company-filter"
                >
                  <SelectValue placeholder="All Companies" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_companies">All Companies</SelectItem>
                  {companies.map((company) => (
                    <SelectItem key={company.id} value={company.id}>
                      {company.company_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={availableOnlyFilter ? "default" : "outline"}
              onClick={() => setAvailableOnlyFilter(!availableOnlyFilter)}
              className={
                availableOnlyFilter
                  ? "bg-orange-500 hover:bg-orange-600 text-white border-0"
                  : undefined
              }
              data-testid="button-available-only"
            >
              Available Only
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setSearchTerm("");
                setCompanyFilter("all_companies");
                setAvailableOnlyFilter(false);
              }}
              className="ml-auto"
              data-testid="button-clear-filters"
            >
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="products-table-card">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-2 p-4">
              {[...Array(6)].map((_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="text-center py-12" data-testid="empty-state">
              <AlertTriangle className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">
                No products found
              </h3>
              <p className="text-muted-foreground">
                {products.length === 0
                  ? "Create your first product to get started."
                  : "Try adjusting your search or filter criteria."}
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y" data-testid="products-catalog">
                {nominalGroups.map((group) => {
                  const expanded = isNominalExpanded(group);
                  return (
                    <div key={group.key} data-testid={`row-nominal-${group.nominalName}`}>
                      <button
                        type="button"
                        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors"
                        onClick={() =>
                          toggleNominal(group.key, group.nominalName)
                        }
                        data-testid={`toggle-nominal-${group.nominalName}`}
                      >
                        {expanded ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">
                              {group.nominalName}
                            </span>
                            {group.unit && (
                              <span className="text-xs text-muted-foreground">
                                {group.unit}
                              </span>
                            )}
                            <Badge
                              variant="secondary"
                              className="text-xs font-normal"
                            >
                              {group.products.length} SKU
                              {group.products.length === 1 ? "" : "s"}
                            </Badge>
                          </div>
                        </div>
                        <div className="text-sm text-muted-foreground shrink-0">
                          <span className="font-medium text-foreground">
                            {group.totalQty}
                          </span>
                          {group.unit ? ` ${group.unit}` : ""} total
                        </div>
                      </button>

                      {expanded && (
                        <div className="border-t bg-muted/10">
                          <div className="hidden sm:grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,1fr)_7rem_2.5rem] gap-3 px-4 py-2 pl-11 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                            <div>Brand</div>
                            <div>Company</div>
                            <div>Purchaser</div>
                            <div className="text-right">Qty</div>
                            <div />
                          </div>
                          <ul className="divide-y">
                            {group.products.map((product) => (
                              <li
                                key={product.id}
                                className="px-4 py-3 pl-11 hover:bg-muted/30 transition-colors"
                                data-testid={`row-product-${product.id}`}
                              >
                                <div className="sm:hidden space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="font-medium text-sm">
                                        {product.brand || product.name}
                                      </div>
                                      <div className="text-xs text-muted-foreground truncate">
                                        {product.company_name || "—"}
                                      </div>
                                    </div>
                                    {skuActions(product)}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                                    <div>
                                      <span className="text-xs text-muted-foreground mr-1">
                                        Qty
                                      </span>
                                      <span className="font-medium">
                                        {product.quantity}
                                      </span>
                                      {product.unit && (
                                        <span className="text-xs text-muted-foreground ml-1">
                                          {product.unit}
                                        </span>
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-xs text-muted-foreground mr-1">
                                        Purchaser
                                      </span>
                                      {renderPurchasers(product.id)}
                                    </div>
                                  </div>
                                </div>

                                <div className="hidden sm:grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,1fr)_7rem_2.5rem] gap-3 items-center">
                                  <div className="min-w-0">
                                    <div className="font-medium text-sm truncate">
                                      {product.brand || product.name}
                                    </div>
                                    {product.brand &&
                                      product.name &&
                                      product.brand !== product.name && (
                                        <div className="text-xs text-muted-foreground truncate">
                                          {product.name}
                                        </div>
                                      )}
                                  </div>
                                  <div className="text-sm text-muted-foreground truncate">
                                    {product.company_name || "—"}
                                  </div>
                                  <div className="min-w-0">
                                    {renderPurchasers(product.id)}
                                  </div>
                                  <div className="text-right text-sm">
                                    <span className="font-medium">
                                      {product.quantity}
                                    </span>
                                    {product.unit && (
                                      <span className="text-xs text-muted-foreground ml-1">
                                        {product.unit}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex justify-end">
                                    {skuActions(product)}
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="px-6 py-3 border-t border-border">
                <p className="text-sm text-muted-foreground">
                  {nominalGroups.length} generic
                  {nominalGroups.length === 1 ? "" : "s"} · {products.length}{" "}
                  SKU{products.length === 1 ? "" : "s"} on this page
                </p>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

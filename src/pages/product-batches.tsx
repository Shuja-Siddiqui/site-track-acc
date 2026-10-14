import { useQuery } from "@tanstack/react-query";
import { useRoute, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Package, Hash, Calendar } from "lucide-react";
import { apiRequest, getApiUrl } from "@/lib/queryClient";
import type { Product } from "@shared/schema";

interface Batch {
  id: string;
  product_id: string;
  batch_number: string;
  original_quantity: string;
  available_quantity: string;
  /** Net price after discount (what was paid / costed). */
  purchase_price_per_unit: string;
  purchase_total_price: string;
  transaction_id: string;
  purchaser_id?: string | null;
  purchase_date: string;
  status: "active" | "exhausted" | "expired";
  unit?: string | null;
  location?: "warehouse" | "at_client" | string | null;
  location_account_receivable_id?: string | null;
  location_client_name?: string | null;
  created_at: string;
  updated_at: string;
  product_name: string;
  discount?: string | number | null;
  discount_per_unit?: string | number | null;
  /** Purchase freight allocated to this batch. */
  freight_amount?: string | number | null;
  freight_per_unit?: string | number | null;
  cost_plus_freight_per_unit?: string | number | null;
  total_with_freight?: string | number | null;
}

export default function ProductBatches() {
  const [, params] = useRoute("/products/:id/productBatchs");
  const [, setLocation] = useLocation();
  const id = params?.id;

  const { data: productResponse, isLoading: isProductLoading } = useQuery<{
    success: boolean;
    data: Product;
  }>({
    queryKey: ['/api/products', id],
    queryFn: async () => {
      const response = await fetch(getApiUrl(`/api/products/${id}`));
      if (!response.ok) {
        throw new Error('Failed to fetch product');
      }
      return response.json();
    },
    enabled: !!id,
  });

  const { data: batchesResponse, isLoading: isBatchesLoading } = useQuery<{
    success: boolean;
    data: Batch[];
    count: number;
  }>({
    queryKey: ['/api/batch-inventory/product', id],
    queryFn: () =>
      apiRequest(
        'GET',
        `/api/batch-inventory/product/${id}?includeExhausted=true`,
      ),
    enabled: !!id,
  });

  const product = productResponse?.data;
  const batches = batchesResponse?.data || [];

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const formatNumber = (value: string | number | null | undefined) => {
    const num = typeof value === "number" ? value : parseFloat(String(value ?? "0"));
    return Number.isFinite(num)
      ? num.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : "0.00";
  };

  const toNum = (value: string | number | null | undefined) => {
    const n = typeof value === "number" ? value : parseFloat(String(value ?? "0"));
    return Number.isFinite(n) ? n : 0;
  };

  /** Batch stores net (after discount); original = net + discount/unit. */
  const getOriginalPricePerUnit = (batch: Batch) => {
    const net = toNum(batch.purchase_price_per_unit);
    const discountPerUnit = toNum(batch.discount_per_unit);
    return net + discountPerUnit;
  };

  const getStatusBadge = (status: Batch["status"]) => {
    switch (status) {
      case "active":
        return <Badge className="bg-emerald-100 text-emerald-800">Active</Badge>;
      case "exhausted":
        return <Badge className="bg-red-100 text-red-800">Exhausted</Badge>;
      case "expired":
        return <Badge className="bg-amber-100 text-amber-800">Expired</Badge>;
      default:
        return <Badge variant="outline">Unknown</Badge>;
    }
  };

  const getLocationBadge = (batch: Batch) => {
    if (batch.location === "at_client") {
      return (
        <div className="space-y-0.5">
          <Badge className="bg-sky-100 text-sky-800">At client</Badge>
          {batch.location_client_name && (
            <p className="text-xs text-muted-foreground truncate max-w-[10rem]">
              {batch.location_client_name}
            </p>
          )}
        </div>
      );
    }
    return <Badge variant="secondary">Warehouse</Badge>;
  };

  if (isProductLoading) {
    return (
      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Skeleton className="w-8 h-8" />
              <Skeleton className="h-8 w-48" />
            </div>
          </div>
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-32" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-40 w-full" />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-4xl mx-auto">
          <div className="text-center py-12">
            <h3 className="text-lg font-medium text-foreground mb-2">Product Not Found</h3>
            <p className="text-muted-foreground mb-4">
              The product you're looking for doesn't exist or has been removed.
            </p>
            <Button onClick={() => setLocation('/products')} variant="outline">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Products
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center space-x-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setLocation(`/products/${id}`)}
            className="h-8 w-8 border flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="min-w-0 flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground truncate">
              Batches for {product.name}
            </h1>
            <Badge variant="outline">
              <Package className="w-3 h-3 mr-1" />
              {product.unit || "Unit"}
            </Badge>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Batch Inventory</CardTitle>
        </CardHeader>
        <CardContent>
          {isBatchesLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : batches.length === 0 ? (
            <p className="text-muted-foreground text-center py-6">
              No batches found for this product.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Batch Number</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Original Quantity</TableHead>
                    <TableHead>Available Quantity</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Cost + Freight / Unit</TableHead>
                    <TableHead className="text-right">Original Price / Unit</TableHead>
                    <TableHead className="text-right">Discount / Unit</TableHead>
                    <TableHead className="text-right">Price After Discount</TableHead>
                    <TableHead className="text-right">Freight</TableHead>
                    <TableHead className="text-right">Total Price</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Purchase Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((batch) => {
                    const discountPerUnit = toNum(batch.discount_per_unit);
                    const hasDiscount = discountPerUnit > 0;
                    return (
                    <TableRow key={batch.id}>
                      <TableCell>{batch.batch_number}</TableCell>
                      <TableCell>{getLocationBadge(batch)}</TableCell>
                      <TableCell>
                        <div className="flex items-center space-x-1">
                          <span>{formatNumber(batch.original_quantity)}</span>
                          {batch.unit && <span className="text-xs text-muted-foreground">{batch.unit}</span>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center space-x-1">
                          <span>{formatNumber(batch.available_quantity)}</span>
                          {batch.unit && <span className="text-xs text-muted-foreground">{batch.unit}</span>}
                        </div>
                      </TableCell>
                      <TableCell>{batch.unit || "-"}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {formatNumber(
                          batch.cost_plus_freight_per_unit ?? batch.purchase_price_per_unit,
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatNumber(getOriginalPricePerUnit(batch))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {hasDiscount ? (
                          <span className="text-rose-600">−{formatNumber(discountPerUnit)}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNumber(batch.purchase_price_per_unit)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {toNum(batch.freight_amount) > 0 ? (
                          formatNumber(batch.freight_amount)
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNumber(
                          batch.total_with_freight ?? batch.purchase_total_price,
                        )}
                      </TableCell>
                      <TableCell>{getStatusBadge(batch.status)}</TableCell>
                      <TableCell>
                        <div className="flex items-center space-x-1">
                          <Calendar className="w-4 h-4 text-muted-foreground" />
                          <span>{formatDate(batch.purchase_date)}</span>
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}



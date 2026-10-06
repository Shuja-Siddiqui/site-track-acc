import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface Agency {
  id: string;
  agency_name: string;
}

export interface AgencyLedgerFilterValues {
  agency_id: string;
  product_id?: string;
  date_from: string;
  date_to: string;
}

interface FiltersProps {
  onApply: (values: AgencyLedgerFilterValues) => void;
  isLoadingLedger: boolean;
}

export function AgencyLedgerFilters({ onApply, isLoadingLedger }: FiltersProps) {
  const today = new Date().toISOString().split("T")[0];
  const [agencyId, setAgencyId] = useState("");
  const [productId, setProductId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: agenciesResponse, isLoading: isAgenciesLoading } = useQuery({
    queryKey: ["/api/agencies", "agency-ledger"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/agencies?status=active"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch agencies");
      return res.json();
    },
  });

  const { data: productsResponse, isLoading: isProductsLoading } = useQuery({
    queryKey: ["/api/products", "agency-ledger"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/products"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch products");
      return res.json();
    },
  });

  const agencies: Agency[] = agenciesResponse?.data ?? [];
  const products = productsResponse?.data ?? [];
  const canApply = !!agencyId && !!dateFrom && !!dateTo;

  return (
    <Card>
      <CardContent className="p-4 space-y-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 items-end">
          <div className="space-y-2">
            <Label>Agency</Label>
            <Select value={agencyId} onValueChange={setAgencyId} disabled={isAgenciesLoading}>
              <SelectTrigger>
                <SelectValue placeholder="Select agency" />
              </SelectTrigger>
              <SelectContent>
                {agencies.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.agency_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Product (optional)</Label>
            <Select
              value={productId || "all"}
              onValueChange={(v) => setProductId(v === "all" ? "" : v)}
              disabled={isProductsLoading}
            >
              <SelectTrigger>
                <SelectValue placeholder="All products" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All products</SelectItem>
                {products.map((p: { id: string; name: string }) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Date from</Label>
            <Input type="date" max={today} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Date to</Label>
            <Input type="date" max={today} value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div className="flex gap-2 md:col-span-2">
            <Button
              className="flex-1"
              disabled={!canApply || isLoadingLedger}
              onClick={() =>
                onApply({
                  agency_id: agencyId,
                  product_id: productId || undefined,
                  date_from: dateFrom,
                  date_to: dateTo,
                })
              }
            >
              View Ledger
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAgencyId("");
                setProductId("");
                setDateFrom("");
                setDateTo("");
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

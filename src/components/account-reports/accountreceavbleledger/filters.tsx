import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface AccountReceivable {
  id: string;
  name: string;
  number?: string | null;
  agency_id?: string | null;
}

interface Agency {
  id: string;
  agency_name: string;
}

interface Product {
  id: string;
  name: string;
}

export type ArReportMode = "site" | "agency" | "agency_site";

export interface LedgerFilterValues {
  report_mode: ArReportMode;
  agency_id?: string;
  account_receivable_id?: string;
  product_id?: string;
  date_from: string;
  date_to: string;
}

interface FiltersProps {
  onApply: (values: LedgerFilterValues) => void;
  isLoadingLedger: boolean;
}

export function AccountReceivableLedgerFilters({
  onApply,
  isLoadingLedger,
}: FiltersProps) {
  const today = new Date().toISOString().split("T")[0];
  const [reportMode, setReportMode] = useState<ArReportMode>("site");
  const [agencyId, setAgencyId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [productId, setProductId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: agenciesResponse, isLoading: isAgenciesLoading } = useQuery({
    queryKey: ["/api/agencies", "ledger-dropdown"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/agencies?status=active"), {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to fetch agencies");
      return res.json();
    },
  });

  const { data: accountsResponse, isLoading: isAccountsLoading } = useQuery({
    queryKey: ["/api/account-receivables", "ledger-dropdown", agencyId, reportMode],
    queryFn: async () => {
      const params = new URLSearchParams({ status: "active" });
      if (reportMode === "agency_site" && agencyId) {
        params.append("agency_id", agencyId);
      }
      const res = await fetch(getApiUrl(`/api/account-receivables?${params.toString()}`), {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to fetch account receivables");
      return res.json();
    },
  });

  const { data: productsResponse, isLoading: isProductsLoading } = useQuery({
    queryKey: ["/api/products", "ledger-dropdown"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/products"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch products");
      return res.json();
    },
  });

  const agencies: Agency[] = agenciesResponse?.data ?? [];
  const accounts: AccountReceivable[] = accountsResponse?.data ?? [];
  const products: Product[] = productsResponse?.data ?? [];

  const filteredAccounts = useMemo(() => {
    if (reportMode === "site") return accounts;
    if (reportMode === "agency_site" && agencyId) {
      return accounts.filter((a) => a.agency_id === agencyId);
    }
    return accounts;
  }, [accounts, agencyId, reportMode]);

  const canApply =
    !!dateFrom &&
    !!dateTo &&
    ((reportMode === "site" && !!accountId) ||
      (reportMode === "agency" && !!agencyId) ||
      (reportMode === "agency_site" && !!agencyId && !!accountId));

  const handleApply = () => {
    if (!canApply) return;
    onApply({
      report_mode: reportMode,
      agency_id: agencyId || undefined,
      account_receivable_id: accountId || undefined,
      product_id: productId || undefined,
      date_from: dateFrom,
      date_to: dateTo,
    });
  };

  const handleReset = () => {
    setReportMode("site");
    setAgencyId("");
    setAccountId("");
    setProductId("");
    setDateFrom("");
    setDateTo("");
  };

  return (
    <Card>
      <CardContent className="p-4 space-y-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 items-end">
          <div className="space-y-2">
            <Label>Report type</Label>
            <Select
              value={reportMode}
              onValueChange={(v) => {
                setReportMode(v as ArReportMode);
                setAgencyId("");
                setAccountId("");
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="site">Site (single A/R)</SelectItem>
                <SelectItem value="agency">Agency (all sites)</SelectItem>
                <SelectItem value="agency_site">Agency + site</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {(reportMode === "agency" || reportMode === "agency_site") && (
            <div className="space-y-2">
              <Label>Agency</Label>
              <Select value={agencyId} onValueChange={setAgencyId} disabled={isAgenciesLoading}>
                <SelectTrigger>
                  <SelectValue placeholder="Select agency" />
                </SelectTrigger>
                <SelectContent>
                  {agencies.map((agency) => (
                    <SelectItem key={agency.id} value={agency.id}>
                      {agency.agency_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {reportMode !== "agency" && (
            <div className="space-y-2">
              <Label>Account Receivable (site)</Label>
              <Select
                value={accountId}
                onValueChange={setAccountId}
                disabled={isAccountsLoading || (reportMode === "agency_site" && !agencyId)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select client site" />
                </SelectTrigger>
                <SelectContent>
                  {filteredAccounts.map((acct) => (
                    <SelectItem key={acct.id} value={acct.id}>
                      {acct.name}
                      {acct.number ? ` (${acct.number})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label>Product (optional)</Label>
            <Select value={productId || "all"} onValueChange={(v) => setProductId(v === "all" ? "" : v)} disabled={isProductsLoading}>
              <SelectTrigger>
                <SelectValue placeholder="All products" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All products</SelectItem>
                {products.map((p) => (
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

          <div className="flex gap-2 md:col-span-2 lg:col-span-4">
            <Button className="flex-1" onClick={handleApply} disabled={!canApply || isLoadingLedger}>
              View Ledger
            </Button>
            <Button type="button" variant="outline" onClick={handleReset} disabled={isLoadingLedger}>
              Clear
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

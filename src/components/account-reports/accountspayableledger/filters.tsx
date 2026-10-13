import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface AccountPayable {
  id: string;
  name: string;
  number?: string | null;
}

interface AccountReceivable {
  id: string;
  name: string;
  number?: string | null;
}

interface Product {
  id: string;
  name: string;
}

export type ApReportMode = "general" | "purchase" | "product";

export interface LedgerFilterValues {
  account_payable_id: string;
  account_receivable_id?: string;
  report_mode: ApReportMode;
  product_id?: string;
  date_from: string;
  date_to: string;
}

interface FiltersProps {
  onApply: (values: LedgerFilterValues) => void;
  isLoadingLedger: boolean;
}

export function AccountPayableLedgerFilters({
  onApply,
  isLoadingLedger,
}: FiltersProps) {
  const today = new Date().toISOString().split("T")[0];
  const defaultFrom = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().split("T")[0];
  })();
  const [accountId, setAccountId] = useState("");
  const [clientId, setClientId] = useState("");
  const [reportMode, setReportMode] = useState<ApReportMode>("general");
  const [productId, setProductId] = useState("");
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(today);

  const { data: accountsResponse, isLoading: isAccountsLoading } = useQuery({
    queryKey: ["/api/account-payables", "ledger-dropdown"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/account-payables?status=active"), {
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error("Failed to fetch account payables");
      }
      return res.json();
    },
  });

  const { data: clientsResponse, isLoading: isClientsLoading } = useQuery({
    queryKey: ["/api/account-receivables", "ap-ledger-dropdown"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/account-receivables?status=active"), {
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error("Failed to fetch account receivables");
      }
      return res.json();
    },
  });

  const { data: productsResponse, isLoading: isProductsLoading } = useQuery({
    queryKey: ["/api/products", "ap-ledger-dropdown"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/products"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch products");
      return res.json();
    },
  });

  const accounts: AccountPayable[] = accountsResponse?.data ?? [];
  const clients: AccountReceivable[] = (clientsResponse?.data ?? []).filter(
    (c: AccountReceivable & { status?: string }) => c.status !== "inactive"
  );
  const products: Product[] = productsResponse?.data ?? [];

  const canApply = !!accountId && !!dateFrom && !!dateTo;

  const handleApply = () => {
    if (!canApply) return;
    onApply({
      account_payable_id: accountId,
      account_receivable_id: clientId || undefined,
      report_mode: reportMode,
      product_id: productId || undefined,
      date_from: dateFrom,
      date_to: dateTo,
    });
  };

  const handleReset = () => {
    setAccountId("");
    setClientId("");
    setReportMode("general");
    setProductId("");
    setDateFrom(defaultFrom);
    setDateTo(today);
  };

  return (
    <Card>
      <CardContent className="p-3 sm:p-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center">
          <Select
            value={accountId}
            onValueChange={setAccountId}
            disabled={isAccountsLoading}
          >
            <SelectTrigger aria-label="Vendor" className="w-full sm:w-[200px]">
              <SelectValue placeholder="Select vendor" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((acct) => (
                <SelectItem key={acct.id} value={acct.id}>
                  {acct.name}
                  {acct.number ? ` (${acct.number})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={clientId || "all"}
            onValueChange={(v) => setClientId(v === "all" ? "" : v)}
            disabled={isClientsLoading}
          >
            <SelectTrigger aria-label="Client" className="w-full sm:w-[200px]">
              <SelectValue placeholder="All clients" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All clients</SelectItem>
              {clients.map((client) => (
                <SelectItem key={client.id} value={client.id}>
                  {client.name}
                  {client.number ? ` (${client.number})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={reportMode}
            onValueChange={(v) => setReportMode(v as ApReportMode)}
          >
            <SelectTrigger aria-label="Report type" className="w-full sm:w-[170px]">
              <SelectValue placeholder="Report type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="general">General A/P ledger</SelectItem>
              <SelectItem value="purchase">Purchase-wise</SelectItem>
              <SelectItem value="product">Product-wise</SelectItem>
            </SelectContent>
          </Select>

          {(reportMode === "product" || productId) && (
            <Select
              value={productId || "all"}
              onValueChange={(v) => setProductId(v === "all" ? "" : v)}
              disabled={isProductsLoading}
            >
              <SelectTrigger aria-label="Product" className="w-full sm:w-[160px]">
                <SelectValue
                  placeholder={reportMode === "product" ? "Select product" : "All products"}
                />
              </SelectTrigger>
              <SelectContent>
                {reportMode !== "product" && (
                  <SelectItem value="all">All products</SelectItem>
                )}
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Input
            type="date"
            max={today}
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full sm:w-[150px]"
          />
          <Input
            type="date"
            max={today}
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full sm:w-[150px]"
          />

          <Button
            className="w-full sm:w-auto h-9"
            onClick={handleApply}
            disabled={
              !canApply || isLoadingLedger || (reportMode === "product" && !productId)
            }
          >
            View Ledger
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto h-9"
            onClick={handleReset}
            disabled={isLoadingLedger}
          >
            Clear
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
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

interface Company {
  id: string;
  company_name: string;
}

export type ArReportMode = "site" | "agency" | "agency_site";

export interface LedgerFilterValues {
  report_mode: ArReportMode;
  agency_id?: string;
  account_receivable_id?: string;
  company_id?: string;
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
  const defaultFrom = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().split("T")[0];
  })();
  const [reportMode, setReportMode] = useState<ArReportMode>("site");
  const [agencyId, setAgencyId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [productId, setProductId] = useState("");
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(today);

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

  const { data: companiesResponse, isLoading: isCompaniesLoading } = useQuery({
    queryKey: ["/api/companies", "ledger-dropdown"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/companies"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch companies");
      return res.json();
    },
  });

  const agencies: Agency[] = agenciesResponse?.data ?? [];
  const accounts: AccountReceivable[] = accountsResponse?.data ?? [];
  const products: Product[] = productsResponse?.data ?? [];
  const companies: Company[] = companiesResponse?.data ?? companiesResponse ?? [];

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
      company_id: companyId || undefined,
      product_id: productId || undefined,
      date_from: dateFrom,
      date_to: dateTo,
    });
  };

  const handleReset = () => {
    setReportMode("site");
    setAgencyId("");
    setAccountId("");
    setCompanyId("");
    setProductId("");
    setDateFrom(defaultFrom);
    setDateTo(today);
  };

  return (
    <Card>
      <CardContent className="p-3 sm:p-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center">
          <Select
            value={reportMode}
            onValueChange={(v) => {
              setReportMode(v as ArReportMode);
              setAgencyId("");
              setAccountId("");
            }}
          >
            <SelectTrigger aria-label="Report type" className="w-full sm:w-[170px]">
              <SelectValue placeholder="Report type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="site">Site (single A/R)</SelectItem>
              <SelectItem value="agency">Agency (all sites)</SelectItem>
              <SelectItem value="agency_site">Agency + site</SelectItem>
            </SelectContent>
          </Select>

          {(reportMode === "agency" || reportMode === "agency_site") && (
            <Select
              value={agencyId}
              onValueChange={setAgencyId}
              disabled={isAgenciesLoading}
            >
              <SelectTrigger aria-label="Agency" className="w-full sm:w-[180px]">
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
          )}

          {reportMode !== "agency" && (
            <Select
              value={accountId}
              onValueChange={setAccountId}
              disabled={isAccountsLoading || (reportMode === "agency_site" && !agencyId)}
            >
              <SelectTrigger aria-label="Client site" className="w-full sm:w-[200px]">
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
          )}

          <Select
            value={companyId || "all"}
            onValueChange={(v) => setCompanyId(v === "all" ? "" : v)}
            disabled={isCompaniesLoading}
          >
            <SelectTrigger aria-label="Company" className="w-full sm:w-[180px]">
              <SelectValue placeholder="All companies" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All companies</SelectItem>
              {companies.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.company_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={productId || "all"}
            onValueChange={(v) => setProductId(v === "all" ? "" : v)}
            disabled={isProductsLoading}
          >
            <SelectTrigger aria-label="Product" className="w-full sm:w-[160px]">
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
            disabled={!canApply || isLoadingLedger}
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

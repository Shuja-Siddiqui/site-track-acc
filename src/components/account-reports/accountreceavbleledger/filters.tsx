import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { getApiUrl } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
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
  const [clientOpen, setClientOpen] = useState(false);
  const [companyOpen, setCompanyOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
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

  const selectedClient = filteredAccounts.find((a) => a.id === accountId);
  const selectedCompany = companies.find((c) => c.id === companyId);
  const selectedProduct = products.find((p) => p.id === productId);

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
    setClientOpen(false);
    setCompanyOpen(false);
    setProductOpen(false);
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
            <Popover open={clientOpen} onOpenChange={setClientOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={clientOpen}
                  aria-label="Client site"
                  disabled={
                    isAccountsLoading || (reportMode === "agency_site" && !agencyId)
                  }
                  className={cn(
                    "w-full sm:w-[220px] justify-between h-9 font-normal",
                    !accountId && "text-muted-foreground"
                  )}
                >
                  <span className="truncate">
                    {isAccountsLoading
                      ? "Loading clients..."
                      : selectedClient
                        ? `${selectedClient.name}${
                            selectedClient.number ? ` (${selectedClient.number})` : ""
                          }`
                        : "Select client site"}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                className="w-[var(--radix-popover-trigger-width)] p-0"
                align="start"
              >
                <Command>
                  <CommandInput placeholder="Search clients..." />
                  <CommandList>
                    <CommandEmpty>No clients found.</CommandEmpty>
                    <CommandGroup>
                      {filteredAccounts.map((acct) => {
                        const label = `${acct.name}${
                          acct.number ? ` (${acct.number})` : ""
                        }`;
                        return (
                          <CommandItem
                            key={acct.id}
                            value={`${label} ${acct.id}`}
                            onSelect={() => {
                              setAccountId(acct.id);
                              setClientOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                accountId === acct.id ? "opacity-100" : "opacity-0"
                              )}
                            />
                            <span className="truncate">{label}</span>
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          )}

          <Popover open={companyOpen} onOpenChange={setCompanyOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={companyOpen}
                aria-label="Company"
                disabled={isCompaniesLoading}
                className={cn(
                  "w-full sm:w-[200px] justify-between h-9 font-normal",
                  !companyId && "text-muted-foreground"
                )}
              >
                <span className="truncate">
                  {isCompaniesLoading
                    ? "Loading companies..."
                    : selectedCompany?.company_name || "All companies"}
                </span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="w-[var(--radix-popover-trigger-width)] p-0"
              align="start"
            >
              <Command>
                <CommandInput placeholder="Search companies..." />
                <CommandList>
                  <CommandEmpty>No companies found.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="all-companies"
                      onSelect={() => {
                        setCompanyId("");
                        setCompanyOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          !companyId ? "opacity-100" : "opacity-0"
                        )}
                      />
                      All companies
                    </CommandItem>
                    {companies.map((c) => (
                      <CommandItem
                        key={c.id}
                        value={`${c.company_name} ${c.id}`}
                        onSelect={() => {
                          setCompanyId(c.id);
                          setCompanyOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            companyId === c.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <span className="truncate">{c.company_name}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>

          <Popover open={productOpen} onOpenChange={setProductOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={productOpen}
                aria-label="Product"
                disabled={isProductsLoading}
                className={cn(
                  "w-full sm:w-[180px] justify-between h-9 font-normal",
                  !productId && "text-muted-foreground"
                )}
              >
                <span className="truncate">
                  {isProductsLoading
                    ? "Loading products..."
                    : selectedProduct?.name || "All products"}
                </span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="w-[var(--radix-popover-trigger-width)] p-0"
              align="start"
            >
              <Command>
                <CommandInput placeholder="Search products..." />
                <CommandList>
                  <CommandEmpty>No products found.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="all-products"
                      onSelect={() => {
                        setProductId("");
                        setProductOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          !productId ? "opacity-100" : "opacity-0"
                        )}
                      />
                      All products
                    </CommandItem>
                    {products.map((p) => (
                      <CommandItem
                        key={p.id}
                        value={`${p.name} ${p.id}`}
                        onSelect={() => {
                          setProductId(p.id);
                          setProductOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            productId === p.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <span className="truncate">{p.name}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>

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

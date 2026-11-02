import { useState } from "react";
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
  const [vendorOpen, setVendorOpen] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientOpen, setClientOpen] = useState(false);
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
  const selectedVendor = accounts.find((a) => a.id === accountId);
  const selectedClient = clients.find((c) => c.id === clientId);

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
          <Popover open={vendorOpen} onOpenChange={setVendorOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={vendorOpen}
                aria-label="Vendor"
                disabled={isAccountsLoading}
                className={cn(
                  "w-full sm:w-[220px] justify-between h-9 font-normal",
                  !accountId && "text-muted-foreground"
                )}
              >
                <span className="truncate">
                  {isAccountsLoading
                    ? "Loading vendors..."
                    : selectedVendor
                      ? `${selectedVendor.name}${
                          selectedVendor.number ? ` (${selectedVendor.number})` : ""
                        }`
                      : "Select vendor"}
                </span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search vendors..." />
                <CommandList>
                  <CommandEmpty>No vendors found.</CommandEmpty>
                  <CommandGroup>
                    {accounts.map((acct) => {
                      const label = `${acct.name}${
                        acct.number ? ` (${acct.number})` : ""
                      }`;
                      return (
                        <CommandItem
                          key={acct.id}
                          value={`${label} ${acct.id}`}
                          onSelect={() => {
                            setAccountId(acct.id);
                            setVendorOpen(false);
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

          <Popover open={clientOpen} onOpenChange={setClientOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={clientOpen}
                aria-label="Client"
                disabled={isClientsLoading}
                className={cn(
                  "w-full sm:w-[220px] justify-between h-9 font-normal",
                  !clientId && "text-muted-foreground"
                )}
              >
                <span className="truncate">
                  {isClientsLoading
                    ? "Loading clients..."
                    : selectedClient
                      ? `${selectedClient.name}${
                          selectedClient.number ? ` (${selectedClient.number})` : ""
                        }`
                      : "All clients"}
                </span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search clients..." />
                <CommandList>
                  <CommandEmpty>No clients found.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="all-clients"
                      onSelect={() => {
                        setClientId("");
                        setClientOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          !clientId ? "opacity-100" : "opacity-0"
                        )}
                      />
                      All clients
                    </CommandItem>
                    {clients.map((client) => {
                      const label = `${client.name}${
                        client.number ? ` (${client.number})` : ""
                      }`;
                      return (
                        <CommandItem
                          key={client.id}
                          value={`${label} ${client.id}`}
                          onSelect={() => {
                            setClientId(client.id);
                            setClientOpen(false);
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              clientId === client.id ? "opacity-100" : "opacity-0"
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

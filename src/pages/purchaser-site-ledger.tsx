import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";

interface FilterState {
  purchaser_id: string;
  account_receivable_id?: string;
  date_from: string;
  date_to: string;
}

export default function PurchaserSiteLedgerPage() {
  const today = new Date().toISOString().split("T")[0];
  const defaultFrom = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().split("T")[0];
  })();
  const [purchaserId, setPurchaserId] = useState("");
  const [siteId, setSiteId] = useState("");
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(today);
  const [filters, setFilters] = useState<FilterState | null>(null);
  const [trigger, setTrigger] = useState(0);

  const { data: purchasersRes } = useQuery({
    queryKey: ["/api/purchasers", "site-ledger"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/purchasers?status=active"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load purchasers");
      return res.json();
    },
  });

  const { data: sitesRes } = useQuery({
    queryKey: ["/api/account-receivables", "site-ledger"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/account-receivables?status=active"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load sites");
      return res.json();
    },
  });

  const { data: companyRes } = useQuery({
    queryKey: ["/api/companies", "by-purchaser", purchaserId],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/companies"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load companies");
      const json = await res.json();
      const company = (json.data || []).find((c: { purchaser_id?: string }) => c.purchaser_id === purchaserId);
      return company || null;
    },
    enabled: !!purchaserId,
  });

  const { data: txData, isFetching } = useQuery({
    queryKey: ["purchaser-site-ledger", filters, trigger],
    queryFn: async () => {
      if (!filters) return [];
      const params = new URLSearchParams({
        purchaser_id: filters.purchaser_id,
        site_purchases: "true",
        date_from: filters.date_from,
        date_to: filters.date_to,
      });
      if (filters.account_receivable_id) {
        params.set("account_receivable_id", filters.account_receivable_id);
      }
      const res = await fetch(getApiUrl(`/api/transactions?${params.toString()}`), {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to fetch purchases");
      const json = await res.json();
      return json.data || [];
    },
    enabled: !!filters?.purchaser_id && !!filters.date_from && !!filters.date_to,
  });

  const purchasers = purchasersRes?.data || [];
  const sites = sitesRes?.data || [];
  const transactions = txData || [];

  return (
    <div className="flex-1 overflow-auto p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Purchaser Site / Vendor Ledger</h1>
          <p className="text-muted-foreground">
            Purchases tagged to client sites for the purchaser&apos;s company
            {companyRes?.company_name ? ` (${companyRes.company_name})` : ""}.
          </p>
        </div>

        <Card>
          <CardContent className="p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center">
              <Select
                value={purchaserId}
                onValueChange={(v) => {
                  setPurchaserId(v);
                  setSiteId("");
                }}
              >
                <SelectTrigger aria-label="Purchaser" className="w-full sm:w-[200px]">
                  <SelectValue placeholder="Select purchaser" />
                </SelectTrigger>
                <SelectContent>
                  {purchasers.map((p: { id: string; name: string }) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={siteId || "all"}
                onValueChange={(v) => setSiteId(v === "all" ? "" : v)}
              >
                <SelectTrigger aria-label="Site" className="w-full sm:w-[180px]">
                  <SelectValue placeholder="All tagged sites" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All tagged sites</SelectItem>
                  {sites.map((s: { id: string; name: string }) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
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
                disabled={!purchaserId || !dateFrom || !dateTo || isFetching}
                onClick={() => {
                  setFilters({
                    purchaser_id: purchaserId,
                    account_receivable_id: siteId || undefined,
                    date_from: dateFrom,
                    date_to: dateTo,
                  });
                  setTrigger((t) => t + 1);
                }}
              >
                View
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-0">
            {isFetching ? (
              <div className="p-6 space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Site</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead>Invoice</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                        No site-tagged purchases for this filter.
                      </TableCell>
                    </TableRow>
                  ) : (
                    transactions.map((tx: any) => (
                      <TableRow key={tx.id}>
                        <TableCell>{tx.date ? format(new Date(tx.date), "dd/MM/yyyy") : "—"}</TableCell>
                        <TableCell>{tx.account_receivable_name || "—"}</TableCell>
                        <TableCell>{tx.account_payable_name || "—"}</TableCell>
                        <TableCell>{tx.purchase_invoice_number || "—"}</TableCell>
                        <TableCell className="text-right">{tx.total_amount ?? "—"}</TableCell>
                        <TableCell className="text-right">{tx.paid_amount ?? "—"}</TableCell>
                        <TableCell className="text-right">{tx.remaining_payment ?? "—"}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

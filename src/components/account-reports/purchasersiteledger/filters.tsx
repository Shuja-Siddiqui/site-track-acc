import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";

export interface PurchaserSiteLedgerFilterValues {
  purchaser_id: string;
  account_receivable_id?: string;
  date_from: string;
  date_to: string;
}

interface FiltersProps {
  onApply: (values: PurchaserSiteLedgerFilterValues) => void;
  isLoadingLedger: boolean;
}

export function PurchaserSiteLedgerFilters({
  onApply,
  isLoadingLedger,
}: FiltersProps) {
  const { user } = useAuth();
  const isPurchaserUser = user?.role === "purchaser";
  const lockedPurchaserId = isPurchaserUser ? user?.purchaser_id || "" : "";

  const today = new Date().toISOString().split("T")[0];
  const defaultFrom = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().split("T")[0];
  })();
  const [purchaserId, setPurchaserId] = useState(lockedPurchaserId);
  const [siteId, setSiteId] = useState("");
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(today);

  useEffect(() => {
    if (lockedPurchaserId) setPurchaserId(lockedPurchaserId);
  }, [lockedPurchaserId]);

  const { data: purchasersRes, isLoading: isPurchasersLoading } = useQuery({
    queryKey: ["/api/purchasers", "site-ledger"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/purchasers?status=active"), {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load purchasers");
      return res.json();
    },
    enabled: !isPurchaserUser,
  });

  const { data: selfPurchaserRes } = useQuery({
    queryKey: ["/api/purchasers", lockedPurchaserId, "self"],
    queryFn: async () => {
      const res = await fetch(getApiUrl(`/api/purchasers/${lockedPurchaserId}`), {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load purchaser");
      return res.json();
    },
    enabled: isPurchaserUser && !!lockedPurchaserId,
  });

  const { data: sitesRes, isLoading: isSitesLoading } = useQuery({
    queryKey: ["/api/account-receivables", "site-ledger"],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/account-receivables?status=active"), {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load sites");
      return res.json();
    },
  });

  const purchasers = isPurchaserUser
    ? selfPurchaserRes?.data
      ? [selfPurchaserRes.data]
      : lockedPurchaserId
        ? [{ id: lockedPurchaserId, name: "My purchaser" }]
        : []
    : purchasersRes?.data || [];
  const sites = sitesRes?.data || [];
  const canApply = !!purchaserId && !!dateFrom && !!dateTo;

  const handleApply = () => {
    if (!canApply) return;
    onApply({
      purchaser_id: purchaserId,
      account_receivable_id: siteId || undefined,
      date_from: dateFrom,
      date_to: dateTo,
    });
  };

  const handleReset = () => {
    setPurchaserId(lockedPurchaserId || "");
    setSiteId("");
    setDateFrom(defaultFrom);
    setDateTo(today);
  };

  return (
    <Card>
      <CardContent className="p-3 sm:p-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center">
          <Select
            value={purchaserId}
            onValueChange={(v) => {
              setPurchaserId(v);
              setSiteId("");
            }}
            disabled={isPurchasersLoading || isPurchaserUser}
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
            disabled={isSitesLoading}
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
            disabled={!canApply || isLoadingLedger}
            onClick={handleApply}
          >
            View
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto h-9"
            disabled={isLoadingLedger}
            onClick={handleReset}
          >
            Reset
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Temporary admin-only cutover tool. Remove after client data migration.
 * Flip SHOW_MIGRATION_BALANCES_PAGE to false (or delete this page) when done.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Wrench, Plus, Trash2, CircleHelp } from "lucide-react";
import { MigrationPhase1bPanels } from "@/components/admin/migration-phase1b-panels";

/** Hide nav + this page after cutover without deleting code. */
export const SHOW_MIGRATION_BALANCES_PAGE = true;

type ApDestRow = {
  id?: string | null;
  destination: "warehouse" | "site";
  account_receivable_id: string | null;
  name: string;
  initial_balance: string;
  balance: string;
};

type ArCompanyRow = {
  id?: string;
  company_id: string;
  company_name?: string | null;
  initial_balance: string;
  balance: string;
};

function moneyStr(v: unknown): string {
  const n = parseFloat(String(v ?? 0));
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

export default function AdminMigrationBalancesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [apId, setApId] = useState("");
  const [arId, setArId] = useState("");
  const [apRows, setApRows] = useState<ApDestRow[]>([]);
  const [arRows, setArRows] = useState<ArCompanyRow[]>([]);
  const [addSiteArId, setAddSiteArId] = useState("");
  const [addCompanyId, setAddCompanyId] = useState("");
  const [activeTab, setActiveTab] = useState("ap");

  const { data: apListRes } = useQuery({
    queryKey: ["/api/account-payables"],
    queryFn: () => apiRequest("GET", "/api/account-payables"),
  });
  const { data: arListRes } = useQuery({
    queryKey: ["/api/account-receivables"],
    queryFn: () => apiRequest("GET", "/api/account-receivables"),
  });
  const { data: companiesRes } = useQuery({
    queryKey: ["/api/companies"],
    queryFn: () => apiRequest("GET", "/api/companies"),
  });

  const vendors = (apListRes?.data || []) as Array<{ id: string; name: string }>;
  const clients = (arListRes?.data || []) as Array<{ id: string; name: string }>;
  const companies = (companiesRes?.data || []) as Array<{ id: string; company_name: string }>;

  const {
    data: apDestRes,
    isLoading: apDestLoading,
    isFetching: apDestFetching,
  } = useQuery({
    queryKey: ["/api/admin/migration/ap", apId, "destinations"],
    queryFn: () => apiRequest("GET", `/api/admin/migration/ap/${apId}/destinations`),
    enabled: !!apId,
  });

  const {
    data: arBalRes,
    isLoading: arBalLoading,
    isFetching: arBalFetching,
  } = useQuery({
    queryKey: ["/api/admin/migration/ar", arId, "company-balances"],
    queryFn: () =>
      apiRequest("GET", `/api/admin/migration/ar/${arId}/company-balances`),
    enabled: !!arId,
  });

  useEffect(() => {
    if (!apDestRes?.data) {
      setApRows([]);
      return;
    }
    const wh = apDestRes.data.warehouse;
    const sites = apDestRes.data.sites || [];
    setApRows([
      {
        destination: "warehouse",
        account_receivable_id: null,
        name: "Warehouse",
        initial_balance: moneyStr(wh?.initial_balance),
        balance: moneyStr(wh?.balance),
        id: wh?.id,
      },
      ...sites.map((s: any) => ({
        destination: "site" as const,
        account_receivable_id: s.account_receivable_id,
        name: s.name || "Site",
        initial_balance: moneyStr(s.initial_balance),
        balance: moneyStr(s.balance),
        id: s.id,
      })),
    ]);
  }, [apDestRes]);

  useEffect(() => {
    if (!arBalRes?.data) {
      setArRows([]);
      return;
    }
    setArRows(
      (arBalRes.data.companies || []).map((c: any) => ({
        id: c.id,
        company_id: c.company_id,
        company_name: c.company_name,
        initial_balance: moneyStr(c.initial_balance),
        balance: moneyStr(c.balance),
      }))
    );
  }, [arBalRes]);

  const apMaster = apDestRes?.data?.account_payable;
  const arMaster = arBalRes?.data?.account_receivable;

  const apSumBalance = useMemo(
    () => apRows.reduce((s, r) => s + (parseFloat(r.balance) || 0), 0),
    [apRows]
  );
  const apSumInitial = useMemo(
    () => apRows.reduce((s, r) => s + (parseFloat(r.initial_balance) || 0), 0),
    [apRows]
  );
  const arSumBalance = useMemo(
    () => arRows.reduce((s, r) => s + (parseFloat(r.balance) || 0), 0),
    [arRows]
  );
  const arSumInitial = useMemo(
    () => arRows.reduce((s, r) => s + (parseFloat(r.initial_balance) || 0), 0),
    [arRows]
  );

  const saveApMutation = useMutation({
    mutationFn: () =>
      apiRequest("PUT", `/api/admin/migration/ap/${apId}/destinations`, {
        destinations: apRows.map((r) => ({
          destination: r.destination,
          account_receivable_id: r.account_receivable_id,
          initial_balance: r.initial_balance,
          balance: r.balance,
        })),
      }),
    onSuccess: () => {
      toast({ title: "Saved", description: "AP destinations updated; master balance synced." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/migration/ap", apId] });
      queryClient.invalidateQueries({ queryKey: ["/api/account-payables"] });
    },
    onError: (e: any) => {
      toast({
        title: "Error",
        description: e?.message || "Failed to save AP destinations",
        variant: "destructive",
      });
    },
  });

  const saveArMutation = useMutation({
    mutationFn: () =>
      apiRequest("PUT", `/api/admin/migration/ar/${arId}/company-balances`, {
        company_balances: arRows.map((r) => ({
          company_id: r.company_id,
          initial_balance: r.initial_balance,
          balance: r.balance,
        })),
      }),
    onSuccess: () => {
      toast({ title: "Saved", description: "AR company balances updated; master balance synced." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/migration/ar", arId] });
      queryClient.invalidateQueries({ queryKey: ["/api/account-receivables"] });
    },
    onError: (e: any) => {
      toast({
        title: "Error",
        description: e?.message || "Failed to save AR company balances",
        variant: "destructive",
      });
    },
  });

  const unusedSiteArs = clients.filter(
    (c) => !apRows.some((r) => r.account_receivable_id === c.id)
  );
  const unusedCompanies = companies.filter(
    (c) => !arRows.some((r) => r.company_id === c.id)
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Wrench className="h-6 w-6" />
          Migration balances
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Temporary admin tool for client cutover (AP/AR, cash, stock, company & product walls).
          Remove after migration.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="flex flex-col gap-3">
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="ap">AP destinations</TabsTrigger>
            <TabsTrigger value="ar">AR company balances</TabsTrigger>
            <TabsTrigger value="cash">Cash / bank</TabsTrigger>
            <TabsTrigger value="stock">Stock</TabsTrigger>
            <TabsTrigger value="assign">Company assign</TabsTrigger>
            <TabsTrigger value="product-co">Product company</TabsTrigger>
          </TabsList>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <CircleHelp className="h-3.5 w-3.5 shrink-0" />
            {activeTab === "ap"
              ? "Guide below is for vendor / AP destinations only"
              : activeTab === "ar"
                ? "Guide below is for client / AR company balances only"
                : activeTab === "cash"
                  ? "Guide below is for cash / bank balances only"
                  : activeTab === "stock"
                    ? "Guide below is for opening stock only"
                    : activeTab === "assign"
                      ? "Guide below is for company accountant / purchaser only"
                      : "Guide below is for product ↔ company only"}
          </p>
        </div>

        <TabsContent value="ap" className="space-y-4 mt-4">
          <Card className="border-dashed bg-muted/30">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <CircleHelp className="h-4 w-4" />
                Guide — AP destinations
              </CardTitle>
              <CardDescription>
                Opening balances for cutover only — does not create purchase/sale transactions.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <p>
                One <strong>vendor (AP)</strong> can owe money in more than one place:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <strong>Warehouse</strong> — debt for stock that went to warehouse (not a
                  client site).
                </li>
                <li>
                  <strong>AR site</strong> — debt tied to a <strong>client (AR)</strong>. Same
                  vendor, different sites.
                </li>
                <li>
                  <strong>Initial balance</strong> — opening at migration.{" "}
                  <strong>Balance</strong> — current outstanding. Master AP = sum on save.
                </li>
              </ul>
              <p>
                <strong>Add AR site</strong> = pick a client and add a destination row for that
                vendor’s debt to that site. Fill amounts → <strong>Save AP destinations</strong>.
              </p>
              <p>
                Example: Warehouse 10,000 + site “150k” 5,000 → master AP becomes 15,000.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Vendor (1 AP → warehouse + many sites)</CardTitle>
              <CardDescription>
                Warehouse = stock destination. AR site = client site for that vendor’s payable.
                Save syncs master AP to the sum of rows.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2 max-w-md">
                <Label>Vendor</Label>
                <Select value={apId || undefined} onValueChange={setApId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select vendor" />
                  </SelectTrigger>
                  <SelectContent>
                    {vendors.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!apId ? (
                <p className="text-sm text-muted-foreground">Select a vendor to edit destinations.</p>
              ) : apDestLoading || apDestFetching ? (
                <Skeleton className="h-40 w-full" />
              ) : (
                <>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <span>
                      Master balance:{" "}
                      <strong>{moneyStr(apMaster?.balance)}</strong>
                    </span>
                    <span>
                      Master initial:{" "}
                      <strong>{moneyStr(apMaster?.initial_balance)}</strong>
                    </span>
                    <span className="text-muted-foreground">
                      Preview sum bal {moneyStr(apSumBalance)} / init {moneyStr(apSumInitial)}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Destination</TableHead>
                          <TableHead>Initial balance</TableHead>
                          <TableHead>Balance</TableHead>
                          <TableHead className="w-20" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {apRows.map((row, idx) => (
                          <TableRow key={`${row.destination}-${row.account_receivable_id || "wh"}`}>
                            <TableCell className="font-medium">{row.name}</TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                step="0.01"
                                value={row.initial_balance}
                                onChange={(e) => {
                                  const next = [...apRows];
                                  next[idx] = { ...row, initial_balance: e.target.value };
                                  setApRows(next);
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                step="0.01"
                                value={row.balance}
                                onChange={(e) => {
                                  const next = [...apRows];
                                  next[idx] = { ...row, balance: e.target.value };
                                  setApRows(next);
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              {row.destination === "site" && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() =>
                                    setApRows(apRows.filter((_, i) => i !== idx))
                                  }
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-2 min-w-[200px]">
                      <Label>Add AR site</Label>
                      <p className="text-xs text-muted-foreground -mt-1">
                        Pick a client to add as a destination for this vendor’s debt.
                      </p>
                      <Select
                        value={addSiteArId || undefined}
                        onValueChange={setAddSiteArId}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select site" />
                        </SelectTrigger>
                        <SelectContent>
                          {unusedSiteArs.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!addSiteArId}
                      onClick={() => {
                        const ar = clients.find((c) => c.id === addSiteArId);
                        if (!ar) return;
                        setApRows([
                          ...apRows,
                          {
                            destination: "site",
                            account_receivable_id: ar.id,
                            name: ar.name,
                            initial_balance: "0.00",
                            balance: "0.00",
                          },
                        ]);
                        setAddSiteArId("");
                      }}
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Add site
                    </Button>
                    <Button
                      className="ml-auto"
                      disabled={saveApMutation.isPending}
                      onClick={() => saveApMutation.mutate()}
                    >
                      {saveApMutation.isPending ? "Saving…" : "Save AP destinations"}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ar" className="space-y-4 mt-4">
          <Card className="border-dashed bg-muted/30">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <CircleHelp className="h-4 w-4" />
                Guide — AR company balances
              </CardTitle>
              <CardDescription>
                Opening balances for cutover only — does not create sale/receipt transactions.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <p>
                One <strong>client (AR)</strong> can have balances split by{" "}
                <strong>company</strong> (same idea as company walls).
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Select a client → edit <strong>Initial</strong> and <strong>Balance</strong> per company.</li>
                <li>
                  <strong>Add company</strong> if that company row is missing for this client.
                </li>
                <li>
                  <strong>Save AR company balances</strong> sets master AR = sum of company rows.
                </li>
                <li>
                  For a clean opening, set Initial and Balance to the same amount unless live
                  activity already exists after opening.
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Client (AR → companies)</CardTitle>
              <CardDescription>
                Split this client’s receivable by company. Save syncs master AR to the sum of rows.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2 max-w-md">
                <Label>Client</Label>
                <Select value={arId || undefined} onValueChange={setArId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select client" />
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!arId ? (
                <p className="text-sm text-muted-foreground">Select a client to edit company balances.</p>
              ) : arBalLoading || arBalFetching ? (
                <Skeleton className="h-40 w-full" />
              ) : (
                <>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <span>
                      Master balance:{" "}
                      <strong>{moneyStr(arMaster?.balance)}</strong>
                    </span>
                    <span>
                      Master initial:{" "}
                      <strong>{moneyStr(arMaster?.initial_balance)}</strong>
                    </span>
                    <span className="text-muted-foreground">
                      Preview sum bal {moneyStr(arSumBalance)} / init {moneyStr(arSumInitial)}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Company</TableHead>
                          <TableHead>Initial balance</TableHead>
                          <TableHead>Balance</TableHead>
                          <TableHead className="w-20" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {arRows.map((row, idx) => (
                          <TableRow key={row.company_id}>
                            <TableCell className="font-medium">
                              {row.company_name || row.company_id}
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                step="0.01"
                                value={row.initial_balance}
                                onChange={(e) => {
                                  const next = [...arRows];
                                  next[idx] = { ...row, initial_balance: e.target.value };
                                  setArRows(next);
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                step="0.01"
                                value={row.balance}
                                onChange={(e) => {
                                  const next = [...arRows];
                                  next[idx] = { ...row, balance: e.target.value };
                                  setArRows(next);
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => setArRows(arRows.filter((_, i) => i !== idx))}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-2 min-w-[200px]">
                      <Label>Add company</Label>
                      <Select
                        value={addCompanyId || undefined}
                        onValueChange={setAddCompanyId}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select company" />
                        </SelectTrigger>
                        <SelectContent>
                          {unusedCompanies.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.company_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!addCompanyId}
                      onClick={() => {
                        const co = companies.find((c) => c.id === addCompanyId);
                        if (!co) return;
                        setArRows([
                          ...arRows,
                          {
                            company_id: co.id,
                            company_name: co.company_name,
                            initial_balance: "0.00",
                            balance: "0.00",
                          },
                        ]);
                        setAddCompanyId("");
                      }}
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Add company
                    </Button>
                    <Button
                      className="ml-auto"
                      disabled={saveArMutation.isPending}
                      onClick={() => saveArMutation.mutate()}
                    >
                      {saveArMutation.isPending ? "Saving…" : "Save AR company balances"}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <MigrationPhase1bPanels />
      </Tabs>
    </div>
  );
}

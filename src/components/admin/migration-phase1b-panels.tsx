/**
 * Phase 1b cutover panels for Migration balances (admin-only).
 */
import { useEffect, useState } from "react";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { CircleHelp, Plus, Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

function moneyStr(v: unknown): string {
  const n = parseFloat(String(v ?? 0));
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

const NONE = "__none__";

export function MigrationPhase1bPanels() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [cashRows, setCashRows] = useState<Array<{ id: string; name: string; balance: string }>>(
    []
  );
  const [stockProductId, setStockProductId] = useState("");
  const [batchRows, setBatchRows] = useState<
    Array<{
      id: string | null;
      batch_number: string;
      available_quantity: string;
      purchase_price_per_unit: string;
    }>
  >([]);
  const [openingQty, setOpeningQty] = useState("0.00");
  const [openingUnitPrice, setOpeningUnitPrice] = useState("0.00");
  const [stockProductOpen, setStockProductOpen] = useState(false);
  const [companyAssign, setCompanyAssign] = useState<
    Array<{
      id: string;
      company_name: string;
      accountant_id: string | null;
      purchaser_id: string | null;
    }>
  >([]);
  const { data: accountsRes, isLoading: accountsLoading } = useQuery({
    queryKey: ["/api/admin/migration/accounts"],
    queryFn: () => apiRequest("GET", "/api/admin/migration/accounts"),
  });

  const { data: productsRes } = useQuery({
    queryKey: ["/api/admin/migration/products-company"],
    queryFn: () => apiRequest("GET", "/api/admin/migration/products-company"),
  });

  const { data: assignRes, isLoading: assignLoading } = useQuery({
    queryKey: ["/api/admin/migration/companies-assign"],
    queryFn: () => apiRequest("GET", "/api/admin/migration/companies-assign"),
  });

  const {
    data: batchesRes,
    isLoading: batchesLoading,
    isFetching: batchesFetching,
  } = useQuery({
    queryKey: ["/api/admin/migration/products", stockProductId, "batches"],
    queryFn: () =>
      apiRequest("GET", `/api/admin/migration/products/${stockProductId}/batches`),
    enabled: !!stockProductId,
  });

  const products = (productsRes?.data || []) as Array<{
    id: string;
    name: string;
    company_id: string | null;
    company_name?: string | null;
  }>;

  const companiesList = (assignRes?.data?.companies || []) as Array<{
    id: string;
    company_name: string;
    accountant_id: string | null;
    purchaser_id: string | null;
  }>;

  const accountants = (assignRes?.data?.accountants || []) as Array<{
    id: string;
    name: string;
    email: string;
  }>;
  const purchasers = (assignRes?.data?.purchasers || []) as Array<{
    id: string;
    name: string;
  }>;

  useEffect(() => {
    const rows = (accountsRes?.data || []) as Array<{
      id: string;
      name: string;
      balance: number | string;
    }>;
    setCashRows(
      rows.map((a) => ({
        id: a.id,
        name: a.name,
        balance: moneyStr(a.balance),
      }))
    );
  }, [accountsRes]);

  useEffect(() => {
    if (!batchesRes?.data) {
      setBatchRows([]);
      return;
    }
    setBatchRows(
      (batchesRes.data.batches || []).map((b: any) => ({
        id: b.id,
        batch_number: b.batch_number,
        available_quantity: moneyStr(b.available_quantity),
        purchase_price_per_unit: moneyStr(b.purchase_price_per_unit),
      }))
    );
  }, [batchesRes]);

  useEffect(() => {
    if (!assignRes?.data?.companies) return;
    setCompanyAssign(
      assignRes.data.companies.map((c: any) => ({
        id: c.id,
        company_name: c.company_name,
        accountant_id: c.accountant_id,
        purchaser_id: c.purchaser_id,
      }))
    );
  }, [assignRes]);

  const saveCash = useMutation({
    mutationFn: () =>
      apiRequest("PUT", "/api/admin/migration/accounts", {
        accounts: cashRows.map((r) => ({ id: r.id, balance: r.balance })),
      }),
    onSuccess: () => {
      toast({ title: "Saved", description: "Account balances updated." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/migration/accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounts"] });
    },
    onError: (e: any) =>
      toast({
        title: "Error",
        description: e?.message || "Failed to save accounts",
        variant: "destructive",
      }),
  });

  const saveBatches = useMutation({
    mutationFn: (payload: {
      batches: Array<{
        id?: string | null;
        product_id: string;
        available_quantity: string;
      }>;
    }) => apiRequest("PUT", "/api/admin/migration/batches", payload),
    onSuccess: () => {
      toast({ title: "Saved", description: "Stock quantities updated." });
      queryClient.invalidateQueries({
        queryKey: ["/api/admin/migration/products", stockProductId, "batches"],
      });
      queryClient.invalidateQueries({ queryKey: ["/api/batch-inventory"] });
    },
    onError: (e: any) =>
      toast({
        title: "Error",
        description: e?.message || "Failed to save batches",
        variant: "destructive",
      }),
  });

  const saveCompany = useMutation({
    mutationFn: (row: {
      id: string;
      accountant_id: string | null;
      purchaser_id: string | null;
    }) =>
      apiRequest("PUT", `/api/admin/migration/companies/${row.id}`, {
        accountant_id: row.accountant_id,
        purchaser_id: row.purchaser_id,
      }),
    onSuccess: () => {
      toast({ title: "Saved", description: "Company assignments updated." });
      queryClient.invalidateQueries({
        queryKey: ["/api/admin/migration/companies-assign"],
      });
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
    },
    onError: (e: any) =>
      toast({
        title: "Error",
        description: e?.message || "Failed to save company",
        variant: "destructive",
      }),
  });

  return (
    <>
      <TabsContent value="cash" className="space-y-4 mt-4">
        <Card className="border-dashed bg-muted/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <CircleHelp className="h-4 w-4" />
              Guide — Cash / bank
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-1">
            <p>Set absolute opening cash/bank balances for cutover. Does not create deposit txs.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Accounts</CardTitle>
            <CardDescription>Edit balance and save. Admin only.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {accountsLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead className="w-48">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cashRows.map((row, idx) => (
                      <TableRow key={row.id}>
                        <TableCell className="font-medium">{row.name}</TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            value={row.balance}
                            onChange={(e) => {
                              const next = [...cashRows];
                              next[idx] = { ...row, balance: e.target.value };
                              setCashRows(next);
                            }}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <Button
                  className="ml-auto"
                  disabled={saveCash.isPending || cashRows.length === 0}
                  onClick={() => saveCash.mutate()}
                >
                  {saveCash.isPending ? "Saving…" : "Save account balances"}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="stock" className="space-y-4 mt-4">
        <Card className="border-dashed bg-muted/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <CircleHelp className="h-4 w-4" />
              Guide — Stock
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-1">
            <p>
              Set opening <strong>qty</strong> and <strong>Original Price / Unit</strong> (COGS).
              No freight here. Opening batch uses a stub purchase — not a real vendor bill.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Batch stock</CardTitle>
            <CardDescription>
              Pick a product, edit available qty + original price / unit, save.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 max-w-lg">
              <Label>Product</Label>
              <Popover open={stockProductOpen} onOpenChange={setStockProductOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={stockProductOpen}
                    className="w-full justify-between font-normal"
                  >
                    <span className="truncate">
                      {stockProductId
                        ? (() => {
                            const p = products.find((x) => x.id === stockProductId);
                            if (!p) return "Select product";
                            return p.company_name
                              ? `${p.name} (${p.company_name})`
                              : p.name;
                          })()
                        : "Search product…"}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search product or company…" />
                    <CommandList>
                      <CommandEmpty>No product found.</CommandEmpty>
                      <CommandGroup>
                        {products.map((p) => {
                          const label = p.company_name
                            ? `${p.name} (${p.company_name})`
                            : p.name;
                          return (
                            <CommandItem
                              key={p.id}
                              value={label}
                              onSelect={() => {
                                setStockProductId(p.id);
                                setStockProductOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  stockProductId === p.id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {label}
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {!stockProductId ? (
              <p className="text-sm text-muted-foreground">Select a product to edit stock.</p>
            ) : batchesLoading || batchesFetching ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <>
                {batchRows.length === 0 ? (
                  <div className="flex flex-wrap items-end gap-2 border rounded-md p-3">
                    <div className="space-y-1">
                      <Label>Opening qty (new batch)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        className="w-40"
                        value={openingQty}
                        onChange={(e) => setOpeningQty(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Original Price / Unit</Label>
                      <Input
                        type="number"
                        step="0.01"
                        className="w-40"
                        value={openingUnitPrice}
                        onChange={(e) => setOpeningUnitPrice(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saveBatches.isPending}
                      onClick={() =>
                        saveBatches.mutate({
                          batches: [
                            {
                              product_id: stockProductId,
                              available_quantity: openingQty,
                              purchase_price_per_unit: openingUnitPrice,
                            },
                          ],
                        })
                      }
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Create opening batch
                    </Button>
                  </div>
                ) : (
                  <>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Batch</TableHead>
                          <TableHead className="w-40">Available qty</TableHead>
                          <TableHead className="w-48">Original Price / Unit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {batchRows.map((row, idx) => (
                          <TableRow key={row.id || idx}>
                            <TableCell className="font-mono text-sm">
                              {row.batch_number}
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                step="0.01"
                                value={row.available_quantity}
                                onChange={(e) => {
                                  const next = [...batchRows];
                                  next[idx] = {
                                    ...row,
                                    available_quantity: e.target.value,
                                  };
                                  setBatchRows(next);
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                step="0.01"
                                value={row.purchase_price_per_unit}
                                onChange={(e) => {
                                  const next = [...batchRows];
                                  next[idx] = {
                                    ...row,
                                    purchase_price_per_unit: e.target.value,
                                  };
                                  setBatchRows(next);
                                }}
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    <Button
                      disabled={saveBatches.isPending}
                      onClick={() =>
                        saveBatches.mutate({
                          batches: batchRows.map((r) => ({
                            id: r.id,
                            product_id: stockProductId,
                            available_quantity: r.available_quantity,
                            purchase_price_per_unit: r.purchase_price_per_unit,
                          })),
                        })
                      }
                    >
                      {saveBatches.isPending ? "Saving…" : "Save stock qty & unit price"}
                    </Button>
                  </>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="assign" className="space-y-4 mt-4">
        <Card className="border-dashed bg-muted/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <CircleHelp className="h-4 w-4" />
              Guide — Company assignments
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Assign accountant and purchaser per company (isolation walls). Saving a purchaser
            syncs that company’s products to the purchaser.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Companies</CardTitle>
            <CardDescription>Change accountant / purchaser, then Save on that row.</CardDescription>
          </CardHeader>
          <CardContent>
            {assignLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company</TableHead>
                      <TableHead>Accountant</TableHead>
                      <TableHead>Purchaser</TableHead>
                      <TableHead className="w-28" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {companyAssign.map((row, idx) => (
                      <TableRow key={row.id}>
                        <TableCell className="font-medium">{row.company_name}</TableCell>
                        <TableCell>
                          <Select
                            value={row.accountant_id || NONE}
                            onValueChange={(v) => {
                              const next = [...companyAssign];
                              next[idx] = {
                                ...row,
                                accountant_id: v === NONE ? null : v,
                              };
                              setCompanyAssign(next);
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>None</SelectItem>
                              {accountants.map((a) => (
                                <SelectItem key={a.id} value={a.id}>
                                  {a.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Select
                            value={row.purchaser_id || NONE}
                            onValueChange={(v) => {
                              const next = [...companyAssign];
                              next[idx] = {
                                ...row,
                                purchaser_id: v === NONE ? null : v,
                              };
                              setCompanyAssign(next);
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>None</SelectItem>
                              {purchasers.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            disabled={saveCompany.isPending}
                            onClick={() => saveCompany.mutate(row)}
                          >
                            Save
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    </>
  );
}

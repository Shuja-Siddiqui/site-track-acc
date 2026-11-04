/**
 * Phase 1b cutover panels for Migration balances (admin-only).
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
import { TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { CircleHelp, Plus } from "lucide-react";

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
    Array<{ id: string | null; batch_number: string; available_quantity: string }>
  >([]);
  const [openingQty, setOpeningQty] = useState("0.00");
  const [companyAssign, setCompanyAssign] = useState<
    Array<{
      id: string;
      company_name: string;
      accountant_id: string | null;
      purchaser_id: string | null;
    }>
  >([]);
  const [productSearch, setProductSearch] = useState("");
  const [productEdits, setProductEdits] = useState<Record<string, string | null>>({});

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

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 80);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.company_name || "").toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [products, productSearch]);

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

  const saveProducts = useMutation({
    mutationFn: () => {
      const productsPayload = Object.entries(productEdits).map(([id, company_id]) => ({
        id,
        company_id,
      }));
      if (!productsPayload.length) throw new Error("No product changes to save");
      return apiRequest("PUT", "/api/admin/migration/products-company", {
        products: productsPayload,
      });
    },
    onSuccess: () => {
      toast({ title: "Saved", description: "Product companies updated." });
      setProductEdits({});
      queryClient.invalidateQueries({
        queryKey: ["/api/admin/migration/products-company"],
      });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
    },
    onError: (e: any) =>
      toast({
        title: "Error",
        description: e?.message || "Failed to save products",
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
              Set physical opening qty on batches. If none exist, create an opening batch (stub
              purchase txn — not a real vendor bill).
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Batch stock</CardTitle>
            <CardDescription>Pick a product, edit available quantity, save.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 max-w-lg">
              <Label>Product</Label>
              <Select
                value={stockProductId || undefined}
                onValueChange={setStockProductId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select product" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                      {p.company_name ? ` (${p.company_name})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
                          <TableHead className="w-48">Available qty</TableHead>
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
                          })),
                        })
                      }
                    >
                      {saveBatches.isPending ? "Saving…" : "Save stock quantities"}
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

      <TabsContent value="product-co" className="space-y-4 mt-4">
        <Card className="border-dashed bg-muted/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <CircleHelp className="h-4 w-4" />
              Guide — Product company
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Walls and costing follow product company. Wrong company breaks accountant isolation.
            Change company in the dropdown (dirty rows only), then Save all changes.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Products</CardTitle>
            <CardDescription>
              Search, change company, save. Showing up to 80 matches.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 max-w-md">
              <Label>Search</Label>
              <Input
                placeholder="Product or company name…"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
              />
            </div>
            <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Company</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProducts.map((p) => {
                    const current =
                      p.id in productEdits ? productEdits[p.id] : p.company_id;
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell className="min-w-[220px]">
                          <Select
                            value={current || NONE}
                            onValueChange={(v) => {
                              const nextId = v === NONE ? null : v;
                              setProductEdits((prev) => {
                                const copy = { ...prev };
                                if (nextId === (p.company_id || null)) {
                                  delete copy[p.id];
                                } else {
                                  copy[p.id] = nextId;
                                }
                                return copy;
                              });
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>None</SelectItem>
                              {companiesList.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.company_name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="flex items-center gap-3">
              <Button
                disabled={
                  saveProducts.isPending || Object.keys(productEdits).length === 0
                }
                onClick={() => saveProducts.mutate()}
              >
                {saveProducts.isPending
                  ? "Saving…"
                  : `Save product companies (${Object.keys(productEdits).length})`}
              </Button>
              {Object.keys(productEdits).length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setProductEdits({})}
                >
                  Discard changes
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </TabsContent>
    </>
  );
}

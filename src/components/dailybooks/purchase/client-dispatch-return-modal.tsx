import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/contexts/auth-context";
import {
  encodeFreightPayer,
  type FreightPayer,
} from "@/lib/freight-payer";
import { Loader2 } from "lucide-react";

type Destination = "warehouse" | "vendor" | "warehouse_then_vendor";

interface ConsignLine {
  id: string;
  batch_id: string;
  batch_number: string;
  product_name: string;
  product_brand?: string | null;
  available_quantity: string;
  purchase_price_per_unit: string;
  vendor_name?: string | null;
  account_payable_id?: string | null;
}

interface SoldLine {
  id: string;
  batch_id: string;
  batch_number: string;
  product_name: string;
  product_brand?: string | null;
  quantity_returnable: string;
  sale_price: string;
  purchase_price_per_unit?: string;
  purchase_price?: string;
  sale_transaction_id: string;
  sale_invoice_number?: string | null;
  vendor_name?: string | null;
  account_payable_id?: string | null;
}

interface ClientDispatchReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function ClientDispatchReturnModal({
  isOpen,
  onClose,
  onSuccess,
}: ClientDispatchReturnModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [clientId, setClientId] = useState("");
  const [destination, setDestination] = useState<Destination>("warehouse");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [description, setDescription] = useState("");
  const [modeOfPayment, setModeOfPayment] = useState("cash");

  const [selectedSold, setSelectedSold] = useState<Set<string>>(new Set());
  const [soldQty, setSoldQty] = useState<Record<string, string>>({});
  const [soldPrice, setSoldPrice] = useState<Record<string, string>>({});

  const [selectedConsign, setSelectedConsign] = useState<Set<string>>(new Set());
  const [consignQty, setConsignQty] = useState<Record<string, string>>({});
  const [vendorPrice, setVendorPrice] = useState<Record<string, string>>({});

  const [sourceAccountId, setSourceAccountId] = useState("");
  const [salePaidAmount, setSalePaidAmount] = useState("0.00");
  const [destAccountId, setDestAccountId] = useState("");
  const [purchasePaidAmount, setPurchasePaidAmount] = useState("0.00");

  const [freightPayer, setFreightPayer] = useState<FreightPayer>("vendor");
  const [freightAmount, setFreightAmount] = useState("0.00");
  const [freightSourceAccountId, setFreightSourceAccountId] = useState("");

  const { data: clientsResponse } = useQuery({
    queryKey: ["/api/account-receivables"],
    queryFn: () => apiRequest("GET", "/api/account-receivables"),
    enabled: isOpen,
  });
  const clients = clientsResponse?.data || [];

  const { data: accountsResponse } = useQuery({
    queryKey: ["/api/accounts"],
    queryFn: () => apiRequest("GET", "/api/accounts"),
    enabled: isOpen,
  });
  const accounts = accountsResponse?.data || [];

  const { data: returnableResponse, isLoading: returnableLoading } = useQuery({
    queryKey: ["/api/transactions/client-dispatch-returnable", clientId],
    queryFn: () =>
      apiRequest(
        "GET",
        `/api/transactions/client-dispatch-returnable?account_receivable_id=${clientId}`
      ),
    enabled: isOpen && !!clientId,
  });

  const consignLines: ConsignLine[] = returnableResponse?.data?.consign || [];
  const soldLines: SoldLine[] = returnableResponse?.data?.sold || [];

  useEffect(() => {
    if (!isOpen) {
      setClientId("");
      setDestination("warehouse");
      setDate(new Date().toISOString().split("T")[0]);
      setDescription("");
      setModeOfPayment("cash");
      setSelectedSold(new Set());
      setSoldQty({});
      setSoldPrice({});
      setSelectedConsign(new Set());
      setConsignQty({});
      setVendorPrice({});
      setSourceAccountId("");
      setSalePaidAmount("0.00");
      setDestAccountId("");
      setPurchasePaidAmount("0.00");
      setFreightPayer("vendor");
      setFreightAmount("0.00");
      setFreightSourceAccountId("");
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedSold(new Set());
    setSoldQty({});
    setSoldPrice({});
    setSelectedConsign(new Set());
    setConsignQty({});
    setVendorPrice({});
  }, [clientId]);

  const needsVendorLeg =
    destination === "vendor" || destination === "warehouse_then_vendor";

  const saleTotal = useMemo(() => {
    let total = 0;
    for (const id of selectedSold) {
      const line = soldLines.find((l) => l.id === id);
      if (!line) continue;
      const qty = parseFloat(soldQty[id] || "0") || 0;
      const price = parseFloat(soldPrice[id] || line.sale_price || "0") || 0;
      total += qty * price;
    }
    return total;
  }, [selectedSold, soldQty, soldPrice, soldLines]);

  const purchaseTotal = useMemo(() => {
    if (!needsVendorLeg) return 0;
    let total = 0;
    // Vendor return covers selected sold (after reverse) + consign
    for (const id of selectedSold) {
      const line = soldLines.find((l) => l.id === id);
      if (!line) continue;
      const qty = parseFloat(soldQty[id] || "0") || 0;
      const price =
        parseFloat(
          vendorPrice[`sold:${id}`] ||
            line.purchase_price_per_unit ||
            line.purchase_price ||
            "0"
        ) || 0;
      total += qty * price;
    }
    for (const id of selectedConsign) {
      const line = consignLines.find((l) => l.id === id);
      if (!line) continue;
      const qty = parseFloat(consignQty[id] || line.available_quantity || "0") || 0;
      const price =
        parseFloat(vendorPrice[`consign:${id}`] || line.purchase_price_per_unit || "0") ||
        0;
      total += qty * price;
    }
    return total;
  }, [
    needsVendorLeg,
    selectedSold,
    selectedConsign,
    soldQty,
    consignQty,
    vendorPrice,
    soldLines,
    consignLines,
  ]);

  const toggleSold = (id: string, line: SoldLine) => {
    const next = new Set(selectedSold);
    if (next.has(id)) {
      next.delete(id);
      const q = { ...soldQty };
      const p = { ...soldPrice };
      delete q[id];
      delete p[id];
      setSoldQty(q);
      setSoldPrice(p);
    } else {
      next.add(id);
      setSoldQty((prev) => ({ ...prev, [id]: line.quantity_returnable }));
      setSoldPrice((prev) => ({ ...prev, [id]: line.sale_price }));
      setVendorPrice((prev) => ({
        ...prev,
        [`sold:${id}`]: line.purchase_price_per_unit || line.purchase_price || "0",
      }));
    }
    setSelectedSold(next);
  };

  const toggleConsign = (id: string, line: ConsignLine) => {
    const next = new Set(selectedConsign);
    if (next.has(id)) {
      next.delete(id);
      const q = { ...consignQty };
      delete q[id];
      setConsignQty(q);
    } else {
      next.add(id);
      setConsignQty((prev) => ({ ...prev, [id]: line.available_quantity }));
      setVendorPrice((prev) => ({
        ...prev,
        [`consign:${id}`]: line.purchase_price_per_unit,
      }));
    }
    setSelectedConsign(next);
  };

  const mutation = useMutation({
    mutationFn: async (payload: any) =>
      apiRequest("POST", "/api/transactions/client-dispatch-return", payload),
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Client dispatch return completed",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/transactions/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/accounts/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/account-receivables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/account-payables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/batches"] });
      queryClient.invalidateQueries({
        queryKey: ["/api/transactions/client-dispatch-returnable"],
      });
      onSuccess?.();
      onClose();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error?.message || "Failed to complete dispatch return",
        variant: "destructive",
      });
    },
  });

  const handleSubmit = () => {
    if (!clientId) {
      toast({
        title: "Error",
        description: "Select a client",
        variant: "destructive",
      });
      return;
    }
    if (selectedSold.size === 0 && selectedConsign.size === 0) {
      toast({
        title: "Error",
        description: "Select at least one sold or consign line",
        variant: "destructive",
      });
      return;
    }

    const saleReturns = Array.from(selectedSold).map((id) => {
      const line = soldLines.find((l) => l.id === id)!;
      const qty = parseFloat(soldQty[id] || "0") || 0;
      const price = parseFloat(soldPrice[id] || line.sale_price || "0") || 0;
      return {
        batch_id: line.batch_id,
        quantity: qty.toFixed(2),
        price_per_unit: price.toFixed(2),
        total_amount: (qty * price).toFixed(2),
        transaction_id: line.sale_transaction_id,
      };
    });

    if (saleReturns.some((r) => parseFloat(r.quantity) <= 0)) {
      toast({
        title: "Error",
        description: "Enter a valid return quantity for each selected sold line",
        variant: "destructive",
      });
      return;
    }

    if (selectedSold.size > 0 && !sourceAccountId) {
      toast({
        title: "Error",
        description: "Select refund/source account for client payback",
        variant: "destructive",
      });
      return;
    }

    const freightAmtNum = parseFloat(freightAmount || "0") || 0;
    if (freightAmtNum > 0 && freightPayer === "company" && !freightSourceAccountId) {
      toast({
        title: "Error",
        description: "Select the account that paid return freight",
        variant: "destructive",
      });
      return;
    }
    const freightEncoded =
      freightAmtNum > 0
        ? encodeFreightPayer(freightPayer, freightSourceAccountId)
        : { freight_paid: false, freight_source_account_id: null };

    const consign_items = Array.from(selectedConsign).map((id) => {
      const line = consignLines.find((l) => l.id === id)!;
      return {
        batch_id: line.batch_id,
        quantity: (consignQty[id] || line.available_quantity).toString(),
      };
    });

    let purchase_return: any = undefined;
    if (needsVendorLeg) {
      if (!destAccountId) {
        toast({
          title: "Error",
          description: "Select destination account for vendor return cash",
          variant: "destructive",
        });
        return;
      }
      const returns: any[] = [];
      for (const id of selectedSold) {
        const line = soldLines.find((l) => l.id === id)!;
        const qty = parseFloat(soldQty[id] || "0") || 0;
        const price =
          parseFloat(
            vendorPrice[`sold:${id}`] ||
              line.purchase_price_per_unit ||
              line.purchase_price ||
              "0"
          ) || 0;
        returns.push({
          batch_id: line.batch_id,
          quantity: qty.toFixed(2),
          price_per_unit: price.toFixed(2),
          total_amount: (qty * price).toFixed(2),
        });
      }
      for (const id of selectedConsign) {
        const line = consignLines.find((l) => l.id === id)!;
        const qty = parseFloat(consignQty[id] || line.available_quantity || "0") || 0;
        const price =
          parseFloat(vendorPrice[`consign:${id}`] || line.purchase_price_per_unit || "0") ||
          0;
        returns.push({
          batch_id: line.batch_id,
          quantity: qty.toFixed(2),
          price_per_unit: price.toFixed(2),
          total_amount: (qty * price).toFixed(2),
        });
      }
      if (returns.length === 0) {
        toast({
          title: "Error",
          description: "Vendor destination requires return lines",
          variant: "destructive",
        });
        return;
      }
      purchase_return = {
        destination_account_id: destAccountId,
        paid_amount: purchasePaidAmount || "0.00",
        total_amount: purchaseTotal.toFixed(2),
        mode_of_payment: modeOfPayment,
        returns,
      };
    }

    mutation.mutate({
      account_receivable_id: clientId,
      date,
      destination,
      description: description || undefined,
      user_id: user?.id || undefined,
      mode_of_payment: modeOfPayment,
      freight_amount: freightAmtNum > 0 ? freightAmtNum.toFixed(2) : "0.00",
      freight_paid: freightEncoded.freight_paid,
      freight_source_account_id: freightEncoded.freight_source_account_id,
      consign_items: consign_items.length ? consign_items : undefined,
      sale_return:
        saleReturns.length > 0
          ? {
              source_account_id: sourceAccountId,
              paid_amount: salePaidAmount || "0.00",
              total_amount: saleTotal.toFixed(2),
              mode_of_payment: modeOfPayment,
              returns: saleReturns,
            }
          : undefined,
      purchase_return,
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Client Dispatch Return</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Client</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select client" />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.ar_id ? ` (${c.ar_id})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Stock destination</Label>
            <RadioGroup
              value={destination}
              onValueChange={(v) => setDestination(v as Destination)}
              className="grid gap-2"
            >
              <label className="flex items-start gap-2 rounded border p-3 cursor-pointer">
                <RadioGroupItem value="warehouse" className="mt-1" />
                <div>
                  <div className="font-medium text-sm">Restock warehouse</div>
                  <div className="text-xs text-muted-foreground">
                    Reactivate batches and move stock back to warehouse
                  </div>
                </div>
              </label>
              <label className="flex items-start gap-2 rounded border p-3 cursor-pointer">
                <RadioGroupItem value="vendor" className="mt-1" />
                <div>
                  <div className="font-medium text-sm">Return to vendor</div>
                  <div className="text-xs text-muted-foreground">
                    Move stock then create purchase return (AP / cash)
                  </div>
                </div>
              </label>
              <label className="flex items-start gap-2 rounded border p-3 cursor-pointer">
                <RadioGroupItem value="warehouse_then_vendor" className="mt-1" />
                <div>
                  <div className="font-medium text-sm">Warehouse then vendor</div>
                  <div className="text-xs text-muted-foreground">
                    Explicit restock then vendor return in one step
                  </div>
                </div>
              </label>
            </RadioGroup>
          </div>

          {!clientId ? (
            <p className="text-sm text-muted-foreground">Select a client to load returnable stock.</p>
          ) : returnableLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-6">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading returnable lines…
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Sold (needs client payback / sale reverse)</h3>
                {soldLines.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No sold dispatch lines for this client.</p>
                ) : (
                  <div className="border rounded overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10" />
                          <TableHead>Product</TableHead>
                          <TableHead>Batch</TableHead>
                          <TableHead>Invoice</TableHead>
                          <TableHead className="text-right">Returnable</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">Sale rate</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {soldLines.map((line) => (
                          <TableRow key={line.id}>
                            <TableCell>
                              <Checkbox
                                checked={selectedSold.has(line.id)}
                                onCheckedChange={() => toggleSold(line.id, line)}
                              />
                            </TableCell>
                            <TableCell>
                              <div className="font-medium text-sm">{line.product_name}</div>
                              {line.product_brand && (
                                <div className="text-xs text-muted-foreground">{line.product_brand}</div>
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-xs">{line.batch_number}</TableCell>
                            <TableCell className="text-xs">{line.sale_invoice_number || "—"}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {line.quantity_returnable}
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                className="h-8 w-20 ml-auto text-right"
                                disabled={!selectedSold.has(line.id)}
                                value={soldQty[line.id] || ""}
                                onChange={(e) =>
                                  setSoldQty((p) => ({ ...p, [line.id]: e.target.value }))
                                }
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                className="h-8 w-24 ml-auto text-right"
                                disabled={!selectedSold.has(line.id)}
                                value={soldPrice[line.id] || ""}
                                onChange={(e) =>
                                  setSoldPrice((p) => ({ ...p, [line.id]: e.target.value }))
                                }
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Consign / unsold at client</h3>
                {consignLines.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No consign stock at this client.</p>
                ) : (
                  <div className="border rounded overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-10" />
                          <TableHead>Product</TableHead>
                          <TableHead>Batch</TableHead>
                          <TableHead>Vendor</TableHead>
                          <TableHead className="text-right">Available</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {consignLines.map((line) => (
                          <TableRow key={line.id}>
                            <TableCell>
                              <Checkbox
                                checked={selectedConsign.has(line.id)}
                                onCheckedChange={() => toggleConsign(line.id, line)}
                              />
                            </TableCell>
                            <TableCell>
                              <div className="font-medium text-sm">{line.product_name}</div>
                              {line.product_brand && (
                                <div className="text-xs text-muted-foreground">{line.product_brand}</div>
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-xs">{line.batch_number}</TableCell>
                            <TableCell className="text-xs">{line.vendor_name || "—"}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {line.available_quantity}
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                className="h-8 w-20 ml-auto text-right"
                                disabled={!selectedConsign.has(line.id)}
                                value={consignQty[line.id] || ""}
                                onChange={(e) =>
                                  setConsignQty((p) => ({ ...p, [line.id]: e.target.value }))
                                }
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </>
          )}

          {selectedSold.size > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border rounded p-3 bg-muted/30">
              <div className="space-y-2 sm:col-span-1">
                <Label>Refund from account</Label>
                <Select value={sourceAccountId} onValueChange={setSourceAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select account" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((a: any) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Cash payback to client</Label>
                <Input
                  value={salePaidAmount}
                  onChange={(e) => setSalePaidAmount(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  Sale reverse total {saleTotal.toFixed(2)}. Unpaid portion credits AR.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Payment mode</Label>
                <Select value={modeOfPayment} onValueChange={setModeOfPayment}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="check">Check</SelectItem>
                    <SelectItem value="pay_order">Pay Order</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {needsVendorLeg && (selectedSold.size > 0 || selectedConsign.size > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border rounded p-3 bg-muted/30">
              <div className="space-y-2">
                <Label>Vendor cash into account</Label>
                <Select value={destAccountId} onValueChange={setDestAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select account" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((a: any) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Cash received from vendor</Label>
                <Input
                  value={purchasePaidAmount}
                  onChange={(e) => setPurchasePaidAmount(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  Vendor return total {purchaseTotal.toFixed(2)}. Unpaid portion reduces AP.
                </p>
              </div>
            </div>
          )}

          {/* Return freight — same payer model as Purchase to Client */}
          <div className="w-full rounded-md border px-3 py-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="space-y-1">
              <Label>Freight paid by</Label>
              <Select
                value={freightPayer}
                onValueChange={(value) => {
                  const payer = value as FreightPayer;
                  setFreightPayer(payer);
                  if (payer !== "company") {
                    setFreightSourceAccountId("");
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Who paid return freight?" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vendor">Vendor</SelectItem>
                  <SelectItem value="company">Company</SelectItem>
                  <SelectItem value="client">Client</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Freight Amount</Label>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={freightAmount}
                onChange={(e) => {
                  let value = e.target.value.replace(/[^0-9.]/g, "");
                  const parts = value.split(".");
                  if (parts.length > 2) {
                    value = `${parts[0]}.${parts.slice(1).join("")}`;
                  }
                  if (value.length > 1 && value.startsWith("0") && !value.startsWith("0.")) {
                    value = value.replace(/^0+/, "");
                  }
                  setFreightAmount(value);
                  if ((parseFloat(value || "0") || 0) <= 0 || freightPayer !== "company") {
                    setFreightSourceAccountId("");
                  }
                }}
              />
            </div>
            {freightPayer === "company" && (parseFloat(freightAmount || "0") || 0) > 0 && (
              <div className="space-y-1">
                <Label>
                  Freight Paid From Account <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={freightSourceAccountId}
                  onValueChange={setFreightSourceAccountId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select account that paid freight" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((a: any) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                        {a.account_number ? ` (${a.account_number})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label>Notes</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={mutation.isPending || !clientId}>
              {mutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Complete return
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

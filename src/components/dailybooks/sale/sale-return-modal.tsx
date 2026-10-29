import { useEffect, useState, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/contexts/auth-context";
import { Loader2, Search } from "lucide-react";
import { z } from "zod";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Return freight: Company / Client / Split (company + client). Simple sale return only. */
type ReturnFreightPayer = "company" | "client" | "split";

function encodeReturnFreightPayer(
  payer: ReturnFreightPayer,
  sourceAccountId?: string | null,
  companyShare?: number
): { freight_paid: boolean; freight_source_account_id: string | null } {
  if (payer === "company") {
    return {
      freight_paid: true,
      freight_source_account_id: sourceAccountId || null,
    };
  }
  if (payer === "split") {
    if ((companyShare || 0) > 0.005) {
      return {
        freight_paid: true,
        freight_source_account_id: sourceAccountId || null,
      };
    }
    return { freight_paid: true, freight_source_account_id: null };
  }
  // Client handles — audit only (no company cash)
  return { freight_paid: true, freight_source_account_id: null };
}

interface SaleBatch {
  id: string;
  batch_id: string;
  batch_number: string;
  quantity_sold: string;
  sale_price: string;
  purchase_price: string;
  product_name: string;
  product_brand?: string;
  product_unit?: string;
  discount?: string;
  discount_per_unit?: string;
  transaction_id: string;
}

interface SaleTransaction {
  id: string;
  type: string;
  date: string;
  sale_invoice_number?: string;
  receipt_invoice_number?: string;
  account_receivable_id: string;
  total_amount: string;
  paid_amount: string;
  remaining_payment: string;
  mode_of_payment?: string;
  description?: string;
  customer_id?: string;
  customer_name?: string;
  customer_number?: string;
  customer_city?: string;
  customer_address?: string;
}

interface SaleData {
  transaction: SaleTransaction;
  batches: SaleBatch[];
}

const saleReturnSchema = z.object({
  source_account_id: z.string().min(1, "Source account is required"),
  account_receivable_id: z.string().min(1, "Customer is required"),
  date: z.string().min(1, "Date is required"),
  total_amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Invalid total amount format"),
  paid_amount: z.string().regex(/^-?\d+(\.\d{1,2})?$/, "Invalid paid amount format").optional(),
  description: z.string().optional(),
  mode_of_payment: z.string().optional(),
  freight_amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Invalid freight amount").optional(),
  freight_source_account_id: z.string().nullable().optional(),
});

interface SaleReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function SaleReturnModal({ isOpen, onClose, onSuccess }: SaleReturnModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const today = new Date().toISOString().split("T")[0];

  const [invoiceNumber, setInvoiceNumber] = useState<string>("");
  const [searchInvoiceNumber, setSearchInvoiceNumber] = useState<string>("");
  const [selectedBatches, setSelectedBatches] = useState<Set<string>>(new Set());
  const [batchReturnQuantities, setBatchReturnQuantities] = useState<Record<string, string>>({});
  const [batchReturnPrices, setBatchReturnPrices] = useState<Record<string, string>>({});
  const [saleData, setSaleData] = useState<SaleData | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<any>(null);
  const [pendingReturnItems, setPendingReturnItems] = useState<any[]>([]);
  const [returnFreightPayer, setReturnFreightPayer] = useState<ReturnFreightPayer>("company");
  const [splitCompanyAmt, setSplitCompanyAmt] = useState("0.00");
  const [splitClientAmt, setSplitClientAmt] = useState("0.00");

  const form = useForm({
    resolver: zodResolver(saleReturnSchema),
    defaultValues: {
      source_account_id: "",
      account_receivable_id: "",
      date: new Date().toISOString().split("T")[0],
      total_amount: "0.00",
      paid_amount: "0.00",
      description: "",
      mode_of_payment: "cash",
      freight_amount: "0.00",
      freight_source_account_id: null as string | null,
    },
  });

  const watchedFreightAmount = form.watch("freight_amount");
  const freightAmountNum = parseFloat(watchedFreightAmount || "0") || 0;

  const { data: accountsResponse } = useQuery({
    queryKey: ["/api/accounts"],
    queryFn: () => apiRequest("GET", "/api/accounts"),
  });
  const accounts = accountsResponse?.data || [];

  const { data: saleResponse, isLoading: saleLoading, refetch: refetchSale } = useQuery({
    queryKey: ["/api/transactions/sale-by-invoice", searchInvoiceNumber],
    queryFn: async () => {
      if (!searchInvoiceNumber) return null;
      return apiRequest(
        "GET",
        `/api/transactions/sale-by-invoice?invoice_number=${searchInvoiceNumber}`
      );
    },
    enabled: false,
  });

  useEffect(() => {
    if (saleResponse?.data) {
      setSaleData(saleResponse.data);
      const transaction = saleResponse.data.transaction;
      if (transaction.account_receivable_id) {
        form.setValue("account_receivable_id", transaction.account_receivable_id);
      }
      setSelectedBatches(new Set());
      setBatchReturnQuantities({});
      setBatchReturnPrices({});
    } else if (saleResponse && !saleResponse.data) {
      setSaleData(null);
      toast({
        title: "Not Found",
        description: "No sale transaction found with this invoice number",
        variant: "destructive",
      });
    }
  }, [saleResponse, form, toast]);

  useEffect(() => {
    if (!isOpen) {
      setIsConfirmOpen(false);
      setPendingPayload(null);
      setPendingReturnItems([]);
    }
  }, [isOpen]);

  const handleSearch = () => {
    if (!invoiceNumber.trim()) {
      toast({
        title: "Error",
        description: "Please enter an invoice number",
        variant: "destructive",
      });
      return;
    }
    setSearchInvoiceNumber(invoiceNumber.trim());
    refetchSale();
  };

  const calculatedTotalAmount = useMemo(() => {
    if (!saleData) return "0.00";
    const total = Array.from(selectedBatches).reduce((sum, batchId) => {
      const batchQty = parseFloat(batchReturnQuantities[batchId] || "0");
      const batchPrice = parseFloat(batchReturnPrices[batchId] || "0");
      return sum + batchQty * batchPrice;
    }, 0);
    return total.toFixed(2);
  }, [selectedBatches, batchReturnQuantities, batchReturnPrices, saleData]);

  useEffect(() => {
    form.setValue("total_amount", calculatedTotalAmount);
  }, [calculatedTotalAmount, form]);

  const companyFreightSharePreview = useMemo(() => {
    if (freightAmountNum <= 0) return 0;
    if (returnFreightPayer === "company") return freightAmountNum;
    if (returnFreightPayer === "split") return parseFloat(splitCompanyAmt) || 0;
    return 0;
  }, [returnFreightPayer, freightAmountNum, splitCompanyAmt]);

  const returnFreightLossPreview = companyFreightSharePreview;

  const splitMismatch = useMemo(() => {
    if (returnFreightPayer !== "split" || freightAmountNum <= 0) return false;
    const sum = (parseFloat(splitCompanyAmt) || 0) + (parseFloat(splitClientAmt) || 0);
    return Math.abs(sum - freightAmountNum) > 0.01;
  }, [returnFreightPayer, freightAmountNum, splitCompanyAmt, splitClientAmt]);

  const handleBatchToggle = (batchId: string) => {
    const newSelected = new Set(selectedBatches);
    if (newSelected.has(batchId)) {
      newSelected.delete(batchId);
      const newQuantities = { ...batchReturnQuantities };
      delete newQuantities[batchId];
      setBatchReturnQuantities(newQuantities);
      const newPrices = { ...batchReturnPrices };
      delete newPrices[batchId];
      setBatchReturnPrices(newPrices);
    } else {
      newSelected.add(batchId);
      const batch = saleData?.batches.find((b) => b.id === batchId);
      if (batch && !batchReturnPrices[batchId]) {
        setBatchReturnPrices((prev) => ({
          ...prev,
          [batchId]: parseFloat(batch.sale_price || "0").toFixed(2),
        }));
      }
    }
    setSelectedBatches(newSelected);
  };

  const handleBatchQuantityChange = (batchId: string, value: string) => {
    if (value === "" || /^\d*\.?\d*$/.test(value)) {
      setBatchReturnQuantities({ ...batchReturnQuantities, [batchId]: value });
    }
  };

  const handleBatchPriceChange = (batchId: string, value: string) => {
    if (value === "" || /^\d*\.?\d*$/.test(value)) {
      setBatchReturnPrices({ ...batchReturnPrices, [batchId]: value });
    }
  };

  const resetFormState = () => {
    form.reset({
      source_account_id: "",
      account_receivable_id: "",
      date: new Date().toISOString().split("T")[0],
      total_amount: "0.00",
      paid_amount: "0.00",
      description: "",
      mode_of_payment: "cash",
      freight_amount: "0.00",
      freight_source_account_id: null,
    });
    setInvoiceNumber("");
    setSearchInvoiceNumber("");
    setSelectedBatches(new Set());
    setBatchReturnQuantities({});
    setBatchReturnPrices({});
    setSaleData(null);
    setReturnFreightPayer("company");
    setSplitCompanyAmt("0.00");
    setSplitClientAmt("0.00");
    setIsConfirmOpen(false);
    setPendingPayload(null);
    setPendingReturnItems([]);
  };

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiRequest("POST", "/api/transactions/sale-return", data);
    },
    onSuccess: (result: any) => {
      toast({
        title: "Success",
        description: "Sale return created successfully",
      });
      const txn = result?.data || result;

      queryClient.invalidateQueries({ queryKey: ["/api/transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/transactions/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/account-receivables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/batches"] });
      queryClient.invalidateQueries({ queryKey: ["/api/batch-inventory"] });
      queryClient.invalidateQueries({
        queryKey: ["/api/transactions/batches/sale-details"],
      });

      // Company freight share (full or split) debits cash/bank — refresh dashboard
      // Balance even when that query is inactive (refetchType all).
      void queryClient.invalidateQueries({
        queryKey: ["/api/accounts"],
        refetchType: "all",
      });
      void queryClient.invalidateQueries({
        queryKey: ["/api/accounts/stats"],
        refetchType: "all",
      });

      const srcId = txn?.source_account_id || pendingPayload?.source_account_id;
      const freightSrcId =
        txn?.freight_source_account_id || pendingPayload?.freight_source_account_id;
      if (srcId) {
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${srcId}`] });
        queryClient.invalidateQueries({
          queryKey: [`/api/accounts/${srcId}/transactions`],
        });
      }
      if (freightSrcId) {
        queryClient.invalidateQueries({
          queryKey: [`/api/accounts/${freightSrcId}`],
        });
        queryClient.invalidateQueries({
          queryKey: [`/api/accounts/${freightSrcId}/transactions`],
        });
      }

      resetFormState();
      onSuccess?.();
      onClose();
    },
    onError: (error: any) => {
      const detail = error?.message || error?.response || "Failed to create sale return";
      toast({
        title: /insufficient balance/i.test(detail)
          ? "Insufficient account balance"
          : "Error",
        description: detail,
        variant: "destructive",
      });
    },
  });

  const handleClose = () => {
    resetFormState();
    onClose();
  };

  const onSubmit = async (data: any) => {
    if (!saleData) {
      toast({
        title: "Error",
        description: "Please search and select a sale invoice first",
        variant: "destructive",
      });
      return;
    }

    if (selectedBatches.size === 0) {
      toast({
        title: "Error",
        description: "Please select at least one batch to return",
        variant: "destructive",
      });
      return;
    }

    const hasValidQuantity = Array.from(selectedBatches).some((batchId) => {
      return parseFloat(batchReturnQuantities[batchId] || "0") > 0;
    });

    if (!hasValidQuantity) {
      toast({
        title: "Error",
        description: "Please enter return quantity for at least one selected batch",
        variant: "destructive",
      });
      return;
    }

    for (const batchId of Array.from(selectedBatches)) {
      const batch = saleData.batches.find((b) => b.id === batchId);
      if (!batch) continue;

      const returnQty = parseFloat(batchReturnQuantities[batchId] || "0");
      const soldQty = parseFloat(batch.quantity_sold);

      if (returnQty > soldQty) {
        toast({
          title: "Error",
          description: `Return quantity (${returnQty.toFixed(2)}) for batch ${batch.batch_number} cannot exceed sold quantity (${soldQty.toFixed(2)})`,
          variant: "destructive",
        });
        return;
      }

      if (returnQty > 0) {
        const returnPrice = parseFloat(batchReturnPrices[batchId] || "0");
        if (!returnPrice || returnPrice <= 0) {
          toast({
            title: "Error",
            description: `Please enter a valid return price for batch ${batch.batch_number}`,
            variant: "destructive",
          });
          return;
        }
      }
    }

    const freightAmt = parseFloat(data.freight_amount || "0") || 0;
    const companyShare =
      returnFreightPayer === "company"
        ? freightAmt
        : returnFreightPayer === "split"
          ? parseFloat(splitCompanyAmt) || 0
          : 0;
    const clientShare =
      returnFreightPayer === "client"
        ? freightAmt
        : returnFreightPayer === "split"
          ? parseFloat(splitClientAmt) || 0
          : 0;

    if (freightAmt > 0 && returnFreightPayer === "split") {
      if (Math.abs(companyShare + clientShare - freightAmt) > 0.01) {
        toast({
          title: "Error",
          description: "Company + client freight shares must equal the freight amount",
          variant: "destructive",
        });
        return;
      }
    }

    if (freightAmt > 0 && companyShare > 0.005 && !data.freight_source_account_id) {
      toast({
        title: "Error",
        description: "Select the cash/bank account used to pay the company freight share",
        variant: "destructive",
      });
      return;
    }

    const returnItems = Array.from(selectedBatches)
      .map((batchId) => {
        const batch = saleData.batches.find((b) => b.id === batchId);
        if (!batch) return null;
        const batchReturnQty = parseFloat(batchReturnQuantities[batchId] || "0");
        const batchReturnPrice = parseFloat(batchReturnPrices[batchId] || "0");
        if (batchReturnQty <= 0) return null;
        return {
          batch_id: batch.batch_id,
          quantity: batchReturnQty.toFixed(2),
          price_per_unit: batchReturnPrice.toFixed(2),
          total_amount: (batchReturnQty * batchReturnPrice).toFixed(2),
          discount: batch.discount,
          discount_per_unit: batch.discount_per_unit,
          transaction_id: batch.transaction_id,
        };
      })
      .filter(Boolean);

    const saleCompanyId =
      typeof (saleData.transaction as any)?.company_id === "string"
        ? String((saleData.transaction as any).company_id).trim()
        : "";
    if (!saleCompanyId) {
      toast({
        title: "Validation Error",
        description:
          "This sale has no company. Company is required for returns (use a sale created with a company).",
        variant: "destructive",
      });
      return;
    }

    const notesParts = returnItems.map((item: any) => {
      return `Sale return of ${saleData.batches.find((b) => b.batch_id === item.batch_id)?.product_name || "product"} | ${item.quantity} | ${item.price_per_unit}/unit | ${item.total_amount}`;
    });
    const baseNote = notesParts.join("\n");
    let finalNote = data.description ? `${baseNote}\n${data.description}` : baseNote;
    if (freightAmt > 0 && returnFreightPayer === "split") {
      finalNote += `\nReturn freight split — company: ${companyShare.toFixed(2)}, client: ${clientShare.toFixed(2)}`;
    }

    const freightEncoded =
      freightAmt > 0
        ? encodeReturnFreightPayer(
            returnFreightPayer,
            data.freight_source_account_id,
            companyShare
          )
        : { freight_paid: false as const, freight_source_account_id: null as string | null };

    const payload = {
      ...data,
      user_id: user?.id,
      company_id: saleCompanyId,
      description: finalNote,
      freight_amount: freightAmt > 0 ? freightAmt.toFixed(2) : "0.00",
      freight_paid: freightEncoded.freight_paid,
      freight_source_account_id: freightEncoded.freight_source_account_id,
      ...(freightAmt > 0 && returnFreightPayer === "split"
        ? { freight_company_share: companyShare.toFixed(2) }
        : freightAmt > 0 && returnFreightPayer === "company"
          ? { freight_company_share: freightAmt.toFixed(2) }
          : {}),
      returns: returnItems,
    };

    setPendingPayload(payload);
    setPendingReturnItems(returnItems);
    setIsConfirmOpen(true);
  };

  const handleConfirmSaleReturn = () => {
    if (!pendingPayload) return;
    createMutation.mutate(pendingPayload);
  };

  const invoiceNumberDisplay =
    saleData?.transaction.sale_invoice_number ||
    saleData?.transaction.receipt_invoice_number ||
    "—";

  const selectedAccount = useMemo(
    () => accounts.find((acc: any) => acc.id === pendingPayload?.source_account_id),
    [accounts, pendingPayload?.source_account_id]
  );

  const selectedFreightAccount = useMemo(
    () => accounts.find((acc: any) => acc.id === pendingPayload?.freight_source_account_id),
    [accounts, pendingPayload?.freight_source_account_id]
  );

  const selectedCustomer = useMemo(() => {
    if (!pendingPayload?.account_receivable_id || !saleData) return null;
    return {
      id: saleData.transaction.account_receivable_id,
      name: saleData.transaction.customer_name || "—",
      number: saleData.transaction.customer_number || "—",
      city: saleData.transaction.customer_city || "—",
    };
  }, [pendingPayload?.account_receivable_id, saleData]);

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleClose}>
        <DialogContent className="w-[95vw] max-w-4xl max-h-[90vh] overflow-hidden p-0 flex flex-col gap-0">
          <DialogHeader className="px-4 pt-4 pb-2 shrink-0">
            <DialogTitle className="text-base sm:text-lg">Sale Return</DialogTitle>
          </DialogHeader>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="flex flex-col flex-1 min-h-0"
            >
              <div className="flex-1 overflow-y-auto px-4 pb-3 space-y-3">
                {/* Invoice search + date */}
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
                  <div className="space-y-1">
                    <Label className="text-xs">Invoice number *</Label>
                    <div className="flex gap-2">
                      <Input
                        type="text"
                        value={invoiceNumber}
                        onChange={(e) => setInvoiceNumber(e.target.value)}
                        placeholder="Search invoice…"
                        className="h-9"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleSearch();
                          }
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        className="h-9 shrink-0"
                        onClick={handleSearch}
                        disabled={saleLoading}
                      >
                        {saleLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Search className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  </div>
                  <FormField
                    control={form.control}
                    name="date"
                    render={({ field }) => (
                      <FormItem className="space-y-1 sm:w-[160px]">
                        <FormLabel className="text-xs">Date *</FormLabel>
                        <FormControl>
                          <Input type="date" max={today} className="h-9" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Sale summary + customer */}
                {saleData && (
                  <div className="rounded-md border px-3 py-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <span>
                      <span className="text-muted-foreground">Invoice:</span>{" "}
                      <span className="font-medium">{invoiceNumberDisplay}</span>
                    </span>
                    <span>
                      <span className="text-muted-foreground">Customer:</span>{" "}
                      <span className="font-medium">
                        {saleData.transaction.customer_name || "—"}
                        {saleData.transaction.customer_city
                          ? ` · ${saleData.transaction.customer_city}`
                          : ""}
                      </span>
                    </span>
                    <span>
                      <span className="text-muted-foreground">Sale date:</span>{" "}
                      <span className="font-medium">
                        {saleData.transaction.date
                          ? new Date(saleData.transaction.date).toLocaleDateString()
                          : "—"}
                      </span>
                    </span>
                    <span>
                      <span className="text-muted-foreground">Sale total:</span>{" "}
                      <span className="font-medium tabular-nums">
                        {parseFloat(saleData.transaction.total_amount || "0").toFixed(2)}
                      </span>
                    </span>
                  </div>
                )}

                {/* Batches — compact, internal scroll */}
                {saleData && saleData.batches.length > 0 && (
                  <div className="rounded-md border">
                    <div className="px-3 py-1.5 border-b bg-muted/40">
                      <p className="text-xs font-medium">Select batches to return</p>
                    </div>
                    <div className="max-h-[200px] overflow-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="w-8 h-8 px-2" />
                            <TableHead className="h-8 px-2 text-xs">Product</TableHead>
                            <TableHead className="h-8 px-2 text-xs">Batch</TableHead>
                            <TableHead className="h-8 px-2 text-xs text-right">Sold</TableHead>
                            <TableHead className="h-8 px-2 text-xs text-right">Sale</TableHead>
                            <TableHead className="h-8 px-2 text-xs">Qty</TableHead>
                            <TableHead className="h-8 px-2 text-xs">Price</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {saleData.batches.map((batch) => {
                            const selected = selectedBatches.has(batch.id);
                            return (
                              <TableRow
                                key={batch.id}
                                className={cn(
                                  "cursor-pointer",
                                  selected && "bg-muted/60"
                                )}
                                onClick={() => handleBatchToggle(batch.id)}
                              >
                                <TableCell
                                  className="px-2 py-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Checkbox
                                    checked={selected}
                                    onCheckedChange={() => handleBatchToggle(batch.id)}
                                  />
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs">
                                  {batch.product_name}
                                  {batch.product_brand ? ` · ${batch.product_brand}` : ""}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs font-medium">
                                  {batch.batch_number}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs text-right tabular-nums">
                                  {parseFloat(batch.quantity_sold).toFixed(2)}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs text-right tabular-nums">
                                  {parseFloat(batch.sale_price).toFixed(2)}
                                </TableCell>
                                <TableCell
                                  className="px-2 py-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {selected ? (
                                    <Input
                                      type="text"
                                      inputMode="decimal"
                                      value={batchReturnQuantities[batch.id] || ""}
                                      onChange={(e) =>
                                        handleBatchQuantityChange(batch.id, e.target.value)
                                      }
                                      placeholder="0"
                                      className="h-8 w-20"
                                    />
                                  ) : (
                                    <span className="text-muted-foreground text-xs">—</span>
                                  )}
                                </TableCell>
                                <TableCell
                                  className="px-2 py-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {selected ? (
                                    <Input
                                      type="text"
                                      inputMode="decimal"
                                      value={batchReturnPrices[batch.id] || ""}
                                      onChange={(e) =>
                                        handleBatchPriceChange(batch.id, e.target.value)
                                      }
                                      placeholder="0.00"
                                      className="h-8 w-20"
                                    />
                                  ) : (
                                    <span className="text-muted-foreground text-xs">—</span>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}

                {/* Payment + freight */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <FormField
                    control={form.control}
                    name="account_receivable_id"
                    render={() => (
                      <FormItem className="space-y-1 col-span-2 sm:col-span-2">
                        <FormLabel className="text-xs">Customer *</FormLabel>
                        <FormControl>
                          <Input
                            readOnly
                            className="bg-muted h-9"
                            value={saleData?.transaction.customer_name || ""}
                            placeholder="Search invoice first"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="source_account_id"
                    render={({ field }) => (
                      <FormItem className="space-y-1 col-span-2">
                        <FormLabel className="text-xs">Pay refund from *</FormLabel>
                        <Select value={field.value} onValueChange={field.onChange}>
                          <FormControl>
                            <SelectTrigger className="h-9">
                              <SelectValue placeholder="Source account" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {accounts.map((account: any) => (
                              <SelectItem key={account.id} value={account.id}>
                                {account.name} ({account.account_type})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="mode_of_payment"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-xs">Payment mode</FormLabel>
                        <Select value={field.value} onValueChange={field.onChange}>
                          <FormControl>
                            <SelectTrigger className="h-9">
                              <SelectValue placeholder="Mode" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="cash">Cash</SelectItem>
                            <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                            <SelectItem value="cheque">Cheque</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="total_amount"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-xs">Goods total</FormLabel>
                        <FormControl>
                          <Input {...field} readOnly className="bg-muted h-9" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="paid_amount"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-xs">Refund amount</FormLabel>
                        <FormControl>
                          <Input
                            type="text"
                            inputMode="decimal"
                            className="h-9"
                            {...field}
                            placeholder="0.00"
                            onChange={(e) => {
                              const value = e.target.value;
                              if (value === "" || /^-?\d*\.?\d*$/.test(value)) {
                                field.onChange(value);
                              }
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="freight_amount"
                    render={({ field }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-xs">Return freight</FormLabel>
                        <FormControl>
                          <Input
                            type="text"
                            inputMode="decimal"
                            placeholder="0.00"
                            className="h-9"
                            {...field}
                            onChange={(e) => {
                              const value = e.target.value;
                              if (value === "" || /^\d*\.?\d*$/.test(value)) {
                                field.onChange(value);
                              }
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {freightAmountNum > 0 && (
                    <div className="space-y-1">
                      <Label className="text-xs">Freight paid by</Label>
                      <Select
                        value={returnFreightPayer}
                        onValueChange={(v) => {
                          const payer = v as ReturnFreightPayer;
                          setReturnFreightPayer(payer);
                          if (payer === "client") {
                            form.setValue("freight_source_account_id", null);
                          }
                          if (payer === "split") {
                            const half = (freightAmountNum / 2).toFixed(2);
                            const other = (freightAmountNum - parseFloat(half)).toFixed(2);
                            setSplitCompanyAmt(half);
                            setSplitClientAmt(other);
                          }
                        }}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue placeholder="Who pays" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="company">Company</SelectItem>
                          <SelectItem value="client">Client</SelectItem>
                          <SelectItem value="split">Split</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {freightAmountNum > 0 && companyFreightSharePreview > 0.005 && (
                    <FormField
                      control={form.control}
                      name="freight_source_account_id"
                      render={({ field }) => (
                        <FormItem className="space-y-1 col-span-2">
                          <FormLabel className="text-xs">
                            {returnFreightPayer === "split"
                              ? "Pay company share from *"
                              : "Pay freight from *"}
                          </FormLabel>
                          <Select
                            value={field.value || undefined}
                            onValueChange={field.onChange}
                          >
                            <FormControl>
                              <SelectTrigger className="h-9">
                                <SelectValue placeholder="Cash/bank account" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {accounts.map((account: any) => (
                                <SelectItem key={account.id} value={account.id}>
                                  {account.name} ({account.account_type})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                {returnFreightPayer === "split" && freightAmountNum > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Company share</Label>
                      <Input
                        inputMode="decimal"
                        className="h-9"
                        value={splitCompanyAmt}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === "" || /^\d*\.?\d*$/.test(value)) {
                            setSplitCompanyAmt(value);
                            const co = parseFloat(value) || 0;
                            setSplitClientAmt(
                              Math.max(0, freightAmountNum - co).toFixed(2)
                            );
                          }
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Client share</Label>
                      <Input
                        inputMode="decimal"
                        className="h-9"
                        value={splitClientAmt}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === "" || /^\d*\.?\d*$/.test(value)) {
                            setSplitClientAmt(value);
                            const cl = parseFloat(value) || 0;
                            setSplitCompanyAmt(
                              Math.max(0, freightAmountNum - cl).toFixed(2)
                            );
                          }
                        }}
                      />
                    </div>
                    {splitMismatch && (
                      <p className="col-span-2 text-xs text-destructive">
                        Shares must equal freight ({freightAmountNum.toFixed(2)})
                      </p>
                    )}
                  </div>
                )}

                {returnFreightLossPreview > 0 && (
                  <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-900 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span className="font-medium">Company loss:</span>
                    <span>
                      Return freight{" "}
                      <span className="font-semibold tabular-nums">
                        {returnFreightLossPreview.toFixed(2)}
                      </span>
                    </span>
                  </div>
                )}

                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel className="text-xs">Notes</FormLabel>
                      <FormControl>
                        <Textarea
                          {...field}
                          rows={2}
                          className="min-h-[56px] resize-none"
                          placeholder="Optional"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="shrink-0 flex justify-end gap-2 border-t px-4 py-3 bg-background">
                <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    createMutation.isPending || (freightAmountNum > 0 && splitMismatch)
                  }
                >
                  {createMutation.isPending && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Create Sale Return
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Confirmation */}
      <Dialog
        open={isConfirmOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsConfirmOpen(false);
            setPendingPayload(null);
            setPendingReturnItems([]);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-4 gap-3">
          <DialogHeader className="pb-0">
            <DialogTitle className="text-base">Confirm Sale Return</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <p>
                <span className="text-muted-foreground">Invoice:</span>{" "}
                <span className="font-medium">{invoiceNumberDisplay}</span>
              </p>
              <p>
                <span className="text-muted-foreground">Date:</span>{" "}
                <span className="font-medium">
                  {pendingPayload?.date
                    ? new Date(pendingPayload.date).toLocaleDateString("en-PK")
                    : "—"}
                </span>
              </p>
              {selectedCustomer && (
                <p className="col-span-2">
                  <span className="text-muted-foreground">Customer:</span>{" "}
                  <span className="font-medium">
                    {selectedCustomer.name}
                    {selectedCustomer.city && selectedCustomer.city !== "—"
                      ? ` · ${selectedCustomer.city}`
                      : ""}
                  </span>
                </p>
              )}
              <p className="col-span-2">
                <span className="text-muted-foreground">Refund from:</span>{" "}
                <span className="font-medium">
                  {selectedAccount
                    ? `${selectedAccount.name} (${selectedAccount.account_type})`
                    : "—"}
                </span>
              </p>
            </div>

            {pendingReturnItems.length > 0 && (
              <div className="border rounded-md overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted">
                    <tr>
                      <th className="px-2 py-1.5 text-left text-xs">Product</th>
                      <th className="px-2 py-1.5 text-left text-xs">Batch</th>
                      <th className="px-2 py-1.5 text-right text-xs">Qty</th>
                      <th className="px-2 py-1.5 text-right text-xs">Price</th>
                      <th className="px-2 py-1.5 text-right text-xs">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingReturnItems.map((item: any, index: number) => {
                      const batch = saleData?.batches.find(
                        (b) => b.batch_id === item.batch_id
                      );
                      return (
                        <tr key={index} className="border-t">
                          <td className="px-2 py-1.5">{batch?.product_name || "—"}</td>
                          <td className="px-2 py-1.5">{batch?.batch_number || "—"}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {item.quantity}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {item.price_per_unit}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {item.total_amount}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Goods total</p>
                <p className="font-semibold tabular-nums">
                  {pendingPayload?.total_amount || "0.00"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Refund</p>
                <p className="font-semibold tabular-nums">
                  {pendingPayload?.paid_amount || "0.00"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Mode</p>
                <p className="font-semibold">
                  {pendingPayload?.mode_of_payment || "—"}
                </p>
              </div>
              {(parseFloat(pendingPayload?.freight_amount || "0") || 0) > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground">Freight</p>
                  <p className="font-semibold tabular-nums">
                    {pendingPayload?.freight_amount}
                    <span className="ml-1 font-normal text-muted-foreground">
                      (
                      {pendingPayload?.freight_company_share != null &&
                      parseFloat(String(pendingPayload.freight_company_share)) > 0 &&
                      parseFloat(String(pendingPayload.freight_company_share)) <
                        parseFloat(String(pendingPayload.freight_amount)) - 0.005
                        ? "Split"
                        : pendingPayload?.freight_source_account_id
                          ? "Company"
                          : "Client"}
                      )
                    </span>
                  </p>
                  {pendingPayload?.freight_company_share != null && (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Co{" "}
                      {parseFloat(String(pendingPayload.freight_company_share)).toFixed(2)}
                      {" / Cl "}
                      {(
                        parseFloat(String(pendingPayload.freight_amount)) -
                        parseFloat(String(pendingPayload.freight_company_share))
                      ).toFixed(2)}
                    </p>
                  )}
                  {pendingPayload?.freight_source_account_id && (
                    <p className="text-xs text-muted-foreground truncate">
                      from{" "}
                      {selectedFreightAccount
                        ? selectedFreightAccount.name
                        : pendingPayload.freight_source_account_id}
                    </p>
                  )}
                </div>
              )}
            </div>

            {(() => {
              const returnLoss = pendingPayload?.freight_source_account_id
                ? parseFloat(
                    String(
                      pendingPayload?.freight_company_share ??
                        pendingPayload?.freight_amount ??
                        0
                    )
                  ) || 0
                : 0;
              if (returnLoss <= 0) return null;
              return (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-900">
                  <span className="font-medium">Company loss:</span> Return freight{" "}
                  <span className="font-semibold tabular-nums">{returnLoss.toFixed(2)}</span>
                </div>
              );
            })()}

            {pendingPayload?.description && (
              <p className="text-xs text-muted-foreground whitespace-pre-wrap line-clamp-3 bg-muted/60 px-2 py-1.5 rounded">
                {pendingPayload.description}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsConfirmOpen(false);
                  setPendingPayload(null);
                  setPendingReturnItems([]);
                }}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleConfirmSaleReturn}
                disabled={createMutation.isPending}
                className="flex items-center gap-2"
              >
                {createMutation.isPending && (
                  <Loader2 className="w-4 h-4 animate-spin" />
                )}
                Confirm
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

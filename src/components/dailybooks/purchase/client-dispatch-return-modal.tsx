import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Loader2, Search } from "lucide-react";

type BearerMode = "company" | "client" | "vendor" | "split";
type CompanyPay = "bank" | "ap";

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
  purchase_freight_amount?: string | number | null;
  purchase_total_quantity?: string | null;
  outbound_freight_per_unit?: string | null;
}

interface ClientDispatchReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

function moneyInput(raw: string): string {
  let value = raw.replace(/[^0-9.]/g, "");
  const parts = value.split(".");
  if (parts.length > 2) value = `${parts[0]}.${parts.slice(1).join("")}`;
  if (value.length > 1 && value.startsWith("0") && !value.startsWith("0.")) {
    value = value.replace(/^0+/, "");
  }
  return value;
}

function n(v: string | number | null | undefined): number {
  return parseFloat(String(v ?? "0")) || 0;
}

function FreightBearerBlock({
  title,
  hint,
  idPrefix,
  amount,
  onAmountChange,
  bearer,
  onBearerChange,
  companyAmt,
  clientAmt,
  vendorAmt,
  onCompanyAmt,
  onClientAmt,
  onVendorAmt,
  companyPay,
  onCompanyPay,
  sourceAccountId,
  onSourceAccountId,
  accounts,
  /** Return freight: client/vendor shares paid from company bank, recovered on AR/AP */
  advanceSharesNeedBankAccount = false,
}: {
  title: string;
  hint: string;
  idPrefix: string;
  amount: string;
  onAmountChange: (v: string) => void;
  bearer: BearerMode;
  onBearerChange: (v: BearerMode) => void;
  companyAmt: string;
  clientAmt: string;
  vendorAmt: string;
  onCompanyAmt: (v: string) => void;
  onClientAmt: (v: string) => void;
  onVendorAmt: (v: string) => void;
  companyPay: CompanyPay;
  onCompanyPay: (v: CompanyPay) => void;
  sourceAccountId: string;
  onSourceAccountId: (v: string) => void;
  accounts: any[];
  advanceSharesNeedBankAccount?: boolean;
}) {
  const total = n(amount);
  const companyShare =
    bearer === "company" ? total : bearer === "split" ? n(companyAmt) : 0;
  const clientShare =
    bearer === "client" ? total : bearer === "split" ? n(clientAmt) : 0;
  const vendorShare =
    bearer === "vendor" ? total : bearer === "split" ? n(vendorAmt) : 0;
  const splitSum = n(companyAmt) + n(clientAmt) + n(vendorAmt);
  const splitMismatch = bearer === "split" && total > 0 && Math.abs(splitSum - total) > 0.01;
  const needsAdvanceAccount =
    advanceSharesNeedBankAccount && (clientShare > 0 || vendorShare > 0);
  const showPayFromAccount =
    (companyShare > 0 && companyPay === "bank") || needsAdvanceAccount;

  return (
    <div className="rounded-md border p-2 space-y-2 h-full">
      <div>
        <p className="text-sm font-medium leading-none">{title}</p>
        <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{hint}</p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-0.5">
          <Label className="text-xs">Amount</Label>
          <Input
            className="h-8"
            inputMode="decimal"
            value={amount}
            onChange={(e) => onAmountChange(moneyInput(e.target.value))}
          />
        </div>
        <div className="space-y-0.5">
          <Label className="text-xs">Who pays</Label>
          <Select value={bearer} onValueChange={(v) => onBearerChange(v as BearerMode)}>
            <SelectTrigger className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="company">Company</SelectItem>
              <SelectItem value="client">Client</SelectItem>
              <SelectItem value="vendor">Vendor</SelectItem>
              <SelectItem value="split">Split</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {bearer === "split" && (
        <div className="space-y-1">
          <div className="grid grid-cols-3 gap-1.5">
            <div className="space-y-0.5">
              <Label className="text-xs">Company</Label>
              <Input
                className="h-8"
                inputMode="decimal"
                value={companyAmt}
                onChange={(e) => onCompanyAmt(moneyInput(e.target.value))}
              />
            </div>
            <div className="space-y-0.5">
              <Label className="text-xs">Client</Label>
              <Input
                className="h-8"
                inputMode="decimal"
                value={clientAmt}
                onChange={(e) => onClientAmt(moneyInput(e.target.value))}
              />
            </div>
            <div className="space-y-0.5">
              <Label className="text-xs">Vendor</Label>
              <Input
                className="h-8"
                inputMode="decimal"
                value={vendorAmt}
                onChange={(e) => onVendorAmt(moneyInput(e.target.value))}
              />
            </div>
          </div>
          <p
            className={`text-[11px] leading-none ${
              splitMismatch ? "text-destructive" : "text-muted-foreground"
            }`}
          >
            {splitMismatch
              ? `Shares ${splitSum.toFixed(2)} must equal ${total.toFixed(2)}`
              : "Shares must equal amount"}
          </p>
        </div>
      )}

      {companyShare > 0 && (
        <div className="space-y-0.5">
          <Label className="text-xs">Pay company share from</Label>
          <RadioGroup
            value={companyPay}
            onValueChange={(v) => onCompanyPay(v as CompanyPay)}
            className="flex flex-wrap gap-3 pt-1"
          >
            <div className="flex items-center gap-1.5">
              <RadioGroupItem value="bank" id={`${idPrefix}-bank`} />
              <Label htmlFor={`${idPrefix}-bank`} className="text-xs font-normal cursor-pointer">
                Bank / Cash
              </Label>
            </div>
            <div className="flex items-center gap-1.5">
              <RadioGroupItem value="ap" id={`${idPrefix}-ap`} />
              <Label htmlFor={`${idPrefix}-ap`} className="text-xs font-normal cursor-pointer">
                Vendor bill
              </Label>
            </div>
          </RadioGroup>
        </div>
      )}

      {needsAdvanceAccount && (
        <p className="text-[11px] text-muted-foreground leading-snug">
          Client/vendor shares are paid from company account now and recovered on AR (client) or
          AP (vendor) later.
        </p>
      )}

      {showPayFromAccount && (
        <div className="space-y-0.5">
          <Label className="text-xs">
            {needsAdvanceAccount && !(companyShare > 0 && companyPay === "bank")
              ? "Pay client/vendor share from"
              : companyShare > 0 && needsAdvanceAccount
                ? "Pay company + advances from"
                : "Pay from"}
          </Label>
          <Select value={sourceAccountId} onValueChange={onSourceAccountId}>
            <SelectTrigger className="h-8">
              <SelectValue placeholder="Select account" />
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
  );
}

function resolveSplit(
  bearer: BearerMode,
  amount: number,
  companyAmt: string,
  clientAmt: string,
  vendorAmt: string
) {
  if (bearer === "company") return { company: amount, client: 0, vendor: 0 };
  if (bearer === "client") return { company: 0, client: amount, vendor: 0 };
  if (bearer === "vendor") return { company: 0, client: 0, vendor: amount };
  return { company: n(companyAmt), client: n(clientAmt), vendor: n(vendorAmt) };
}

export function ClientDispatchReturnModal({
  isOpen,
  onClose,
  onSuccess,
}: ClientDispatchReturnModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [searchInvoiceNumber, setSearchInvoiceNumber] = useState("");
  const [clientId, setClientId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [description, setDescription] = useState("");
  const [modeOfPayment, setModeOfPayment] = useState("cash");

  const [selectedSold, setSelectedSold] = useState<Set<string>>(new Set());
  const [soldQty, setSoldQty] = useState<Record<string, string>>({});
  const [clientRate, setClientRate] = useState<Record<string, string>>({});
  const [vendorRate, setVendorRate] = useState<Record<string, string>>({});

  const [sourceAccountId, setSourceAccountId] = useState("");
  const [salePaidAmount, setSalePaidAmount] = useState("0.00");
  const [destAccountId, setDestAccountId] = useState("");
  const [purchasePaidAmount, setPurchasePaidAmount] = useState("0.00");

  const [outboundAmount, setOutboundAmount] = useState("0.00");
  const [outboundBearer, setOutboundBearer] = useState<BearerMode>("company");
  const [outboundCo, setOutboundCo] = useState("0.00");
  const [outboundCl, setOutboundCl] = useState("0.00");
  const [outboundVe, setOutboundVe] = useState("0.00");
  const [outboundPay, setOutboundPay] = useState<CompanyPay>("bank");
  const [outboundSource, setOutboundSource] = useState("");

  const [returnAmount, setReturnAmount] = useState("0.00");
  const [returnBearer, setReturnBearer] = useState<BearerMode>("company");
  const [returnCo, setReturnCo] = useState("0.00");
  const [returnCl, setReturnCl] = useState("0.00");
  const [returnVe, setReturnVe] = useState("0.00");
  const [returnPay, setReturnPay] = useState<CompanyPay>("bank");
  const [returnSource, setReturnSource] = useState("");

  const { data: accountsResponse } = useQuery({
    queryKey: ["/api/accounts"],
    queryFn: () => apiRequest("GET", "/api/accounts"),
    enabled: isOpen,
  });
  const accounts = accountsResponse?.data || [];

  const {
    data: returnableResponse,
    isLoading: returnableLoading,
    isError: returnableError,
    error: returnableErr,
  } = useQuery({
    queryKey: [
      "/api/transactions/client-dispatch-returnable",
      "invoice",
      searchInvoiceNumber,
    ],
    queryFn: () =>
      apiRequest(
        "GET",
        `/api/transactions/client-dispatch-returnable?sale_invoice_number=${encodeURIComponent(
          searchInvoiceNumber
        )}`
      ),
    enabled: isOpen && !!searchInvoiceNumber,
    retry: false,
  });

  const soldLines: SoldLine[] = returnableResponse?.data?.sold || [];
  const saleSummary = returnableResponse?.data?.sale || null;

  useEffect(() => {
    if (!isOpen) {
      setInvoiceNumber("");
      setSearchInvoiceNumber("");
      setClientId("");
      setDate(new Date().toISOString().split("T")[0]);
      setDescription("");
      setModeOfPayment("cash");
      setSelectedSold(new Set());
      setSoldQty({});
      setClientRate({});
      setVendorRate({});
      setSourceAccountId("");
      setSalePaidAmount("0.00");
      setDestAccountId("");
      setPurchasePaidAmount("0.00");
      setOutboundAmount("0.00");
      setOutboundBearer("company");
      setOutboundCo("0.00");
      setOutboundCl("0.00");
      setOutboundVe("0.00");
      setOutboundPay("bank");
      setOutboundSource("");
      setReturnAmount("0.00");
      setReturnBearer("company");
      setReturnCo("0.00");
      setReturnCl("0.00");
      setReturnVe("0.00");
      setReturnPay("bank");
      setReturnSource("");
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedSold(new Set());
    setSoldQty({});
    setClientRate({});
    setVendorRate({});
    setOutboundAmount("0.00");
    setClientId("");
  }, [searchInvoiceNumber]);

  // After invoice loads: bind client + auto-select all returnable lines
  useEffect(() => {
    if (!returnableResponse?.data) return;
    const arId =
      returnableResponse.data.account_receivable_id ||
      returnableResponse.data.sale?.account_receivable_id ||
      "";
    if (arId) setClientId(arId);

    const lines: SoldLine[] = returnableResponse.data.sold || [];
    if (lines.length === 0) return;
    setSelectedSold(new Set(lines.map((l) => l.id)));
  }, [returnableResponse]);

  useEffect(() => {
    if (!returnableError || !searchInvoiceNumber) return;
    toast({
      title: "Invoice not found",
      description:
        (returnableErr as any)?.message ||
        "No dispatch sale found with this invoice number",
      variant: "destructive",
    });
  }, [returnableError, returnableErr, searchInvoiceNumber, toast]);

  const handleSearchInvoice = () => {
    const q = invoiceNumber.trim();
    if (!q) {
      toast({
        title: "Invoice required",
        description: "Enter a dispatch sale invoice number",
        variant: "destructive",
      });
      return;
    }
    setSearchInvoiceNumber(q);
  };

  // Prefill rates when selecting a sold line
  useEffect(() => {
    for (const id of selectedSold) {
      const line = soldLines.find((l) => l.id === id);
      if (!line) continue;
      setClientRate((prev) =>
        prev[id] != null && prev[id] !== ""
          ? prev
          : { ...prev, [id]: n(line.sale_price).toFixed(2) }
      );
      const cost = n(line.purchase_price_per_unit || line.purchase_price);
      setVendorRate((prev) =>
        prev[id] != null && prev[id] !== ""
          ? prev
          : { ...prev, [id]: cost.toFixed(2) }
      );
      setSoldQty((prev) =>
        prev[id] != null && prev[id] !== ""
          ? prev
          : { ...prev, [id]: n(line.quantity_returnable).toFixed(2) }
      );
    }
  }, [selectedSold, soldLines]);

  // Default outbound freight from proportional purchase freight
  useEffect(() => {
    let suggested = 0;
    for (const id of selectedSold) {
      const line = soldLines.find((l) => l.id === id);
      if (!line) continue;
      const qty = n(soldQty[id] || line.quantity_returnable);
      const perUnit = n(line.outbound_freight_per_unit);
      if (perUnit > 0) {
        suggested += perUnit * qty;
      } else {
        const frt = n(line.purchase_freight_amount);
        const purchaseQty = n(line.purchase_total_quantity);
        if (frt > 0 && purchaseQty > 0) suggested += (frt / purchaseQty) * qty;
      }
    }
    setOutboundAmount(suggested > 0 ? suggested.toFixed(2) : "0.00");
  }, [selectedSold, soldQty, soldLines]);

  const clientGoods = useMemo(() => {
    let total = 0;
    for (const id of selectedSold) {
      const qty = n(soldQty[id]);
      const rate = n(clientRate[id]);
      total += qty * rate;
    }
    return total;
  }, [selectedSold, soldQty, clientRate]);

  const vendorGoods = useMemo(() => {
    let total = 0;
    for (const id of selectedSold) {
      const qty = n(soldQty[id]);
      const rate = n(vendorRate[id]);
      total += qty * rate;
    }
    return total;
  }, [selectedSold, soldQty, vendorRate]);

  const outboundSplit = useMemo(
    () => resolveSplit(outboundBearer, n(outboundAmount), outboundCo, outboundCl, outboundVe),
    [outboundBearer, outboundAmount, outboundCo, outboundCl, outboundVe]
  );
  const returnSplit = useMemo(
    () => resolveSplit(returnBearer, n(returnAmount), returnCo, returnCl, returnVe),
    [returnBearer, returnAmount, returnCo, returnCl, returnVe]
  );

  const companyLossPreview = outboundSplit.company + returnSplit.company;

  const mutation = useMutation({
    mutationFn: async (payload: any) =>
      apiRequest("POST", "/api/transactions/client-dispatch-return", payload),
    onSuccess: () => {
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
      toast({ title: "Return posted" });
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      toast({
        title: "Error",
        description: err?.message || "Failed to post return",
        variant: "destructive",
      });
    },
  });

  const toggleSold = (id: string, checked: boolean) => {
    setSelectedSold((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleSubmit = () => {
    if (!searchInvoiceNumber || !clientId) {
      toast({
        title: "Error",
        description: "Search a dispatch sale invoice first",
        variant: "destructive",
      });
      return;
    }
    if (selectedSold.size === 0) {
      toast({ title: "Error", description: "Select sold lines", variant: "destructive" });
      return;
    }

    const saleReturns: any[] = [];
    const purchaseReturns: any[] = [];
    for (const id of selectedSold) {
      const line = soldLines.find((l) => l.id === id);
      if (!line) continue;
      const qty = n(soldQty[id]);
      const cRate = n(clientRate[id]);
      const vRate = n(vendorRate[id]);
      if (!(qty > 0)) {
        toast({ title: "Error", description: "Enter return qty", variant: "destructive" });
        return;
      }
      if (qty > n(line.quantity_returnable) + 0.0001) {
        toast({
          title: "Error",
          description: `Qty exceeds returnable for ${line.product_name}`,
          variant: "destructive",
        });
        return;
      }
      saleReturns.push({
        batch_id: line.batch_id,
        quantity: qty.toFixed(2),
        price_per_unit: cRate.toFixed(2),
        total_amount: (qty * cRate).toFixed(2),
        transaction_id: line.sale_transaction_id,
      });
      purchaseReturns.push({
        batch_id: line.batch_id,
        quantity: qty.toFixed(2),
        price_per_unit: vRate.toFixed(2),
        total_amount: (qty * vRate).toFixed(2),
      });
    }

    if (n(salePaidAmount) > 0 && !sourceAccountId) {
      toast({ title: "Error", description: "Select refund account", variant: "destructive" });
      return;
    }
    if (n(purchasePaidAmount) > 0 && !destAccountId) {
      toast({
        title: "Error",
        description: "Select vendor cash account",
        variant: "destructive",
      });
      return;
    }
    const fallbackAccountId = destAccountId || sourceAccountId || accounts[0]?.id;
    if (!fallbackAccountId) {
      toast({ title: "Error", description: "No cash/bank account available", variant: "destructive" });
      return;
    }

    const outAmt = n(outboundAmount);
    if (outAmt > 0) {
      const sum = outboundSplit.company + outboundSplit.client + outboundSplit.vendor;
      if (Math.abs(sum - outAmt) > 0.02) {
        toast({
          title: "Error",
          description: "Outbound split must equal outbound freight",
          variant: "destructive",
        });
        return;
      }
      if (outboundSplit.company > 0 && outboundPay === "bank" && !outboundSource) {
        toast({
          title: "Error",
          description: "Select account for outbound company share",
          variant: "destructive",
        });
        return;
      }
    }

    const retAmt = n(returnAmount);
    if (retAmt > 0) {
      const sum = returnSplit.company + returnSplit.client + returnSplit.vendor;
      if (Math.abs(sum - retAmt) > 0.02) {
        toast({
          title: "Error",
          description: "Return freight split must equal return freight",
          variant: "destructive",
        });
        return;
      }
      if (returnSplit.company > 0 && returnPay === "bank" && !returnSource) {
        toast({
          title: "Error",
          description: "Select account for return company share",
          variant: "destructive",
        });
        return;
      }
      if ((returnSplit.client > 0 || returnSplit.vendor > 0) && !returnSource) {
        toast({
          title: "Error",
          description:
            "Select account for return client/vendor share (paid from company, recovered on AR/AP)",
          variant: "destructive",
        });
        return;
      }
    }

    const dispatchCompanyId =
      typeof saleSummary?.company_id === "string"
        ? String(saleSummary.company_id).trim()
        : "";
    if (!dispatchCompanyId) {
      toast({
        title: "Error",
        description:
          "This dispatch sale has no company. Company is required for returns.",
        variant: "destructive",
      });
      return;
    }

    mutation.mutate({
      account_receivable_id: clientId,
      company_id: dispatchCompanyId,
      date,
      destination: "vendor",
      description: description || undefined,
      user_id: user?.id || undefined,
      mode_of_payment: modeOfPayment,
      sale_return: {
        source_account_id: sourceAccountId || fallbackAccountId,
        paid_amount: salePaidAmount || "0.00",
        total_amount: clientGoods.toFixed(2),
        mode_of_payment: modeOfPayment,
        company_id: dispatchCompanyId,
        returns: saleReturns,
      },
      purchase_return: {
        destination_account_id: destAccountId || fallbackAccountId,
        paid_amount: purchasePaidAmount || "0.00",
        total_amount: vendorGoods.toFixed(2),
        mode_of_payment: modeOfPayment,
        company_id: dispatchCompanyId,
        returns: purchaseReturns,
      },
      outbound_freight:
        outAmt > 0
          ? {
              amount: outAmt.toFixed(2),
              company: outboundSplit.company.toFixed(2),
              client: outboundSplit.client.toFixed(2),
              vendor: outboundSplit.vendor.toFixed(2),
              company_pay: outboundPay,
              source_account_id: outboundPay === "bank" ? outboundSource || null : null,
            }
          : null,
      return_freight:
        retAmt > 0
          ? {
              amount: retAmt.toFixed(2),
              company: returnSplit.company.toFixed(2),
              client: returnSplit.client.toFixed(2),
              vendor: returnSplit.vendor.toFixed(2),
              company_pay: returnPay,
              source_account_id:
                returnPay === "bank" ||
                returnSplit.client > 0 ||
                returnSplit.vendor > 0
                  ? returnSource || null
                  : null,
            }
          : null,
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto gap-3 p-4 sm:p-5">
        <DialogHeader className="space-y-1 pb-0">
          <DialogTitle>Return to vendor</DialogTitle>
          <DialogDescription>
            Look up the dispatch sale by invoice, return those lines to the vendor, and settle freight.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* 1. Header — invoice search (same pattern as simple sale return) */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
            <div className="space-y-0.5">
              <Label className="text-xs">Sale invoice number *</Label>
              <div className="flex gap-2">
                <Input
                  className="h-8"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="Search dispatch invoice…"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSearchInvoice();
                    }
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-8 shrink-0"
                  onClick={handleSearchInvoice}
                  disabled={returnableLoading}
                >
                  {returnableLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
            <div className="space-y-0.5 sm:w-[160px]">
              <Label className="text-xs">Date</Label>
              <Input
                className="h-8"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          {saleSummary && (
            <div className="rounded-md border px-3 py-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <span>
                <span className="text-muted-foreground">Invoice:</span>{" "}
                <span className="font-medium">
                  {saleSummary.sale_invoice_number || searchInvoiceNumber}
                </span>
              </span>
              <span>
                <span className="text-muted-foreground">Client:</span>{" "}
                <span className="font-medium">
                  {saleSummary.customer_name || "—"}
                  {saleSummary.customer_city
                    ? ` · ${saleSummary.customer_city}`
                    : ""}
                </span>
              </span>
              <span>
                <span className="text-muted-foreground">Sale date:</span>{" "}
                <span className="font-medium">
                  {saleSummary.date
                    ? new Date(saleSummary.date).toLocaleDateString()
                    : "—"}
                </span>
              </span>
              {saleSummary.total_amount != null && (
                <span>
                  <span className="text-muted-foreground">Sale total:</span>{" "}
                  <span className="font-medium tabular-nums">
                    {n(saleSummary.total_amount).toFixed(2)}
                  </span>
                </span>
              )}
            </div>
          )}

          {/* 2. Goods */}
          <div className="space-y-1.5">
            <div>
              <Label className="text-sm">Goods to return</Label>
              <p className="text-[11px] text-muted-foreground leading-snug">
                Client rate = credit to client. Vendor rate = debit from vendor.
              </p>
            </div>
            {!searchInvoiceNumber ? (
              <p className="text-sm text-muted-foreground">
                Search a sale invoice to load returnable lines
              </p>
            ) : returnableLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : returnableError ? (
              <p className="text-sm text-destructive">
                No dispatch sale found for this invoice
              </p>
            ) : soldLines.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing left to return on this invoice
              </p>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-8 h-8 px-2" />
                      <TableHead className="h-8 px-2 text-xs">Product</TableHead>
                      <TableHead className="h-8 px-2 text-xs">Available</TableHead>
                      <TableHead className="h-8 px-2 text-xs">Qty</TableHead>
                      <TableHead className="h-8 px-2 text-xs">Client rate</TableHead>
                      <TableHead className="h-8 px-2 text-xs">Vendor rate</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {soldLines.map((line) => {
                      const checked = selectedSold.has(line.id);
                      return (
                        <TableRow key={line.id}>
                          <TableCell className="py-1.5 px-2">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(c) => toggleSold(line.id, !!c)}
                            />
                          </TableCell>
                          <TableCell className="py-1.5 px-2">
                            <div className="font-medium text-sm leading-tight">
                              {line.product_name}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {line.batch_number}
                              {line.sale_invoice_number ? ` · ${line.sale_invoice_number}` : ""}
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 px-2 text-sm tabular-nums">
                            {n(line.quantity_returnable).toFixed(2)}
                          </TableCell>
                          <TableCell className="py-1.5 px-2">
                            <Input
                              className="w-20 h-8"
                              disabled={!checked}
                              value={soldQty[line.id] || ""}
                              onChange={(e) =>
                                setSoldQty((p) => ({
                                  ...p,
                                  [line.id]: moneyInput(e.target.value),
                                }))
                              }
                            />
                          </TableCell>
                          <TableCell className="py-1.5 px-2">
                            <Input
                              className="w-20 h-8"
                              disabled={!checked}
                              value={clientRate[line.id] || ""}
                              onChange={(e) =>
                                setClientRate((p) => ({
                                  ...p,
                                  [line.id]: moneyInput(e.target.value),
                                }))
                              }
                            />
                          </TableCell>
                          <TableCell className="py-1.5 px-2">
                            <Input
                              className="w-20 h-8"
                              disabled={!checked}
                              value={vendorRate[line.id] || ""}
                              onChange={(e) =>
                                setVendorRate((p) => ({
                                  ...p,
                                  [line.id]: moneyInput(e.target.value),
                                }))
                              }
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {/* 3. Money */}
          <div className="space-y-1.5">
            <Label className="text-sm">Money</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="rounded-md border p-2 space-y-1.5">
                <div>
                  <p className="text-xs font-medium">Client refund</p>
                  <p className="text-[11px] text-muted-foreground">Cash you pay the client</p>
                </div>
                <Input
                  className="h-8"
                  value={salePaidAmount}
                  onChange={(e) => setSalePaidAmount(moneyInput(e.target.value))}
                  placeholder="0.00"
                />
                {n(salePaidAmount) > 0 && (
                  <div className="space-y-0.5">
                    <Label className="text-xs">Pay from</Label>
                    <Select value={sourceAccountId} onValueChange={setSourceAccountId}>
                      <SelectTrigger className="h-8">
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
                )}
              </div>

              <div className="rounded-md border p-2 space-y-1.5">
                <div>
                  <p className="text-xs font-medium">From vendor</p>
                  <p className="text-[11px] text-muted-foreground">Cash vendor pays you</p>
                </div>
                <Input
                  className="h-8"
                  value={purchasePaidAmount}
                  onChange={(e) => setPurchasePaidAmount(moneyInput(e.target.value))}
                  placeholder="0.00"
                />
                {n(purchasePaidAmount) > 0 && (
                  <div className="space-y-0.5">
                    <Label className="text-xs">Receive into</Label>
                    <Select value={destAccountId} onValueChange={setDestAccountId}>
                      <SelectTrigger className="h-8">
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
                )}
              </div>
            </div>
            {(n(salePaidAmount) > 0 || n(purchasePaidAmount) > 0) && (
              <div className="space-y-0.5 max-w-xs">
                <Label className="text-xs">Payment mode</Label>
                <Select value={modeOfPayment} onValueChange={setModeOfPayment}>
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                    <SelectItem value="check">Check</SelectItem>
                    <SelectItem value="pay_order">Pay order</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {/* 4. Freight — side by side */}
          <div className="space-y-1.5">
            <Label className="text-sm">Freight</Label>
            {(outboundBearer === "client" ||
              (outboundBearer === "split" && outboundSplit.client > 0)) && (
              <div className="rounded-md border border-amber-200 bg-amber-50/80 dark:bg-amber-950/20 dark:border-amber-900 px-3 py-2 text-xs text-amber-900 dark:text-amber-100 leading-snug">
                Client freight share on return settles against vendor AP (outbound was
                billed to the client — they have not necessarily paid it yet).
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <FreightBearerBlock
                title="Outbound freight"
                hint="Original trip freight to settle on this return (pro-rata)"
                idPrefix="outbound"
                amount={outboundAmount}
                onAmountChange={setOutboundAmount}
                bearer={outboundBearer}
                onBearerChange={setOutboundBearer}
                companyAmt={outboundCo}
                clientAmt={outboundCl}
                vendorAmt={outboundVe}
                onCompanyAmt={setOutboundCo}
                onClientAmt={setOutboundCl}
                onVendorAmt={setOutboundVe}
                companyPay={outboundPay}
                onCompanyPay={setOutboundPay}
                sourceAccountId={outboundSource}
                onSourceAccountId={setOutboundSource}
                accounts={accounts}
              />
              <FreightBearerBlock
                title="Return freight"
                hint="Freight to send goods back. Client/vendor shares = paid from company account, recovered on AR/AP."
                idPrefix="return"
                amount={returnAmount}
                onAmountChange={setReturnAmount}
                bearer={returnBearer}
                onBearerChange={setReturnBearer}
                companyAmt={returnCo}
                clientAmt={returnCl}
                vendorAmt={returnVe}
                onCompanyAmt={setReturnCo}
                onClientAmt={setReturnCl}
                onVendorAmt={setReturnVe}
                companyPay={returnPay}
                onCompanyPay={setReturnPay}
                sourceAccountId={returnSource}
                onSourceAccountId={setReturnSource}
                accounts={accounts}
                advanceSharesNeedBankAccount
              />
            </div>
          </div>

          {/* 5. Summary */}
          <div className="text-xs rounded-md bg-muted/50 px-2.5 py-1.5 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
            <span>Client goods {clientGoods.toFixed(2)}</span>
            <span>Vendor goods {vendorGoods.toFixed(2)}</span>
            <span>Outbound freight {n(outboundAmount).toFixed(2)}</span>
            <span>Return freight {n(returnAmount).toFixed(2)}</span>
            <span className="font-medium">
              Company freight share {companyLossPreview.toFixed(2)}
            </span>
          </div>

          <div className="space-y-0.5">
            <Label className="text-xs">Notes</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={1}
              className="min-h-8 py-1.5"
              placeholder="Optional"
            />
          </div>

          <div className="flex justify-end gap-2 pt-0">
            <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={mutation.isPending || !clientId}>
              {mutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Post return
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

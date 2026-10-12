import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Printer } from "lucide-react";
import { apiRequest, getApiUrl } from "@/lib/queryClient";

interface PaymentTransaction {
  id: string;
  type: string;
  account_payable_id: string;
  account_receivable_id?: string | null;
  source_account_id?: string | null;
  total_amount: string | number;
  paid_amount?: string | number;
  remaining_payment?: string | number;
  description?: string | null;
  mode_of_payment?: string | null;
  date: string;
  payment_invoice_number?: string | null;
  created_at: string;
  updated_at: string;
  accountPayable?: {
    id: string;
    ap_id?: string | null;
    name: string;
    number?: string;
    city?: string;
    address?: string;
  } | null;
  account_payable?: {
    id: string;
    ap_id?: string | null;
    name: string;
    number?: string;
    city?: string;
    address?: string;
  } | null;
  accountReceivable?: {
    id: string;
    ar_id?: string | null;
    name: string;
    number?: string;
    city?: string;
    address?: string;
  } | null;
  account_receivable?: {
    id: string;
    ar_id?: string | null;
    name: string;
    number?: string;
    city?: string;
    address?: string;
  } | null;
  payable?: {
    id: string;
    total_amount: string | number;
    paid_amount: string | number;
    remaining_payment: string | number;
  } | null;
  source_account?: {
    id: string;
    name: string;
    account_type?: string | null;
    account_number?: string | null;
  } | null;
}

interface PaymentInvoiceViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  paymentId: string | null;
  onPrint: (payment: PaymentTransaction) => void;
}

function typeLabel(type?: string | null) {
  if (type === "advance_purchase_payment") return "Advance Payment";
  if (type === "pay_able") return "Payment";
  if (type === "pay_able_client") return "Client Payment";
  return type ? type.replace(/_/g, " ") : "Payment";
}

export function PaymentInvoiceViewModal({
  isOpen,
  onClose,
  paymentId,
  onPrint,
}: PaymentInvoiceViewModalProps) {
  const { data: paymentResponse, isLoading } = useQuery({
    queryKey: ["/api/transactions", paymentId, "payment-view"],
    queryFn: async () => {
      if (!paymentId) return null;
      const response = await apiRequest("GET", `/api/transactions/${paymentId}/relations`);
      const tx = response?.data;
      if (!tx) return response;

      // Enrich vendor with AP ID / address when available
      if (tx.account_payable_id) {
        try {
          const apRes = await fetch(
            getApiUrl(`/api/account-payables/${tx.account_payable_id}`),
            { credentials: "include" }
          );
          if (apRes.ok) {
            const apData = await apRes.json();
            if (apData?.data) {
              tx.accountPayable = {
                ...(tx.accountPayable || {}),
                id: apData.data.id,
                ap_id: apData.data.ap_id || null,
                name: apData.data.name,
                number: apData.data.number || null,
                city: apData.data.city || null,
                address: apData.data.address || null,
              };
            }
          }
        } catch {
          // keep relation payload as-is
        }
      }
      return { ...response, data: tx };
    },
    enabled: !!paymentId && isOpen,
  });

  const payment: PaymentTransaction | null = paymentResponse?.data || null;

  const formatCurrency = (amount: string | number | null | undefined) => {
    if (amount === null || amount === undefined || amount === "") return "₨0";
    const numAmount = typeof amount === "string" ? parseFloat(amount) : amount;
    return new Intl.NumberFormat("en-PK", {
      style: "currency",
      currency: "PKR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(numAmount || 0);
  };

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return "—";
    return new Date(date).toLocaleDateString("en-PK", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const getModeOfPaymentLabel = (mode: string | null | undefined) => {
    if (!mode) return null;
    const modeMap: Record<string, string> = {
      check: "Check",
      cash: "Cash",
      bank_transfer: "Bank Transfer",
      pay_order: "Pay Order",
    };
    return (
      modeMap[mode] ||
      mode.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())
    );
  };

  const getPaymentTypeHeading = (type: string | null) => {
    if (type === "advance_purchase_payment") return "Advance Payment";
    return "Payment";
  };

  const getPaymentTypeInvoiceHeading = (type: string | null) => {
    if (type === "advance_purchase_payment") return "Advance Payment Invoice";
    return "Payment Invoice";
  };

  if (!isOpen || !paymentId) return null;

  const vendor = payment?.accountPayable || payment?.account_payable || null;
  const receivable =
    payment?.accountReceivable || payment?.account_receivable || null;
  const paymentMode = getModeOfPaymentLabel(payment?.mode_of_payment);
  const isAdvance = payment?.type === "advance_purchase_payment";
  const paidAmount =
    typeof payment?.paid_amount === "string"
      ? parseFloat(payment.paid_amount)
      : payment?.paid_amount ?? (isAdvance ? Number(payment?.total_amount || 0) : 0);
  const pendingBalance = Number(payment?.total_amount ?? 0) || 0;
  const remaining =
    typeof payment?.remaining_payment === "string"
      ? parseFloat(payment.remaining_payment)
      : payment?.remaining_payment ?? 0;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto p-0 bg-stone-100/80">
        <DialogHeader className="px-4 sm:px-5 pt-4 pb-3 border-b bg-white sticky top-0 z-10">
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="text-base sm:text-lg">
              {payment
                ? `${getPaymentTypeHeading(payment.type)} Invoice`
                : "Payment Invoice"}
            </DialogTitle>
            {payment && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onPrint(payment)}
                className="flex items-center gap-2 mr-6"
              >
                <Printer className="h-4 w-4" />
                Print
              </Button>
            )}
          </div>
        </DialogHeader>

        {isLoading ? (
          <div className="p-6 space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : payment ? (
          <div className="p-3 sm:p-5">
            <div className="mx-auto max-w-[720px] bg-[#fffcf7] text-stone-900 shadow-md border border-stone-300/80 px-4 sm:px-8 py-5 sm:py-7">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 border-b-2 border-stone-800 pb-3 mb-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-wide uppercase">
                    {getPaymentTypeInvoiceHeading(payment.type)}
                  </h1>
                  <p className="text-xs sm:text-sm text-stone-600 mt-1 font-mono">
                    #
                    {payment.payment_invoice_number ||
                      payment.id.substring(0, 8).toUpperCase()}
                  </p>
                </div>
                <div className="flex flex-col items-start sm:items-end gap-1.5">
                  <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                    Paid
                  </Badge>
                  <div className="text-xs sm:text-sm text-stone-700 space-y-0.5 sm:text-right">
                    <div>
                      <span className="text-stone-500">Date </span>
                      <span className="font-medium">{formatDate(payment.date)}</span>
                    </div>
                    {paymentMode && (
                      <div>
                        <span className="text-stone-500">Payment </span>
                        <span className="font-medium">{paymentMode}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-stone-500">Type </span>
                      <span className="font-medium">{typeLabel(payment.type)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-8 mb-5 text-sm">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-stone-500 mb-1.5">
                    Pay To
                  </p>
                  <p className="font-semibold text-base leading-snug">
                    {vendor?.name || "Unknown Vendor"}
                  </p>
                  {vendor?.number && (
                    <p className="text-stone-700 mt-1">Ph: {vendor.number}</p>
                  )}
                  {vendor?.city && <p className="text-stone-700">{vendor.city}</p>}
                  {vendor?.address && (
                    <p className="text-stone-600 text-xs mt-0.5 leading-relaxed">
                      {vendor.address}
                    </p>
                  )}
                  {isAdvance && receivable?.name && (
                    <div className="mt-3 pt-3 border-t border-stone-200">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-stone-500 mb-1">
                        Advance for AR
                      </p>
                      <p className="font-semibold text-base leading-snug text-red-800">
                        {receivable.name}
                      </p>
                      {receivable.city && (
                        <p className="text-stone-700">{receivable.city}</p>
                      )}
                    </div>
                  )}
                </div>
                <div className="sm:text-right space-y-1">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-stone-500 mb-1.5 sm:text-right">
                    Payment Meta
                  </p>
                  {vendor?.ap_id && (
                    <p>
                      <span className="text-stone-500">AP ID </span>
                      <span className="font-mono text-xs font-medium">{vendor.ap_id}</span>
                    </p>
                  )}
                  {payment.source_account?.name && (
                    <p>
                      <span className="text-stone-500">Paid from </span>
                      <span className="font-medium">{payment.source_account.name}</span>
                    </p>
                  )}
                  {payment.source_account?.account_type && (
                    <p>
                      <span className="text-stone-500">Account type </span>
                      <span className="font-medium capitalize">
                        {payment.source_account.account_type.replace(/_/g, " ")}
                      </span>
                    </p>
                  )}
                  {payment.source_account?.account_number && (
                    <p>
                      <span className="text-stone-500">Account # </span>
                      <span className="font-mono text-xs font-medium">
                        {payment.source_account.account_number}
                      </span>
                    </p>
                  )}
                  <p>
                    <span className="text-stone-500">Recorded </span>
                    <span className="font-medium">{formatDate(payment.created_at)}</span>
                  </p>
                </div>
              </div>

              <div className="flex justify-end mb-6">
                <div className="w-full sm:w-72 border border-stone-400 bg-white/60 text-sm">
                  {isAdvance ? (
                    <div className="flex justify-between px-3 py-2.5 bg-stone-800 text-stone-50">
                      <span className="font-bold tracking-wide uppercase text-xs sm:text-sm">
                        Advance Amount
                      </span>
                      <span className="font-bold text-base tabular-nums">
                        {formatCurrency(paidAmount)}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                        <span className="text-stone-600">Pending balance</span>
                        <span className="tabular-nums font-medium text-orange-700">
                          {formatCurrency(pendingBalance)}
                        </span>
                      </div>
                      <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                        <span className="text-stone-600">Amount paid</span>
                        <span className="tabular-nums text-emerald-800 font-medium">
                          {formatCurrency(paidAmount)}
                        </span>
                      </div>
                      <div className="flex justify-between px-3 py-2.5 bg-stone-800 text-stone-50">
                        <span className="font-bold tracking-wide uppercase text-xs sm:text-sm">
                          Remaining
                        </span>
                        <span className="font-bold text-base tabular-nums">
                          {formatCurrency(remaining)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {payment.description && (
                <div className="mb-6 border-t border-stone-300 pt-3">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-stone-500 mb-1">
                    Notes
                  </p>
                  <p className="text-sm text-stone-700 whitespace-pre-wrap leading-relaxed">
                    {payment.description}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-6 mt-8 pt-2">
                <div className="pt-10 border-t border-stone-400 text-center">
                  <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                    Received by
                  </p>
                </div>
                <div className="pt-10 border-t border-stone-400 text-center">
                  <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                    Authorized signature
                  </p>
                </div>
              </div>

              <div className="mt-6 pt-3 border-t border-stone-300 text-center text-[11px] text-stone-600">
                <p>Payment recorded. Thank you!</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-6 text-center">
            <p className="text-muted-foreground">Payment not found</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

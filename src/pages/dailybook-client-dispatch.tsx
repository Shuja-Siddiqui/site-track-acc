import { useState, useEffect, useRef } from "react";
import { useRealtimeInvalidation } from "@/hooks/use-realtime-invalidation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, getApiUrl } from "@/lib/queryClient";
import {
  PurchaseModal,
  type MaterialRequestDispatchPrefill,
  type PurchaseModalSuccessResult,
} from "@/components/dailybooks/purchase/purchase-modal";
import { ClientDispatchReturnModal } from "@/components/dailybooks/purchase/client-dispatch-return-modal";
import { PayablesTable } from "@/components/dailybooks/purchase/payables-table";
import { PayableInvoiceViewModal } from "@/components/dailybooks/purchase/payable-invoice-view-modal";
import { PayablePrintModal } from "@/components/dailybooks/purchase/payable-print-modal";
import { PayableEditModal } from "@/components/dailybooks/purchase/payable-edit-modal";
import { PayableDeleteModal } from "@/components/dailybooks/purchase/payable-delete-modal";
import { ReceivableInvoiceViewModal } from "@/components/dailybooks/sale/receivable-invoice-view-modal";
import { ReceivablePrintModal } from "@/components/dailybooks/sale/receivable-print-modal";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CreditCard, Plus, Truck, Undo2 } from "lucide-react";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import {
  completeRequestFulfillment,
  getRequestDispatchContext,
} from "@/site-ops/api/request";
import { resolveSiteOpsToken } from "@/site-ops/shims/authBridge";

interface Payable {
  id: string;
  account_payable_id: string;
  account_receivable_id?: string | null;
  account_receivable_name?: string | null;
  transaction_id: string;
  total_amount: string | number;
  paid_amount: string | number;
  remaining_payment: string | number;
  freight_amount?: string | number;
  freight_paid?: boolean;
  freight_source_account_id?: string | null;
  freight_source_account_name?: string | null;
  status: "pending" | "partial_pending" | "paid";
  description?: string | null;
  due_date?: string | null;
  purchase_invoice_number?: string | null;
  user_name?: string | null;
  created_at: string;
  updated_at: string;
  accountPayable?: {
    id: string;
    name: string;
    number?: string | null;
    city?: string | null;
    address?: string | null;
    status?: "active" | "inactive";
  };
  transaction?: {
    id: string;
    date?: string | null;
    description?: string | null;
    mode_of_payment?: string | null;
    purchase_invoice_number?: string | null;
    type?: string;
  };
  type?: string;
}

interface PayableFilters {
  search?: string;
  status?: string;
  account_payable_id?: string;
  date_from?: string;
  date_to?: string;
  due_date_from?: string;
  due_date_to?: string;
  transaction_type?: string;
}

const TRANSACTION_REALTIME_KEYS = [["/api/transactions"], ["/api/transactions/stats"]] as const;

export default function DailyBookClientDispatch() {
  useRealtimeInvalidation("transactions", TRANSACTION_REALTIME_KEYS);
  const queryClient = useQueryClient();
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const mrBootstrapRef = useRef<string | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isReceivableDetailOpen, setIsReceivableDetailOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isReceivablePrintOpen, setIsReceivablePrintOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [selectedPayableId, setSelectedPayableId] = useState<string | null>(null);
  const [selectedPayable, setSelectedPayable] = useState<Payable | null>(null);
  const [selectedReceivableId, setSelectedReceivableId] = useState<string | null>(null);
  const [selectedReceivable, setSelectedReceivable] = useState<any | null>(null);
  const [filters, setFilters] = useState<PayableFilters>({});
  const [mrPrefill, setMrPrefill] =
    useState<MaterialRequestDispatchPrefill | null>(null);
  const [isLinkingFulfillment, setIsLinkingFulfillment] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [filters]);

  // Deep-link from ACCOUNT step: ?materialRequestId=&openCreate=1&returnTo=
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const mrId = Number(
      params.get("materialRequestId") || params.get("mr") || "",
    );
    const openCreate =
      params.get("openCreate") === "1" || params.get("create") === "1";
    const returnToRaw = params.get("returnTo") || "";
    const bootstrapKey = `${mrId}:${openCreate}:${returnToRaw}`;
    if (!Number.isFinite(mrId) || mrId <= 0) {
      mrBootstrapRef.current = null;
      return;
    }
    if (mrBootstrapRef.current === bootstrapKey) return;
    mrBootstrapRef.current = bootstrapKey;

    let cancelled = false;
    (async () => {
      const token = resolveSiteOpsToken();
      const ctxRes = await getRequestDispatchContext(mrId, token);
      if (cancelled) return;
      const ctx = ctxRes?.data || ctxRes;
      if (!ctx || ctxRes?.status >= 400) {
        toast({
          title: "Material request",
          description:
            ctxRes?.message || "Could not load material request for Direct Delivery",
          variant: "destructive",
        });
        return;
      }
      const returnTo = returnToRaw
        ? decodeURIComponent(returnToRaw)
        : ctx.siteId
          ? `/site-ops/${ctx.siteId}/materials?requestId=${mrId}&fulfillment=1`
          : null;
      setMrPrefill({
        materialRequestId: mrId,
        siteId: ctx.siteId ?? null,
        siteName: ctx.siteName ?? null,
        accountReceivableId: ctx.accountReceivableId ?? null,
        productId: ctx.productId ?? null,
        nominalId: ctx.nominalId ?? null,
        materialName: ctx.materialName ?? null,
        matchingProductIds: Array.isArray(ctx.matchingProductIds)
          ? ctx.matchingProductIds.map(String).filter(Boolean)
          : ctx.productId
            ? [String(ctx.productId)]
            : [],
        preferredCompanyIds: Array.isArray(ctx.preferredCompanyIds)
          ? ctx.preferredCompanyIds.map(String).filter(Boolean)
          : [],
        qty: ctx.qty ?? null,
        siteRequestId: ctx.siteRequestId ?? null,
        returnTo,
      });
      if (openCreate) setIsCreateModalOpen(true);

      // Clear query so refresh doesn't re-open; keep page path.
      params.delete("materialRequestId");
      params.delete("mr");
      params.delete("openCreate");
      params.delete("create");
      params.delete("returnTo");
      const next = params.toString();
      const pathOnly = String(location || "/dailybook/client-dispatch").split("?")[0];
      setLocation(next ? `${pathOnly}?${next}` : pathOnly, { replace: true } as any);
    })();

    return () => {
      cancelled = true;
    };
  }, [location, setLocation, toast]);

  const { data: transactionsResponse, isLoading: payablesLoading } = useQuery({
    queryKey: ["/api/transactions", "client-dispatch", filters, page, pageSize],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append(
        "type",
        "purchase,advance_purchase_inventory,purchase_return,sale_return,dispatch_purchase,dispatch_sale,dispatch_purchase_return,dispatch_sale_return,dispatch_freight_settlement,dispatch_outbound_freight_settlement,dispatch_return_freight_settlement,advance_sale_inventory,sale"
      );
      params.append("stock_destination", "client");
      if (filters.account_payable_id) params.append("account_payable_id", filters.account_payable_id);
      if (filters.date_from) params.append("date_from", filters.date_from);
      if (filters.date_to) params.append("date_to", filters.date_to);
      if (filters.search) params.append("search", filters.search);
      params.append("page", String(page));
      params.append("limit", String(pageSize));

      const url = getApiUrl(`/api/transactions?${params.toString()}`);
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch client dispatch purchases");
      const data = await res.json();

      return {
        ...data,
        data: (data.data || []).map((tx: any) => ({
          id: tx.id,
          account_payable_id: tx.account_payable_id,
          account_receivable_id: tx.account_receivable_id ?? null,
          transaction_id: tx.id,
          total_amount: tx.total_amount || "0.00",
          paid_amount: tx.paid_amount || "0.00",
          remaining_payment: tx.remaining_payment || "0.00",
          freight_amount: tx.freight_amount || "0.00",
          freight_paid: tx.freight_paid === true,
          freight_source_account_id: tx.freight_source_account_id ?? null,
          freight_source_account_name: tx.freight_source_account_name ?? null,
          status:
            parseFloat(tx.remaining_payment || "0") === 0
              ? "paid"
              : parseFloat(tx.paid_amount || "0") > 0
                ? "partial_pending"
                : "pending",
          description: tx.description,
          due_date: tx.date,
          purchase_invoice_number:
            tx.purchase_invoice_number || tx.sale_invoice_number || null,
          sale_invoice_number: tx.sale_invoice_number,
          created_at: tx.created_at,
          updated_at: tx.updated_at,
          accountPayable: tx.account_payable_name
            ? {
                id: tx.account_payable_id,
                name: tx.account_payable_name,
              }
            : undefined,
          transaction: {
            id: tx.id,
            date: tx.date,
            description: tx.description,
            mode_of_payment: tx.mode_of_payment,
            purchase_invoice_number:
              tx.purchase_invoice_number || tx.sale_invoice_number || null,
            type: tx.type,
          },
          type: tx.type,
          account_receivable_name: tx.account_receivable_name,
          user_name: tx.user_name ?? null,
        })),
      };
    },
  });

  const { data: statsResponse, isLoading: statsLoading } = useQuery({
    queryKey: ["/api/transactions/stats", "client-dispatch", filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append(
        "type",
        "purchase,advance_purchase_inventory,purchase_return,sale_return,dispatch_purchase,dispatch_sale,dispatch_purchase_return,dispatch_sale_return,dispatch_freight_settlement,dispatch_outbound_freight_settlement,dispatch_return_freight_settlement,advance_sale_inventory,sale"
      );
      params.append("stock_destination", "client");
      if (filters.account_payable_id) params.append("account_payable_id", filters.account_payable_id);
      if (filters.date_from) params.append("date_from", filters.date_from);
      if (filters.date_to) params.append("date_to", filters.date_to);

      const url = getApiUrl(`/api/transactions?${params.toString()}`);
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch client dispatch stats");
      const data = await res.json();

      const transactions = data.data || [];
      const totalAmount = transactions.reduce(
        (sum: number, tx: any) => sum + parseFloat(tx.total_amount || "0"),
        0
      );
      const totalPaid = transactions.reduce(
        (sum: number, tx: any) => sum + parseFloat(tx.paid_amount || "0"),
        0
      );
      const totalRemaining = transactions.reduce(
        (sum: number, tx: any) => sum + parseFloat(tx.remaining_payment || "0"),
        0
      );

      return {
        data: {
          totalPayables: transactions.length,
          totalAmount,
          totalPaid,
          totalRemaining,
        },
      };
    },
  });

  const payables: Payable[] = transactionsResponse?.data || [];

  const stats = statsResponse?.data || {
    totalPayables: 0,
    totalAmount: 0,
    totalPaid: 0,
    totalRemaining: 0,
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-PK", {
      style: "currency",
      currency: "PKR",
      minimumFractionDigits: 2,
    }).format(amount);
  };

  const handleViewPayable = (payable: Payable) => {
    if (
      payable.type === "sale" ||
      payable.type === "advance_sale_inventory" ||
      payable.type === "dispatch_sale" ||
      payable.type === "sale_return" ||
      payable.type === "dispatch_sale_return" ||
      payable.type === "dispatch_freight_settlement" ||
      payable.type === "dispatch_outbound_freight_settlement" ||
      payable.type === "dispatch_return_freight_settlement"
    ) {
      setSelectedReceivableId(payable.id);
      setIsReceivableDetailOpen(true);
      return;
    }
    setSelectedPayableId(payable.id);
    setIsDetailModalOpen(true);
  };

  const handlePrintPayable = async (payable: Payable) => {
    try {
      const response = await apiRequest("GET", `/api/transactions/${payable.transaction_id}/relations`);
      const tx = response.data;
      if (payable.type === "sale_return" || payable.type === "dispatch_sale_return") {
        setSelectedReceivable({
          ...payable,
          amount: payable.total_amount,
          total_payment: payable.paid_amount,
          transaction: tx,
        });
        setIsReceivablePrintOpen(true);
        return;
      }
      const transformedPayable = {
        ...payable,
        transaction: tx,
        accountPayable: payable.accountPayable
          ? {
              ...payable.accountPayable,
              status: payable.accountPayable.status || ("active" as "active" | "inactive"),
            }
          : undefined,
      };
      setSelectedPayable(transformedPayable as any);
      setIsPrintModalOpen(true);
    } catch (error) {
      console.error("Error fetching transaction details:", error);
    }
  };

  const handleEditPayable = (payable: Payable) => {
    const transformedPayable = {
      ...payable,
      amount: payable.total_amount,
      total_payment: payable.paid_amount,
      accountPayable: payable.accountPayable
        ? {
            ...payable.accountPayable,
            status: payable.accountPayable.status || ("active" as "active" | "inactive"),
          }
        : undefined,
    };
    setSelectedPayable(transformedPayable as any);
    setIsEditModalOpen(true);
  };

  const handleDeletePayable = (payable: Payable) => {
    const transformedPayable = {
      ...payable,
      amount: payable.total_amount,
      total_payment: payable.paid_amount,
      accountPayable: payable.accountPayable
        ? {
            ...payable.accountPayable,
            status: payable.accountPayable.status || ("active" as "active" | "inactive"),
          }
        : undefined,
    };
    setSelectedPayable(transformedPayable as any);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteSuccess = () => {
    setIsDeleteModalOpen(false);
    setIsDetailModalOpen(false);
    setSelectedPayable(null);
    setSelectedPayableId(null);
  };

  const clearMrPrefill = () => setMrPrefill(null);

  const handlePurchaseSuccess = async (result?: PurchaseModalSuccessResult) => {
    queryClient.invalidateQueries({ queryKey: ["/api/transactions"] });
    queryClient.invalidateQueries({ queryKey: ["/api/transactions", "client-dispatch"] });

    const purchaseTxnId = String(result?.purchaseTransaction?.id || "").trim();
    const saleTxnId = String(result?.saleTransaction?.id || "").trim();
    const materialRequestId = Number(
      result?.materialRequestId || mrPrefill?.materialRequestId || 0,
    );
    const returnTo = mrPrefill?.returnTo || null;

    if (!materialRequestId || !purchaseTxnId) {
      clearMrPrefill();
      return;
    }

    setIsLinkingFulfillment(true);
    try {
      const token = resolveSiteOpsToken();
      const linkRes = await completeRequestFulfillment(
        materialRequestId,
        {
          transactionId: purchaseTxnId,
          saleTransactionId: saleTxnId || undefined,
        },
        token,
      );
      if (linkRes?.status && linkRes.status >= 400) {
        toast({
          title: "Delivery saved, link failed",
          description:
            linkRes?.message ||
            "Direct Delivery was created but could not auto-approve the material request.",
          variant: "destructive",
        });
        clearMrPrefill();
        return;
      }
      const releasedQty = linkRes?.data?.releasedQty ?? linkRes?.data?.deliveredQty;
      toast({
        title: "Material request updated",
        description:
          releasedQty != null
            ? `Direct Delivery linked — Account + Purchaser approved, released qty ${releasedQty}. Returning…`
            : "Direct Delivery linked — Account and Purchaser approved. Returning to the request…",
      });
      const siteId = Number(mrPrefill?.siteId || 0);
      const safeReturn =
        typeof returnTo === "string" &&
        returnTo.startsWith("/") &&
        !returnTo.includes("[object")
          ? returnTo
          : Number.isFinite(siteId) && siteId > 0 && materialRequestId > 0
            ? `/site-ops/${siteId}/materials?requestId=${materialRequestId}&fulfillment=1`
            : null;
      clearMrPrefill();
      if (safeReturn) {
        const sep = safeReturn.includes("?") ? "&" : "?";
        const target = safeReturn.includes("fulfillment=")
          ? safeReturn
          : `${safeReturn}${sep}fulfillment=1`;
        // Always navigate with a plain string (wouter); never pass an object.
        setLocation(String(target));
      }
    } catch (error: any) {
      toast({
        title: "Delivery saved, link failed",
        description: error?.message || "Could not link Direct Delivery to the request",
        variant: "destructive",
      });
      clearMrPrefill();
    } finally {
      setIsLinkingFulfillment(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 sm:space-y-6 p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between space-y-4 sm:space-y-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2">
            <Truck className="h-7 w-7 text-muted-foreground" />
            Direct Delivery
          </h1>
          <p className="text-muted-foreground">
            Purchase products and send them directly to a client
          </p>
          {mrPrefill?.materialRequestId ? (
            <p className="mt-1 text-sm text-amber-800">
              Linked to material request #
              {mrPrefill.siteRequestId ?? mrPrefill.materialRequestId}
              {mrPrefill.siteName ? ` · ${mrPrefill.siteName}` : ""}. Save a
              delivery to approve Account and return.
            </p>
          ) : null}
          {isLinkingFulfillment ? (
            <p className="mt-1 text-sm text-muted-foreground">
              Linking delivery to material request…
            </p>
          ) : null}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <Button
            variant="outline"
            onClick={() => setIsReturnModalOpen(true)}
            className="flex items-center space-x-2 w-full sm:w-auto"
          >
            <Undo2 className="h-4 w-4" />
            <span>Dispatch Return</span>
          </Button>
          <Button
            onClick={() => setIsCreateModalOpen(true)}
            className="flex items-center space-x-2 w-full sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            <span>Purchase to Client</span>
          </Button>
        </div>
      </div>

      <Card className="md:hidden block">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Remaining Payments</CardTitle>
          <CreditCard className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          {statsLoading ? (
            <Skeleton className="h-8 w-20" />
          ) : (
            <div className="md:text-2xl text-lg font-bold text-orange-600">
              {formatCurrency(stats.totalRemaining)}
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-1">Outstanding amounts to be paid</p>
        </CardContent>
      </Card>

      <PayablesTable
        payables={payables as any}
        isLoading={payablesLoading}
        onView={handleViewPayable}
        onFiltersChange={setFilters}
        showFreightPayerColumn
      />

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4">
        <span className="text-sm text-muted-foreground text-center sm:text-left">
          Page {page} • Showing {payables.length} invoice{payables.length === 1 ? "" : "s"}
          {transactionsResponse?.count && ` of ${transactionsResponse.count}`}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={payables.length < pageSize}
            onClick={() => {
              if (payables.length === pageSize) {
                setPage((p) => p + 1);
              }
            }}
          >
            Next
          </Button>
        </div>
      </div>

      <PurchaseModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={handlePurchaseSuccess}
        mode="client-dispatch"
        materialRequestPrefill={mrPrefill}
      />

      <ClientDispatchReturnModal
        isOpen={isReturnModalOpen}
        onClose={() => setIsReturnModalOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ["/api/transactions"] });
          queryClient.invalidateQueries({ queryKey: ["/api/transactions", "client-dispatch"] });
          queryClient.invalidateQueries({ queryKey: ["/api/account-receivables"] });
          queryClient.invalidateQueries({ queryKey: ["/api/account-payables"] });
          queryClient.invalidateQueries({ queryKey: ["/api/accounts"] });
          queryClient.invalidateQueries({ queryKey: ["/api/products"] });
          queryClient.invalidateQueries({ queryKey: ["/api/batches"] });
        }}
      />

      <PayableInvoiceViewModal
        isOpen={isDetailModalOpen}
        onClose={() => {
          setIsDetailModalOpen(false);
          setSelectedPayableId(null);
        }}
        payableId={selectedPayableId}
        onPrint={handlePrintPayable}
      />

      <ReceivableInvoiceViewModal
        isOpen={isReceivableDetailOpen}
        onClose={() => {
          setIsReceivableDetailOpen(false);
          setSelectedReceivableId(null);
        }}
        receivableId={selectedReceivableId}
        onPrint={(receivable) => {
          setSelectedReceivable(receivable);
          setIsReceivablePrintOpen(true);
        }}
      />

      <PayablePrintModal
        isOpen={isPrintModalOpen}
        onClose={() => {
          setIsPrintModalOpen(false);
          setSelectedPayable(null);
        }}
        payable={selectedPayable as any}
        keepDetailModalOpen={isDetailModalOpen}
      />

      <ReceivablePrintModal
        isOpen={isReceivablePrintOpen}
        onClose={() => {
          setIsReceivablePrintOpen(false);
          setSelectedReceivable(null);
        }}
        receivable={selectedReceivable}
        keepDetailModalOpen={isReceivableDetailOpen}
      />

      <PayableEditModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setSelectedPayable(null);
        }}
        payable={selectedPayable as any}
      />

      <PayableDeleteModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setSelectedPayable(null);
        }}
        payable={selectedPayable as any}
        onSuccess={handleDeleteSuccess}
      />
    </div>
  );
}

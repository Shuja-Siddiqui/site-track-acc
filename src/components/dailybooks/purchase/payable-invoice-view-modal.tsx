import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Printer } from "lucide-react";
import { getApiUrl } from "@/lib/queryClient";
import { decodeFreightPayer } from "@/lib/freight-payer";
import { useLetterheadCompanies } from "@/hooks/use-letterhead-companies";
import {
  companyToLetterhead,
  inferLetterheadKeyFromName,
  type LetterheadConfig,
  type LetterheadKey,
} from "@/lib/letterhead";

interface PayableProduct {
  id: string;
  product_id: string;
  quantity: string;
  unit?: string | null;
  per_unit_rate: string;
  total_amount: string;
  discount?: string | null;
  discount_per_unit?: string | null;
  product: {
    id: string;
    name: string;
    brand?: string | null;
    unit?: string | null;
    current_price?: number | null;
    company_id?: string | null;
    company_name?: string | null;
  };
}

interface Payable {
  id: string;
  account_payable_id: string;
  transaction_id: string;
  total_amount: string | number;
  paid_amount: string | number;
  remaining_payment: string | number;
  freight_amount?: string | number;
  freight_paid?: boolean;
  freight_source_account_id?: string | null;
  status: "pending" | "partial_pending" | "paid";
  description?: string | null;
  due_date?: string | null;
  created_at: string;
  updated_at: string;
  purchase_invoice_number?: string | null;
  accountPayable?: {
    id: string;
    ap_id?: string | null;
    name: string;
    number?: string | null;
    city?: string | null;
    address?: string | null;
    status: "active" | "inactive";
  };
  transaction?: {
    id: string;
    type: string;
    date?: string | null;
    description?: string | null;
    mode_of_payment?: string | null;
    amount?: string | number | null;
    total_payment?: string | number | null;
    remaining_payment?: string | number | null;
    purchase_invoice_number?: string | null;
    stock_destination?: string | null;
    company_id?: string | null;
    purchaser?: {
      id: string;
      name: string;
      number?: string | null;
      city?: string | null;
    } | null;
    source_account?: {
      id: string;
      name: string;
      account_type?: string | null;
    } | null;
    freight_source_account?: {
      id: string;
      name: string;
    } | null;
  };
  products?: PayableProduct[];
}

interface PayableInvoiceViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  payableId: string | null;
  onPrint: (payable: Payable) => void;
}

function statusBadge(status: Payable["status"]) {
  if (status === "paid") {
    return <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Paid</Badge>;
  }
  if (status === "partial_pending") {
    return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Partial</Badge>;
  }
  return <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100">Pending</Badge>;
}

function typeLabel(type?: string) {
  switch (type) {
    case "purchase":
      return "Purchase";
    case "dispatch_purchase":
      return "Dispatch Purchase";
    case "advance_purchase_payment":
      return "Advance Payment";
    case "advance_purchase_inventory":
      return "Advance Inventory";
    case "purchase_return":
      return "Purchase Return";
    case "dispatch_purchase_return":
      return "Dispatch Purchase Return";
    default:
      return type || "Purchase";
  }
}

export function PayableInvoiceViewModal({
  isOpen,
  onClose,
  payableId,
  onPrint,
}: PayableInvoiceViewModalProps) {
  const { data: payableResponse, isLoading } = useQuery({
    queryKey: ["/api/transactions", payableId, "relations"],
    queryFn: async () => {
      if (!payableId) return null;
      const res = await fetch(getApiUrl(`/api/transactions/${payableId}/relations`), {
        credentials: "include",
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to fetch transaction");
      }
      const data = await res.json();
      const tx = data.data;
      const status: "pending" | "partial_pending" | "paid" =
        parseFloat(tx.remaining_payment || "0") === 0
          ? "paid"
          : parseFloat(tx.paid_amount || "0") > 0
            ? "partial_pending"
            : "pending";

      let accountPayableDetails = null;
      if (tx.account_payable_id) {
        try {
          const apRes = await fetch(
            getApiUrl(`/api/account-payables/${tx.account_payable_id}`),
            { credentials: "include" }
          );
          if (apRes.ok) {
            const apData = await apRes.json();
            accountPayableDetails = apData.data;
          }
        } catch (error) {
          console.error("Error fetching account payable details:", error);
        }
      }

      const transformedPayable: Payable = {
        id: tx.id,
        account_payable_id: tx.account_payable_id,
        transaction_id: tx.id,
        total_amount: tx.total_amount || "0.00",
        paid_amount: tx.paid_amount || "0.00",
        remaining_payment: tx.remaining_payment || "0.00",
        freight_amount: tx.freight_amount || "0.00",
        freight_paid: tx.freight_paid === true,
        freight_source_account_id: tx.freight_source_account_id || null,
        status,
        description: tx.description,
        due_date: tx.date,
        purchase_invoice_number: tx.purchase_invoice_number,
        created_at: tx.created_at,
        updated_at: tx.updated_at,
        accountPayable: accountPayableDetails
          ? {
              id: accountPayableDetails.id,
              ap_id: accountPayableDetails.ap_id || null,
              name: accountPayableDetails.name,
              number: accountPayableDetails.number || null,
              city: accountPayableDetails.city || null,
              address: accountPayableDetails.address || null,
              status: (accountPayableDetails.status || "active") as "active" | "inactive",
            }
          : tx.accountPayable
            ? {
                id: tx.accountPayable.id,
                ap_id: tx.accountPayable.ap_id || null,
                name: tx.accountPayable.name,
                number: tx.accountPayable.number || null,
                city: tx.accountPayable.city || null,
                address: tx.accountPayable.address || null,
                status: "active" as const,
              }
            : tx.account_payable_name
              ? {
                  id: tx.account_payable_id,
                  ap_id: null,
                  name: tx.account_payable_name,
                  number: null,
                  city: null,
                  address: null,
                  status: "active" as const,
                }
              : undefined,
        transaction: tx,
        products: (tx.productJunctions || []).map((junction: any) => ({
          id: junction.id,
          product_id: junction.product_id,
          quantity: junction.quantity || "0",
          unit: junction.unit || junction.product_unit,
          per_unit_rate: junction.unit_price || junction.per_unit_rate || "0",
          total_amount: junction.total_amount || "0",
          discount: junction.discount || null,
          discount_per_unit: junction.discount_per_unit || null,
          product: {
            id: junction.product_id,
            name: junction.product_name || junction.product?.name || "Unknown Product",
            brand: junction.product_brand || junction.product?.brand || null,
            unit: junction.product_unit || junction.product?.unit || junction.unit || null,
            current_price: junction.product_current_price || junction.product?.current_price || null,
            company_id: junction.company_id || junction.product?.company_id || null,
            company_name: junction.product_company_name || junction.product?.company_name || null,
          },
        })),
      };
      return { success: true, data: transformedPayable };
    },
    enabled: !!payableId && isOpen,
  });

  const payable: Payable | null = payableResponse?.data || null;
  const { allCompanies } = useLetterheadCompanies(isOpen);

  const formatCurrency = (amount: string | number | null) => {
    if (amount === null || amount === undefined || amount === "") return "₨0";
    const numAmount = typeof amount === "string" ? parseFloat(amount) : amount;
    return new Intl.NumberFormat("en-PK", {
      style: "currency",
      currency: "PKR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(numAmount || 0);
  };

  const formatDiscount = (amount: string | number | null) => {
    if (amount === null || amount === undefined || amount === "") return "₨0";
    const numAmount = typeof amount === "string" ? parseFloat(amount) : amount;
    return new Intl.NumberFormat("en-PK", {
      style: "currency",
      currency: "PKR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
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

  const getInvoiceNumber = (p: Payable) =>
    p.transaction?.purchase_invoice_number ||
    p.purchase_invoice_number ||
    p.id.substring(0, 8).toUpperCase();

  const getInvoiceTitle = (transactionType?: string) => {
    switch (transactionType) {
      case "purchase":
        return "Purchase Invoice";
      case "dispatch_purchase":
        return "Dispatch Purchase Invoice";
      case "advance_purchase_payment":
        return "Advance Payment Invoice";
      case "advance_purchase_inventory":
        return "Advance Inventory Invoice";
      case "purchase_return":
        return "Purchase Return Invoice";
      case "dispatch_purchase_return":
        return "Dispatch Purchase Return Invoice";
      default:
        return "Purchase Invoice";
    }
  };

  const getFreightMeta = (p: Payable) => {
    const baseTotal = Number(p.total_amount ?? 0) || 0;
    const basePaid = Number(p.paid_amount ?? 0) || 0;
    const productRemaining = baseTotal - basePaid;
    const freightAmount = Number(p.freight_amount ?? 0) || 0;
    const freightPaid = p.freight_paid === true;
    const sourceId =
      p.freight_source_account_id ||
      (p.transaction as any)?.freight_source_account_id ||
      null;
    const payer = decodeFreightPayer({
      freight_amount: freightAmount,
      freight_paid: freightPaid,
      freight_source_account_id: sourceId,
    });
    // Only vendor-billed freight stays on AP outstanding
    const freightRemaining = payer === "vendor" ? freightAmount : 0;
    const freightPaidAmount =
      payer === "company" || payer === "client" ? freightAmount : 0;
    const totalOutstanding = productRemaining + freightRemaining;
    return {
      baseTotal,
      basePaid,
      productRemaining,
      freightAmount,
      freightPaidAmount,
      freightRemaining,
      totalOutstanding,
      payer,
    };
  };

  /** Client dispatch: unit price only — never blend freight into line rate. */
  const isClientDispatchDoc = (p: Payable | null) => {
    const t = p?.transaction?.type;
    return (
      t === "dispatch_purchase" ||
      t === "dispatch_purchase_return" ||
      p?.transaction?.stock_destination === "client"
    );
  };

  /** Prefer txn.company_id (new purchases); fall back to product company for legacy rows. */
  const letterheadConfig: LetterheadConfig = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const txnCompanyId = payable?.transaction?.company_id;
    if (txnCompanyId) {
      const byTxn = allCompanies.find((c) => c.id === txnCompanyId);
      if (byTxn) return companyToLetterhead(byTxn, origin);
    }

    const firstProduct = payable?.products?.[0]?.product;
    if (firstProduct?.company_id) {
      const byProductId = allCompanies.find((c) => c.id === firstProduct.company_id);
      if (byProductId) return companyToLetterhead(byProductId, origin);
    }
    if (firstProduct?.company_name) {
      const byName = allCompanies.find(
        (c) => c.company_name.toLowerCase() === firstProduct.company_name!.toLowerCase(),
      );
      if (byName) return companyToLetterhead(byName, origin);
      const key = inferLetterheadKeyFromName(firstProduct.company_name);
      return {
        key,
        name: firstProduct.company_name,
        address: null,
        city: null,
        taxNumber: null,
        imageBase: `${origin}/images/${key}/`,
      };
    }

    const fallbackKey: LetterheadKey = "maknisa";
    return {
      key: fallbackKey,
      name: "Maknisa",
      address: null,
      city: null,
      taxNumber: null,
      imageBase: `${origin}/images/${fallbackKey}/`,
    };
  }, [payable, allCompanies]);

  const detectedCompany = letterheadConfig.key;
  const isAdilSteel = detectedCompany === "adil-steel";
  const isHafizDaniyal = detectedCompany === "hafiz-daniyal";
  const isMaqbool = detectedCompany === "maqbool";
  const isMaknisa = detectedCompany === "maknisa";
  const isProguard = detectedCompany === "proguard";
  const isMaazHassan = detectedCompany === "maaz-hassan";

  const showUnitPlusFreight = !isClientDispatchDoc(payable);

  const lineRows = useMemo(() => {
    if (!payable?.products?.length) return [];
    const freightAmount = Number(payable.freight_amount ?? 0) || 0;
    const totalQty = payable.products.reduce(
      (sum, item) => sum + Math.abs(parseFloat(item.quantity || "0") || 0),
      0
    );
    // Warehouse only: land freight into unit display. Dispatch keeps unit price pure.
    const freightPerUnit =
      showUnitPlusFreight && freightAmount > 0 && totalQty > 0
        ? freightAmount / totalQty
        : 0;
    return payable.products.map((item, index) => {
      const quantity = Math.abs(parseFloat(item.quantity || "0") || 0);
      const discountedUnitPrice = parseFloat(item.per_unit_rate || "0") || 0;
      const discountPerUnit = parseFloat(item.discount_per_unit || "0") || 0;
      const rate = discountedUnitPrice + discountPerUnit;
      const lineDiscount =
        parseFloat(item.discount || "0") || quantity * discountPerUnit;
      const netAmount = parseFloat(item.total_amount || "0") || quantity * discountedUnitPrice;
      const unitPlusFreight = discountedUnitPrice + freightPerUnit;
      return {
        key: item.id || String(index),
        sn: index + 1,
        name: item.product?.name || "Unknown Product",
        brand: item.product?.brand || null,
        quantity,
        unit: item.product?.unit || item.unit || "—",
        rate,
        unitPlusFreight,
        hasFreight: freightPerUnit > 0,
        lineDiscount,
        netAmount,
      };
    });
  }, [payable, showUnitPlusFreight]);

  if (!isOpen || !payableId) return null;

  const paymentMode = payable?.transaction?.mode_of_payment
    ? payable.transaction.mode_of_payment.replace(/_/g, " ")
    : null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto p-0 bg-stone-100/80">
        <DialogHeader className="px-4 sm:px-5 pt-4 pb-3 border-b bg-white sticky top-0 z-10">
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="text-base sm:text-lg">
              {payable ? getInvoiceTitle(payable.transaction?.type) : "Purchase Invoice"}
            </DialogTitle>
            {payable && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onPrint(payable)}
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
            <Skeleton className="h-48 w-full" />
          </div>
        ) : payable ? (
          <div className="p-3 sm:p-5">
            <div className="mx-auto max-w-[720px] bg-[#fffcf7] text-stone-900 shadow-md border border-stone-300/80 px-4 sm:px-8 py-5 sm:py-7">
              {isAdilSteel && (
                <div className="border-b border-stone-400 pb-3 mb-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex-shrink-0 w-24 sm:w-28">
                      <img
                        src="/images/adil-steel/logo.png"
                        alt="Adil Steel"
                        className="max-w-full h-auto max-h-16 object-contain"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                    </div>
                    <div className="flex-1 text-center px-2">
                      <div
                        className="text-xl sm:text-2xl font-bold tracking-wide"
                        style={{ fontFamily: "Times New Roman, serif" }}
                      >
                        Adil Steel
                      </div>
                      <div
                        className="text-xs text-stone-600"
                        style={{ fontFamily: "Times New Roman, serif" }}
                      >
                        All kind of Graded Steel (Brands) Deformed G-60, G-40
                      </div>
                    </div>
                    <div className="flex-shrink-0 w-28 sm:w-36 text-right">
                      <img
                        src="/images/adil-steel/header-image.png"
                        alt=""
                        className="max-w-full h-auto max-h-16 object-contain ml-auto"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {isHafizDaniyal && (
                <div className="border-b border-stone-400 pb-3 mb-4">
                  <div className="flex items-center gap-4">
                    <div className="w-[28%]">
                      <img
                        src="/images/hafiz-daniyal/logo.png"
                        alt="Hafiz Daniyal"
                        className="max-w-full h-auto max-h-28 object-contain"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                    </div>
                    <div className="w-[72%] space-y-0.5">
                      <div className="text-lg sm:text-xl font-bold uppercase tracking-wide">
                        Hafiz Daniyal Hassan
                      </div>
                      <div className="text-sm font-semibold uppercase text-stone-700">
                        Building Material & Supplies
                      </div>
                      <div className="text-xs text-stone-600">We Deal All Kind of Building Material</div>
                    </div>
                  </div>
                </div>
              )}

              {isMaqbool && (
                <div className="border-b border-stone-400 pb-3 mb-4">
                  <div className="flex justify-center items-center gap-4">
                    <img
                      src="/images/maqbool/logo.png"
                      alt="Maqbool"
                      className="max-h-24 object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                    <div>
                      <h1 className="text-2xl font-bold text-orange-600 uppercase">Maqbool</h1>
                      <h3 className="text-sm font-bold uppercase text-stone-800">Building Material</h3>
                    </div>
                  </div>
                </div>
              )}

              {isMaknisa && (
                <div className="border-b border-stone-400 pb-3 mb-4 text-center space-y-2">
                  <img
                    src="/images/maknisa/logo.png"
                    alt={letterheadConfig.name}
                    className="mx-auto max-h-28 object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                  <div className="text-xs text-stone-600">
                    Deals in all kind of imported &amp; local sanitary materials
                  </div>
                </div>
              )}

              {isProguard && (
                <div className="border-b border-stone-400 pb-3 mb-4 flex justify-center">
                  <img
                    src="/images/proguard/logo.png"
                    alt={letterheadConfig.name}
                    className="max-h-24 object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                </div>
              )}

              {isMaazHassan && (
                <div className="border-b border-stone-400 pb-3 mb-4 flex justify-center">
                  <img
                    src="/images/maaz-hassan/header.png"
                    alt={letterheadConfig.name}
                    className="w-full max-h-28 object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 border-b-2 border-stone-800 pb-3 mb-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-wide uppercase">
                    {getInvoiceTitle(payable.transaction?.type)}
                  </h1>
                  <p className="text-xs sm:text-sm text-stone-600 mt-1 font-mono">
                    #{getInvoiceNumber(payable)}
                  </p>
                </div>
                <div className="flex flex-col items-start sm:items-end gap-1.5">
                  {statusBadge(payable.status)}
                  <div className="text-xs sm:text-sm text-stone-700 space-y-0.5 sm:text-right">
                    <div>
                      <span className="text-stone-500">Date </span>
                      <span className="font-medium">
                        {formatDate(payable.transaction?.date || payable.created_at)}
                      </span>
                    </div>
                    {paymentMode && (
                      <div>
                        <span className="text-stone-500">Payment </span>
                        <span className="font-medium capitalize">{paymentMode}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-stone-500">Type </span>
                      <span className="font-medium">{typeLabel(payable.transaction?.type)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-8 mb-5 text-sm">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-stone-500 mb-1.5">
                    Vendor
                  </p>
                  <p className="font-semibold text-base leading-snug">
                    {payable.accountPayable?.name || "Unknown Vendor"}
                  </p>
                  {payable.accountPayable?.number && (
                    <p className="text-stone-700 mt-1">Ph: {payable.accountPayable.number}</p>
                  )}
                  {payable.accountPayable?.city && (
                    <p className="text-stone-700">{payable.accountPayable.city}</p>
                  )}
                  {payable.accountPayable?.address && (
                    <p className="text-stone-600 text-xs mt-0.5 leading-relaxed">
                      {payable.accountPayable.address}
                    </p>
                  )}
                </div>
                <div className="sm:text-right space-y-1">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-stone-500 mb-1.5 sm:text-right">
                    Invoice Meta
                  </p>
                  {payable.accountPayable?.ap_id && (
                    <p>
                      <span className="text-stone-500">AP ID </span>
                      <span className="font-mono text-xs font-medium">
                        {payable.accountPayable.ap_id}
                      </span>
                    </p>
                  )}
                  {payable.transaction?.purchaser?.name && (
                    <p>
                      <span className="text-stone-500">Purchaser </span>
                      <span className="font-medium">{payable.transaction.purchaser.name}</span>
                    </p>
                  )}
                  {payable.transaction?.stock_destination && (
                    <p>
                      <span className="text-stone-500">Stock to </span>
                      <span className="font-medium capitalize">
                        {payable.transaction.stock_destination.replace(/_/g, " ")}
                      </span>
                    </p>
                  )}
                  {payable.transaction?.source_account?.name && (
                    <p>
                      <span className="text-stone-500">Paid from </span>
                      <span className="font-medium">{payable.transaction.source_account.name}</span>
                    </p>
                  )}
                  {payable.due_date && (
                    <p>
                      <span className="text-stone-500">Due </span>
                      <span className="font-medium">{formatDate(payable.due_date)}</span>
                    </p>
                  )}
                  <p>
                    <span className="text-stone-500">Recorded </span>
                    <span className="font-medium">{formatDate(payable.created_at)}</span>
                  </p>
                </div>
              </div>

              {lineRows.length > 0 ? (
                <div className="mb-4 overflow-x-auto border border-stone-300">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-stone-200/70 hover:bg-stone-200/70 border-stone-300">
                        <TableHead className="w-10 text-xs font-bold text-stone-800 h-9 px-2">#</TableHead>
                        <TableHead className="text-xs font-bold text-stone-800 h-9 px-2">
                          Description
                        </TableHead>
                        <TableHead className="text-xs font-bold text-stone-800 h-9 px-2 text-right">
                          Qty
                        </TableHead>
                        <TableHead className="text-xs font-bold text-stone-800 h-9 px-2">Unit</TableHead>
                        <TableHead className="text-xs font-bold text-stone-800 h-9 px-2 text-right">
                          Rate
                        </TableHead>
                        {showUnitPlusFreight && (
                          <TableHead className="text-xs font-bold text-stone-800 h-9 px-2 text-right">
                            Unit + Freight
                          </TableHead>
                        )}
                        <TableHead className="text-xs font-bold text-stone-800 h-9 px-2 text-right">
                          Disc
                        </TableHead>
                        <TableHead className="text-xs font-bold text-stone-800 h-9 px-2 text-right">
                          Amount
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lineRows.map((row) => (
                        <TableRow key={row.key} className="border-stone-200">
                          <TableCell className="px-2 py-2 text-xs text-stone-500 tabular-nums">
                            {row.sn}
                          </TableCell>
                          <TableCell className="px-2 py-2">
                            <div className="font-medium text-sm leading-snug">{row.name}</div>
                            {row.brand && (
                              <div className="text-[11px] text-stone-500">{row.brand}</div>
                            )}
                          </TableCell>
                          <TableCell className="px-2 py-2 text-right text-sm tabular-nums">
                            {row.quantity}
                          </TableCell>
                          <TableCell className="px-2 py-2 text-xs text-stone-600">{row.unit}</TableCell>
                          <TableCell className="px-2 py-2 text-right text-sm tabular-nums">
                            {formatCurrency(row.rate)}
                          </TableCell>
                          {showUnitPlusFreight && (
                            <TableCell className="px-2 py-2 text-right text-sm tabular-nums">
                              {row.hasFreight ? (
                                <span className="font-medium">
                                  {formatCurrency(row.unitPlusFreight)}
                                </span>
                              ) : (
                                <span className="text-stone-500">
                                  {formatCurrency(row.unitPlusFreight)}
                                </span>
                              )}
                            </TableCell>
                          )}
                          <TableCell className="px-2 py-2 text-right text-sm tabular-nums">
                            {row.lineDiscount > 0 ? (
                              <span className="text-red-700">-{formatDiscount(row.lineDiscount)}</span>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </TableCell>
                          <TableCell className="px-2 py-2 text-right text-sm font-semibold tabular-nums">
                            {formatCurrency(row.netAmount)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="mb-4 border border-dashed border-stone-300 px-3 py-4 text-center text-sm text-stone-500">
                  No product lines on this document
                </div>
              )}

              <div className="flex justify-end mb-6">
                <div className="w-full sm:w-72 border border-stone-400 bg-white/60 text-sm">
                  {(() => {
                    const txType = payable.transaction?.type;
                    const freight = getFreightMeta(payable);

                    if (txType === "advance_purchase_payment") {
                      const totalPaid = parseFloat(
                        String(payable.paid_amount ?? payable.total_amount ?? 0)
                      );
                      return (
                        <div className="flex justify-between px-3 py-2.5 font-semibold">
                          <span>Advance Amount</span>
                          <span className="tabular-nums text-emerald-800">
                            {formatCurrency(totalPaid)}
                          </span>
                        </div>
                      );
                    }

                    const goodsGross =
                      lineRows.length > 0
                        ? lineRows.reduce((s, r) => s + r.rate * r.quantity, 0)
                        : freight.baseTotal;
                    const totalDiscount = lineRows.reduce((s, r) => s + r.lineDiscount, 0);
                    const goodsNet = freight.baseTotal;

                    return (
                      <>
                        {lineRows.length > 0 && (
                          <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                            <span className="text-stone-600">Goods total</span>
                            <span className="tabular-nums font-medium">
                              {formatCurrency(goodsGross)}
                            </span>
                          </div>
                        )}
                        {totalDiscount > 0 && (
                          <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                            <span className="text-stone-600">Discount</span>
                            <span className="tabular-nums text-red-700">
                              -{formatDiscount(totalDiscount)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                          <span className="text-stone-600">Net goods</span>
                          <span className="tabular-nums font-medium">{formatCurrency(goodsNet)}</span>
                        </div>
                        {freight.freightAmount > 0 && (
                          <>
                            <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                              <span className="text-stone-600">
                                Freight
                                {freight.payer === "vendor"
                                  ? " (due on AP)"
                                  : freight.payer === "company"
                                    ? " (company paid)"
                                    : freight.payer === "client"
                                      ? " (client paid — not on AP)"
                                      : ""}
                              </span>
                              <span className="tabular-nums font-medium">
                                {formatCurrency(freight.freightAmount)}
                              </span>
                            </div>
                            {freight.payer === "company" &&
                              payable.transaction?.freight_source_account?.name && (
                              <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                                <span className="text-stone-600">Freight paid via</span>
                                <span className="tabular-nums text-xs font-medium">
                                  {payable.transaction.freight_source_account.name}
                                </span>
                              </div>
                            )}
                            {freight.payer === "vendor" && freight.freightRemaining > 0 && (
                              <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                                <span className="text-stone-600">Freight remaining</span>
                                <span className="tabular-nums text-amber-800">
                                  {formatCurrency(freight.freightRemaining)}
                                </span>
                              </div>
                            )}
                          </>
                        )}
                        <div className="flex justify-between px-3 py-1.5 border-b border-stone-200">
                          <span className="text-stone-600">Amount paid</span>
                          <span className="tabular-nums text-emerald-800 font-medium">
                            {formatCurrency(freight.basePaid)}
                          </span>
                        </div>
                        <div className="flex justify-between px-3 py-2.5 bg-stone-800 text-stone-50">
                          <span className="font-bold tracking-wide uppercase text-xs sm:text-sm">
                            Balance Due
                          </span>
                          <span className="font-bold text-base tabular-nums">
                            {formatCurrency(freight.totalOutstanding)}
                          </span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {(payable.description || payable.transaction?.description) && (
                <div className="mb-6 border-t border-stone-300 pt-3">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-stone-500 mb-1">
                    Notes
                  </p>
                  <p className="text-sm text-stone-700 whitespace-pre-wrap leading-relaxed">
                    {payable.description || payable.transaction?.description}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-6 mt-8 pt-2">
                <div className="pt-10 border-t border-stone-400 text-center">
                  <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                    Vendor signature
                  </p>
                </div>
                <div className="pt-10 border-t border-stone-400 text-center">
                  <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                    Authorized signature
                  </p>
                </div>
              </div>

              <div className="mt-6 pt-3 border-t border-stone-300 text-center text-[11px] text-stone-600 space-y-0.5">
                {letterheadConfig.address || letterheadConfig.city || letterheadConfig.taxNumber ? (
                  <>
                    {letterheadConfig.address ? <p>{letterheadConfig.address}</p> : null}
                    {letterheadConfig.city ? <p>{letterheadConfig.city}</p> : null}
                    {letterheadConfig.taxNumber ? <p>NTN: {letterheadConfig.taxNumber}</p> : null}
                    {isMaazHassan ? (
                      <>
                        <p>Contact: +923234198771</p>
                        <p>Email: Info.mazzhassanc&amp;s@gmail.com</p>
                      </>
                    ) : null}
                  </>
                ) : isAdilSteel ? (
                  <>
                    <p>Godown: Dera Chahal Opposite Elite Police Academy Bedian Road Lahore</p>
                    <p>Phone: 0333489944 (Jameel Siddique) · 03004835067 (Asif Noor)</p>
                  </>
                ) : isHafizDaniyal ? (
                  <>
                    <p>M-16 First Floor 11-12 K1 Commercial Zone Valancia Societu, Lahore</p>
                    <p>03009504048 / 03034046948</p>
                  </>
                ) : isMaqbool ? (
                  <>
                    <p>Phone: 03034046948</p>
                    <p>4th Floor Plaza No 1/1CCA Commercial · Near Jalal Sons Phase 5 DHA</p>
                  </>
                ) : isMaazHassan ? (
                  <>
                    <p>Contact: +923234198771</p>
                    <p>Email: Info.mazzhassanc&amp;s@gmail.com</p>
                  </>
                ) : (
                  <p>Thank you for your business</p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-6 text-center">
            <p className="text-muted-foreground">Payable not found</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

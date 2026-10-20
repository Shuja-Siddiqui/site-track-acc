import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  Package,
  Calendar,
  Hash,
} from "lucide-react";
import { CopyableId } from "@/components/ui/copyable-id";

interface InventoryHistoryRecord {
  id: string;
  product_id: string;
  product_name?: string | null;
  transaction_id: string;
  type: string;
  quantity_change: string;
  quantity_before: string;
  quantity_after: string;
  price_per_unit?: string;
  total_amount?: string;
  freight_amount?: string | number;
  freight_per_unit?: string;
  unit_with_freight?: string;
  freight_for_line?: string;
  total_with_freight?: string;
  notes?: string;
  stock_destination?: string;
  created_at: string;
  updated_at: string;
  transaction_type?: string;
  transaction_date?: string;
}

interface InventoryHistoryTableProps {
  history: InventoryHistoryRecord[];
  isLoading: boolean;
  /** Show product column (AR detail — many products per site). */
  showProduct?: boolean;
  title?: string;
  /**
   * When true, Movement uses quantity_change only (site lens on AR page).
   * Default false keeps product-page behaviour (warehouse before→after).
   */
  useSignedMovementOnly?: boolean;
}

function dispatchTypeRank(type: string | null | undefined) {
  const t = String(type || "").toLowerCase();
  // Newest-first: sale (later step) above purchase (earlier step)
  if (t.includes("sale") && !t.includes("return")) return 0;
  if (t.includes("purchase") && !t.includes("return")) return 1;
  if (t.includes("return")) return 2;
  return 3;
}

function isClientDispatchRow(row: InventoryHistoryRecord) {
  return (
    row.stock_destination === "client" ||
    String(row.type || "").toLowerCase().startsWith("dispatch_") ||
    String(row.notes || "").toLowerCase().includes("dispatched to client")
  );
}

/**
 * Newest first overall.
 * Client Dispatch: purchase happens before sale in real life, so with newest-first
 * the sale row sits above the purchase row.
 */
function sortInventoryHistory(rows: InventoryHistoryRecord[]) {
  return [...rows].sort((a, b) => {
    const ta = new Date(a.created_at).getTime() || 0;
    const tb = new Date(b.created_at).getTime() || 0;
    const aDispatch = isClientDispatchRow(a);
    const bDispatch = isClientDispatchRow(b);
    if (aDispatch && bDispatch && Math.abs(ta - tb) <= 120_000) {
      const ra = dispatchTypeRank(a.type);
      const rb = dispatchTypeRank(b.type);
      if (ra !== rb) return ra - rb;
    }
    return tb - ta;
  });
}

export function InventoryHistoryTable({
  history,
  isLoading,
  showProduct = false,
  title = "Inventory History",
  useSignedMovementOnly = false,
}: InventoryHistoryTableProps) {
  const orderedHistory = sortInventoryHistory(history);

  const formatCurrency = (amount: string | number | undefined | null) => {
    if (amount === undefined || amount === null || amount === "") return "-";
    const n = parseFloat(String(amount));
    if (!Number.isFinite(n)) return "-";
    return new Intl.NumberFormat("en-PK", {
      style: "currency",
      currency: "PKR",
      minimumFractionDigits: 2,
    }).format(n);
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  /**
   * Warehouse before→after when it changes (product page).
   * Client dispatch leaves warehouse qty unchanged (0→0) while stock moves at the client —
   * fall back to signed line qty from quantity_change / type.
   * AR page passes useSignedMovementOnly so Movement follows site lens in quantity_change.
   */
  const getSignedMovement = (record: InventoryHistoryRecord) => {
    const mapped = parseFloat(String(record.quantity_change ?? 0)) || 0;
    if (useSignedMovementOnly) {
      return mapped;
    }
    const before = parseFloat(String(record.quantity_before ?? NaN));
    const after = parseFloat(String(record.quantity_after ?? NaN));
    if (Number.isFinite(before) && Number.isFinite(after)) {
      const warehouseDelta = after - before;
      if (warehouseDelta !== 0) return warehouseDelta;
      // Prefer already-signed mapping from product-detail when warehouse didn't move
      if (mapped !== 0) return mapped;
    }
    if (mapped !== 0) return mapped;
    const txType = String(record.type || "").toLowerCase();
    const isOutbound =
      (txType.includes("sale") && !txType.includes("return")) ||
      txType === "purchase_return";
    const absQty = Math.abs(mapped);
    if (absQty > 0 && isOutbound) return -absQty;
    return mapped;
  };

  const isPurchaseRecord = (type: string | null | undefined) => {
    const t = String(type || "").toLowerCase();
    return t.includes("purchase") && !t.includes("return");
  };

  const getMovementTypeDetails = (signedQty: number) => {
    if (signedQty > 0) {
      return {
        color: "bg-emerald-100 text-emerald-800",
        icon: <TrendingUp className="w-4 h-4" />,
        label: "In",
      };
    }
    if (signedQty < 0) {
      return {
        color: "bg-red-100 text-red-800",
        icon: <TrendingDown className="w-4 h-4" />,
        label: "Out",
      };
    }
    return {
      color: "bg-gray-100 text-gray-800",
      icon: <Minus className="w-4 h-4" />,
      label: "No Change",
    };
  };

  const formatSignedQty = (signedQty: number) => {
    if (signedQty > 0) return `+${signedQty.toFixed(2)}`;
    return signedQty.toFixed(2);
  };

  if (isLoading) {
    return (
      <Card data-testid="inventory-history-card">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Package className="w-5 h-5" />
            <span>{title}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="inventory-history-card">
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Package className="w-5 h-5" />
          <span>{title}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {history.length === 0 ? (
          <div className="text-center py-8">
            <AlertTriangle className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No inventory history found</p>
            <p className="text-xs text-muted-foreground mt-1">
              Inventory movements will appear here when products are added or removed
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Transaction ID
                    </TableHead>
                    {showProduct && (
                      <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Product
                      </TableHead>
                    )}
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Type
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Movement
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Before
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      After
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Unit Rate
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Freight / Unit
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Unit + Freight
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Product Amount
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Total + Freight
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Date
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orderedHistory.map((record) => {
                    const signedQty = getSignedMovement(record);
                    const movementDetails = getMovementTypeDetails(signedQty);
                    const isPurchase = isPurchaseRecord(record.type);
                    return (
                      <TableRow
                        key={record.id}
                        className="hover:bg-muted/30 transition-colors"
                        data-testid={`history-row-${record.id}`}
                      >
                        <TableCell className="whitespace-nowrap">
                          <CopyableId id={record.transaction_id} />
                        </TableCell>
                        {showProduct && (
                          <TableCell className="whitespace-nowrap text-sm font-medium max-w-[160px] truncate">
                            {record.product_name || "-"}
                          </TableCell>
                        )}
                        <TableCell className="whitespace-nowrap">
                          <Badge variant="outline" className="capitalize">
                            {record.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <div
                              className={`w-8 h-8 rounded-full flex items-center justify-center ${movementDetails.color}`}
                            >
                              {movementDetails.icon}
                            </div>
                            <span className="text-sm font-medium text-foreground">
                              {formatSignedQty(signedQty)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          {record.quantity_before}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          {record.quantity_after}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm font-medium text-foreground text-right tabular-nums">
                          {record.price_per_unit ? formatCurrency(record.price_per_unit) : "-"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-right tabular-nums">
                          {isPurchase ? formatCurrency(record.freight_per_unit ?? "0") : "-"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm font-medium text-right tabular-nums">
                          {isPurchase && record.unit_with_freight
                            ? formatCurrency(record.unit_with_freight)
                            : record.price_per_unit
                              ? formatCurrency(record.price_per_unit)
                              : "-"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm font-medium text-foreground text-right tabular-nums">
                          {record.total_amount ? formatCurrency(record.total_amount) : "-"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm font-medium text-right tabular-nums">
                          {isPurchase && record.total_with_freight
                            ? formatCurrency(record.total_with_freight)
                            : record.total_amount
                              ? formatCurrency(record.total_amount)
                              : "-"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          <div className="flex items-center space-x-1">
                            <Calendar className="w-3 h-3" />
                            <span>{formatDate(record.created_at.toString())}</span>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden space-y-3">
              {orderedHistory.map((record) => {
                const signedQty = getSignedMovement(record);
                const movementDetails = getMovementTypeDetails(signedQty);
                const isPurchase = isPurchaseRecord(record.type);
                return (
                  <div key={record.id} className="border rounded-lg p-4 space-y-2 bg-card">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Transaction ID</span>
                      <CopyableId id={record.transaction_id} />
                    </div>
                    {showProduct && (
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">Product</span>
                        <span className="text-sm font-medium truncate max-w-[70%]">
                          {record.product_name || "-"}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="capitalize text-xs">
                        {record.type}
                      </Badge>
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center ${movementDetails.color}`}
                      >
                        {movementDetails.icon}
                      </div>
                      <span className="text-sm font-medium text-foreground">
                        {formatSignedQty(signedQty)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-sm pt-2 border-t">
                      <div>
                        <span className="text-xs text-muted-foreground">Before</span>
                        <div className="text-xs">{record.quantity_before}</div>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">After</span>
                        <div className="text-xs">{record.quantity_after}</div>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">Unit Rate</span>
                        <div className="text-xs font-medium">
                          {record.price_per_unit ? formatCurrency(record.price_per_unit) : "-"}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">Freight / Unit</span>
                        <div className="text-xs font-medium">
                          {isPurchase ? formatCurrency(record.freight_per_unit ?? "0") : "-"}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">Unit + Freight</span>
                        <div className="text-xs font-medium">
                          {isPurchase && record.unit_with_freight
                            ? formatCurrency(record.unit_with_freight)
                            : record.price_per_unit
                              ? formatCurrency(record.price_per_unit)
                              : "-"}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">Product Amount</span>
                        <div className="text-xs font-medium">
                          {record.total_amount ? formatCurrency(record.total_amount) : "-"}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <span className="text-xs text-muted-foreground">Total + Freight</span>
                        <div className="text-xs font-medium">
                          {isPurchase && record.total_with_freight
                            ? formatCurrency(record.total_with_freight)
                            : record.total_amount
                              ? formatCurrency(record.total_amount)
                              : "-"}
                        </div>
                      </div>
                    </div>
                    <div className="pt-2 border-t">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">Date</span>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Calendar className="w-3 h-3" />
                          {formatDate(record.created_at.toString())}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {history.length > 0 && (
          <div className="mt-4 pt-4 border-t border-border">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <div className="flex items-center space-x-4">
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-emerald-100 rounded-full"></div>
                  <span>In</span>
                </div>
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-red-100 rounded-full"></div>
                  <span>Out</span>
                </div>
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-gray-100 rounded-full"></div>
                  <span>No Change</span>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <Hash className="w-4 h-4" />
                <span>{history.length} records</span>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

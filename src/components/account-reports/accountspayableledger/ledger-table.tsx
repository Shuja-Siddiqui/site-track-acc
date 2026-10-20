import { useMemo } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getDispatchFreightSettlementApDebitCredit,
  isDispatchFreightSettlementType,
} from "@/lib/dispatch-freight-settlement-ledger";

export interface LedgerTransaction {
  id: string;
  date: string | null;
  description: string | null;
  // Use new transaction fields from backend
  total_amount?: string | number | null;
  paid_amount?: string | number | null;
  remaining_payment?: string | number | null;
  freight_amount?: string | number | null;
  freight_paid?: boolean | null;
  freight_source_account_id?: string | null;
  freight_source_account_name?: string | null;
  freight_source_account_number?: string | null;
  type?: string | null;
  created_at?: string | null;
}

export interface LedgerTableProps {
  openingBalance: number;
  transactions: LedgerTransaction[];
  isLoading: boolean;
  dateFrom?: string;
  emptyMessage?: string;
  onViewBook: (transactionId: string) => void;
}

export function AccountPayableLedgerTable({
  openingBalance,
  transactions,
  isLoading,
  dateFrom,
  emptyMessage = "No transactions found for the selected filters.",
  onViewBook,
}: LedgerTableProps) {
  const rows = useMemo(() => {
    let running = openingBalance || 0;
    const displayRows: Array<LedgerTransaction & {
      rowKind: "main" | "freight";
      debit: number;
      credit: number;
      balance: number;
      freight_paid?: boolean;
      freight_amount_num?: number;
      parentId?: string;
    }> = [];

    // Sort by date ascending, then by created_at (oldest first, newest last)
    // This ensures transactions on the same date are in chronological order
    const sorted = [...transactions].sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      if (da !== db) {
        return da - db; // Sort by date first
      }
      // If dates are the same, sort by created_at
      const ca = a.created_at ? new Date(a.created_at).getTime() : 0;
      const cb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return ca - cb;
    });

    sorted.forEach((tx) => {
      let debit = 0;
      let credit = 0;

      const settlement = getDispatchFreightSettlementApDebitCredit(tx);
      if (settlement) {
        debit = settlement.debit;
        credit = settlement.credit;
        if (debit === 0 && credit === 0) return;
      } else if (
        tx.type === "purchase" ||
        tx.type === "Purchase" ||
        tx.type === "PURCHASE" ||
        tx.type === "advance_purchase_inventory" ||
        tx.type === "dispatch_purchase" ||
        tx.type === "payable_advance" ||
        tx.type === "advance_purchase_payment" // Advance payment to vendor
      ) {
        // Purchase / advance purchase:
        // CREDIT = full invoice amount (total_amount)
        // DEBIT  = any paid_amount (advance/partial payment at purchase time)
        // For advance_purchase_payment: CREDIT = paid_amount (vendor owes us), DEBIT = 0
        const invoiceTotal = Number(tx.total_amount ?? 0) || 0;
        const advancePayment = Number(tx.paid_amount ?? 0) || 0;
        
        if (tx.type === "advance_purchase_payment") {
          // Advance payment: Debit = paid_amount (reduces what we owe, same as pay_able)
          debit = advancePayment;
          credit = 0;
        } else {
          credit = invoiceTotal;
          debit = advancePayment;
        }
      } else if (tx.type === "pay_able") {
        // Vendor payment transaction:
        // DEBIT = cash paid to vendor (paid_amount)
        const payment = Number(tx.paid_amount ?? 0) || 0;
        debit = payment;
        credit = 0;
      } else if (tx.type === "receive_able_vendor") {
        // Receipt from vendor transaction:
        // DEBIT = -(paid_amount) (NEGATIVE of receipt amount)
        // CREDIT = 0
        // This makes balance less negative (vendor owes us less)
        const receiptAmount = Number(tx.paid_amount ?? 0) || 0;
        debit = -(receiptAmount); // Negative of paid_amount
        credit = 0;
      } else if (tx.type === "purchase_return" || tx.type === "dispatch_purchase_return") {
        // Purchase return transaction:
        // NEW RULES: Debit = -(paid_amount), Credit = -(total_amount)
        // This shows reversal of the original purchase transaction
        const returnAmount = Number(tx.total_amount ?? 0) || 0;
        const paidAmount = Number(tx.paid_amount ?? 0) || 0;
        debit = -(paidAmount); // Negative of paid_amount
        credit = -(returnAmount); // Negative of total_amount
      } else {
        // Other transaction types are ignored for A/P ledger or treated as neutral
        const amt = Number(tx.total_amount ?? 0) || 0;
        if (amt > 0) {
          credit = amt;
        } else if (amt < 0) {
          debit = Math.abs(amt);
        }
      }

      // Calculate running balance: Previous Balance + CREDIT - DEBIT
      // (For A/P, positive balance means we owe vendor)
      running = running + credit - debit;

      displayRows.push({
        ...tx,
        rowKind: "main",
        debit,
        credit,
        balance: running,
      });

      // Settlements: party shares on the main row only — never expand freight_amount.
      if (isDispatchFreightSettlementType(tx.type)) return;

      const freightAmount = Number(tx.freight_amount ?? 0) || 0;
      const freightPaid = tx.freight_paid === true;
      const companyPaidFreight =
        freightPaid && !!(tx as any).freight_source_account_id;
      if (freightAmount > 0) {
        // Company-paid freight (cash out at purchase): debit+credit net zero.
        // Vendor freight (on AP): credit only — later pay_able debits settle it.
        // Never debit the freight row for vendor-cleared freight (would double-count pay_able).
        const freightDebit = companyPaidFreight ? freightAmount : 0;
        const freightCredit = freightAmount;
        running = running + freightCredit - freightDebit;
        displayRows.push({
          ...tx,
          id: `${tx.id}-freight`,
          rowKind: "freight",
          parentId: tx.id,
          date: tx.date,
          debit: freightDebit,
          credit: freightCredit,
          balance: running,
          freight_paid: freightPaid,
          freight_amount_num: freightAmount,
          description: companyPaidFreight
            ? `Freight Paid (${freightAmount.toFixed(2)})${
                tx.freight_source_account_name
                  ? ` — ${tx.freight_source_account_name}${
                      tx.freight_source_account_number
                        ? ` (#${tx.freight_source_account_number})`
                        : ""
                    }`
                  : ""
              }`
            : freightPaid
              ? `Freight (${freightAmount.toFixed(2)}) — settled via payment`
              : `Freight Remaining (${freightAmount.toFixed(2)})`,
        });
      }
    });
    return displayRows;
  }, [transactions, openingBalance]);

  const formatDate = (date: string | null) => {
    if (!date) return "-";
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const formatCurrency = (amount: number) => {
    if (amount === 0) return "0.00";
    const formatted = new Intl.NumberFormat("en-PK", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(amount));
    return formatted;
  };

  const formatCurrencyWithSign = (amount: number, isNegative: boolean = false) => {
    if (amount === 0) return "0.00";
    const formatted = formatCurrency(amount);
    return isNegative ? `-${formatted}` : formatted;
  };

  const formatBalance = (amount: number) => {
    if (amount === 0) return "0.00";
    const formatted = formatCurrency(amount);
    return amount < 0 ? `(${formatted})` : formatted;
  };

  const getBookReference = (tx: LedgerTransaction) => {
    if (
      tx.type === 'purchase' || 
      tx.type === 'Purchase' || 
      tx.type === 'PURCHASE' ||
      tx.type === 'payable_advance' ||
      tx.type === 'advance_purchase_inventory' ||
      tx.type === 'dispatch_purchase'
    ) {
      return `P# ${tx.id.substring(0, 6).toUpperCase()}`;
    } else if (
      tx.type === 'pay_able' || 
      tx.type === 'advance_purchase_payment' ||
      tx.type === 'advance_account_payable_payment'
    ) {
      return `B#${tx.id.substring(0, 5).toUpperCase()}`;
    } else if (tx.type === 'receive_able_vendor') {
      return `RC${tx.id.substring(0, 5).toUpperCase()}`;
    } else if (tx.type === 'purchase_return' || tx.type === 'dispatch_purchase_return') {
      return `PR${tx.id.substring(0, 4).toUpperCase()}`;
    }
    return tx.id.substring(0, 8).toUpperCase();
  };

  const getDescription = (tx: LedgerTransaction) => {
    if (tx.description) {
      return tx.description;
    }
    // Default descriptions based on type
    if (tx.type === 'purchase' || tx.type === 'Purchase' || tx.type === 'PURCHASE') {
      return 'Purchase Invoice';
    } else if (tx.type === 'payable_advance') {
      return 'Advance Payable';
    } else if (tx.type === 'advance_purchase_inventory') {
      return 'Advance Purchase';
    } else if (tx.type === 'dispatch_purchase') {
      return 'Dispatch Purchase';
    } else if (tx.type === 'advance_purchase_payment') {
      return 'Advance Payment to Vendor';
    } else if (tx.type === 'pay_able' || tx.type === 'advance_account_payable_payment') {
      return 'Paid vendor';
    } else if (tx.type === 'receive_able_vendor') {
      return 'Received from vendor';
    } else if (tx.type === 'purchase_return') {
      return 'Purchase Return';
    } else if (tx.type === 'dispatch_purchase_return') {
      return 'Dispatch Purchase Return';
    }
    return '-';
  };

  return (
    <Card>
      <CardContent className="p-4">
        {/* Opening Balance Display Above Table */}
        {!isLoading && (
          <div className="mb-4 p-3 bg-muted/50 rounded-lg border">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm font-medium text-muted-foreground">Opening Balance:</span>
                <span className={`ml-2 text-lg font-semibold ${
                  openingBalance > 0 
                    ? 'text-red-600 dark:text-red-400' 
                    : openingBalance < 0 
                    ? 'text-green-600 dark:text-green-400' 
                    : ''
                }`}>
                  {formatBalance(openingBalance || 0)}
                </span>
              </div>
          
            </div>
          </div>
        )}
      </CardContent>
      <CardContent className="p-0 pt-0">
        {isLoading ? (
          <div className="p-4 space-y-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="w-[120px]">DATE</TableHead>
                    <TableHead className="w-[120px]">BOOKS</TableHead>
                    <TableHead>DESCRIPTION</TableHead>
                    <TableHead className="text-right w-[130px]">DEBIT</TableHead>
                    <TableHead className="text-right w-[130px]">CREDIT</TableHead>
                    <TableHead className="text-right w-[130px]">BALANCE</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {/* Opening Balance Row */}
                  {!isLoading && (
                    <TableRow className="bg-muted/30 font-semibold">
                      <TableCell className="text-sm font-medium">Opening Balance</TableCell>
                      <TableCell className="text-sm">-</TableCell>
                      <TableCell className="text-sm">-</TableCell>
                      <TableCell className="text-right text-sm">-</TableCell>
                      <TableCell className="text-right text-sm">-</TableCell>
                      <TableCell className={`text-right font-semibold text-sm ${
                        openingBalance > 0 
                          ? 'text-red-600 dark:text-red-400' 
                          : openingBalance < 0 
                          ? 'text-green-600 dark:text-green-400' 
                          : ''
                      }`}>
                        {formatBalance(openingBalance || 0)}
                      </TableCell>
                    </TableRow>
                  )}
                  {rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="p-4">
                        <div
                          role="status"
                          className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
                        >
                          {emptyMessage}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((row) => (
                      <TableRow key={row.id} className={row.rowKind === "freight" ? "bg-muted/20" : ""}>
                        <TableCell className="text-sm">
                          {formatDate(row.date)}
                        </TableCell>
                        <TableCell className="text-sm">
                          {row.rowKind === "freight" ? (
                            <Button
                              size="sm"
                              variant="link"
                              className="h-auto p-0 text-blue-600 hover:text-blue-800"
                              onClick={() => onViewBook(row.parentId || row.id)}
                            >
                              {getBookReference({ ...row, id: row.parentId || row.id })}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="link"
                              className="h-auto p-0 text-blue-600 hover:text-blue-800"
                              onClick={() => onViewBook(row.id)}
                            >
                              {getBookReference(row)}
                            </Button>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          {row.rowKind === "freight" ? row.description : getDescription(row)}
                        </TableCell>
                        <TableCell className="text-right text-sm">
                          {(() => {
                            if (row.rowKind === "freight") {
                              return row.debit > 0 ? formatCurrency(row.debit) : "-";
                            }
                            if (row.type === "purchase_return" || row.type === "dispatch_purchase_return") {
                              const paidAmount = Number(row.paid_amount ?? 0) || 0;
                              if (paidAmount === 0) return "-";
                              return formatCurrencyWithSign(Math.abs(row.debit), true);
                            }
                            if (row.type === "receive_able_vendor") {
                              const receiptAmount = Number(row.paid_amount ?? 0) || 0;
                              if (receiptAmount === 0) return "-";
                              return formatCurrencyWithSign(Math.abs(row.debit), true);
                            }
                            return row.debit > 0 ? formatCurrency(row.debit) : "-";
                          })()}
                        </TableCell>
                        <TableCell className="text-right text-sm">
                          {(() => {
                            if (row.rowKind === "freight") {
                              return row.credit > 0 ? formatCurrency(row.credit) : "-";
                            }
                            if (row.type === "purchase_return" || row.type === "dispatch_purchase_return") {
                              const totalAmount = Number(row.total_amount ?? 0) || 0;
                              if (totalAmount === 0) return "-";
                              return formatCurrencyWithSign(Math.abs(row.credit), true);
                            }
                            return row.credit > 0 ? formatCurrency(row.credit) : "-";
                          })()}
                        </TableCell>
                        <TableCell className={`text-right font-medium text-sm ${
                          row.balance > 0 
                            ? 'text-red-600 dark:text-red-400' 
                            : row.balance < 0 
                            ? 'text-green-600 dark:text-green-400' 
                            : ''
                        }`}>
                          {formatBalance(row.balance)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden space-y-3 p-4">
              {/* Opening Balance Card */}
              {!isLoading && (
                <div className="border rounded-lg p-4 space-y-2 bg-muted/30">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Opening Balance</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t">
                    <div>
                      <div className="text-xs text-muted-foreground">DEBIT</div>
                      <div className="text-sm font-medium">-</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">CREDIT</div>
                      <div className="text-sm font-medium">-</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">BALANCE</div>
                      <div className={`text-sm font-semibold ${
                        openingBalance > 0 
                          ? 'text-red-600 dark:text-red-400' 
                          : openingBalance < 0 
                          ? 'text-green-600 dark:text-green-400' 
                          : ''
                      }`}>
                        {formatBalance(openingBalance || 0)}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {rows.length === 0 ? (
                <div
                  role="status"
                  className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  {emptyMessage}
                </div>
              ) : (
                rows.map((row) => (
                  <div key={row.id} className={`border rounded-lg p-4 space-y-2 ${row.rowKind === "freight" ? "bg-muted/20" : "bg-card"}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{formatDate(row.date)}</span>
                      <Button
                        size="sm"
                        variant="link"
                        className="h-auto p-0 text-blue-600 hover:text-blue-800 text-xs"
                        onClick={() => onViewBook(row.rowKind === "freight" ? (row.parentId || row.id) : row.id)}
                      >
                        {getBookReference({ ...row, id: row.rowKind === "freight" ? (row.parentId || row.id) : row.id })}
                      </Button>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {row.rowKind === "freight" ? row.description : getDescription(row)}
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t">
                      <div>
                        <div className="text-xs text-muted-foreground">DEBIT</div>
                        <div className="text-sm font-medium">
                          {(() => {
                            if (row.rowKind === "freight") {
                              return row.debit > 0 ? formatCurrency(row.debit) : "-";
                            }
                            if (row.type === "purchase_return" || row.type === "dispatch_purchase_return") {
                              const paidAmount = Number(row.paid_amount ?? 0) || 0;
                              if (paidAmount === 0) return "-";
                              return formatCurrencyWithSign(Math.abs(row.debit), true);
                            }
                            if (row.type === "receive_able_vendor") {
                              const receiptAmount = Number(row.paid_amount ?? 0) || 0;
                              if (receiptAmount === 0) return "-";
                              return formatCurrencyWithSign(Math.abs(row.debit), true);
                            }
                            return row.debit > 0 ? formatCurrency(row.debit) : "-";
                          })()}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">CREDIT</div>
                        <div className="text-sm font-medium">
                          {(() => {
                            if (row.rowKind === "freight") {
                              return row.credit > 0 ? formatCurrency(row.credit) : "-";
                            }
                            if (row.type === "purchase_return" || row.type === "dispatch_purchase_return") {
                              const totalAmount = Number(row.total_amount ?? 0) || 0;
                              if (totalAmount === 0) return "-";
                              return formatCurrencyWithSign(Math.abs(row.credit), true);
                            }
                            return row.credit > 0 ? formatCurrency(row.credit) : "-";
                          })()}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">BALANCE</div>
                        <div className={`text-sm font-medium ${
                          row.balance > 0 
                            ? 'text-red-600 dark:text-red-400' 
                            : row.balance < 0 
                            ? 'text-green-600 dark:text-green-400' 
                            : ''
                        }`}>
                          {formatBalance(row.balance)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}


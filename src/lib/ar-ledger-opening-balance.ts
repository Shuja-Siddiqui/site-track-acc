/** Shared A/R ledger opening-balance logic for site and agency scopes. */

import {
  getDispatchFreightSettlementArDebitCredit,
  isDispatchFreightSettlementType,
} from "@/lib/dispatch-freight-settlement-ledger";
import { decodeFreightPayer } from "@/lib/freight-payer";

/** Purchase / AP-side types that may be tagged to an AR site for filters only. */
const AP_SIDE_TYPES = new Set([
  "purchase",
  "Purchase",
  "PURCHASE",
  "advance_purchase_inventory",
  "purchase_return",
  "dispatch_purchase",
  "dispatch_purchase_return",
  "payable_advance",
  "advance_purchase_payment",
  "pay_able",
  "receive_able_vendor",
]);

export function isArLedgerTransaction(tx: { type?: string | null }): boolean {
  if (!tx.type) return false;
  return !AP_SIDE_TYPES.has(tx.type);
}

export function getArLedgerDebitCredit(tx: any): { debit: number; credit: number } {
  const settlement = getDispatchFreightSettlementArDebitCredit(tx);
  if (settlement) return settlement;

  let debit = 0;
  let credit = 0;

  if (
    tx.type === "sale" ||
    tx.type === "Sale" ||
    tx.type === "SALE" ||
    tx.type === "receivable_advance" ||
    tx.type === "advance_sale_inventory" ||
    tx.type === "advance_sale_payment" ||
    tx.type === "dispatch_sale"
  ) {
    const invoiceTotal = Number(tx.total_amount ?? 0) || 0;
    const paid = Number(tx.paid_amount ?? 0) || 0;
    if (tx.type === "advance_sale_payment") {
      debit = 0;
      credit = paid;
    } else {
      debit = invoiceTotal;
      credit = paid;
    }
  } else if (
    tx.type === "receive_able" ||
    tx.type === "advance_account_receivable_payment"
  ) {
    credit = Number(tx.paid_amount ?? 0) || 0;
    debit = 0;
  } else if (tx.type === "pay_able_client") {
    debit = Number(tx.paid_amount ?? 0) || 0;
    credit = 0;
  } else if (tx.type === "sale_return" || tx.type === "dispatch_sale_return") {
    const returnAmount = Number(tx.total_amount ?? 0) || 0;
    const paidAmount = Number(tx.paid_amount ?? 0) || 0;
    debit = -returnAmount;
    credit = -paidAmount;
  } else {
    // Unknown AR-related type: use same book columns as AP ledger
    const amt = Number(tx.total_amount ?? 0) || 0;
    if (amt > 0) debit = amt;
    else if (amt < 0) credit = Math.abs(amt);
  }

  return { debit, credit };
}

/**
 * Freight on sales only — purchase freight belongs on AP ledger.
 *
 * Payer rules (same as freight-payer.ts):
 * - unpaid / vendor: client owes freight → debit only ("Freight Remaining")
 * - company (paid + source): company paid carrier; client still reimburses → debit only
 *   (reimbursement lands as credit via sale paid_amount / receipts — do NOT net-zero here)
 * - client (paid, no source): client paid transporter → debit+credit net zero (not on AR)
 */
export function getArFreightDebitCredit(tx: any): {
  freightDebit: number;
  freightCredit: number;
  freightAmount: number;
  freightPaid: boolean;
  /** Short label for the freight sub-row */
  freightLabel: string;
} | null {
  if (!isArLedgerTransaction(tx)) return null;
  // Settlements never expand freight_amount as a Freight Remaining sub-row.
  if (isDispatchFreightSettlementType(tx.type)) return null;
  // Sale-return freight is company/client logistics (cash / P/L) — not billed on AR.
  // Expanding it here made ledger closing diverge from account_receivables.balance.
  if (tx.type === "sale_return" || tx.type === "dispatch_sale_return") return null;
  const freightAmount = Number(tx.freight_amount ?? 0) || 0;
  if (freightAmount <= 0) return null;

  const payer = decodeFreightPayer(tx);

  // Client paid transporter directly — net zero on AR (not billed).
  if (payer === "client") {
    return {
      freightAmount,
      freightPaid: true,
      freightDebit: freightAmount,
      freightCredit: freightAmount,
      freightLabel: `Freight Paid by client (${freightAmount.toFixed(2)})`,
    };
  }

  // Company paid carrier: still bill client for reimbursement (debit only).
  // Reimbursement credits come from sale paid_amount / receipts — do not net-zero here.
  if (payer === "company") {
    const goods = Number(tx.total_amount ?? 0) || 0;
    const paid = Number(tx.paid_amount ?? 0) || 0;
    // Same-moment recovery: paid covered goods + freight on this invoice
    const recoveredWithSale = paid >= goods + freightAmount - 0.02;
    return {
      freightAmount,
      freightPaid: true,
      freightDebit: freightAmount,
      freightCredit: 0,
      freightLabel: recoveredWithSale
        ? `Freight (company paid — recovered with sale) (${freightAmount.toFixed(2)})`
        : `Freight (company paid — due from client) (${freightAmount.toFixed(2)})`,
    };
  }

  // Unpaid / vendor-billed on sale → Freight Remaining
  return {
    freightAmount,
    freightPaid: false,
    freightDebit: freightAmount,
    freightCredit: 0,
    freightLabel: `Freight Remaining (${freightAmount.toFixed(2)})`,
  };
}

const DISPATCH_FREIGHT_MATCH_MS = 120_000; // same dispatch moment (~2 min)

function sameArSite(
  a: { account_receivable_id?: string | null },
  b: { account_receivable_id?: string | null }
): boolean {
  if (!a.account_receivable_id || !b.account_receivable_id) return true;
  return a.account_receivable_id === b.account_receivable_id;
}

function txTimeMs(tx: { created_at?: string | null; date?: string | null }): number {
  return new Date(tx.created_at || tx.date || 0).getTime();
}

/**
 * Older dispatch flows stored freight only on the purchase while the sale had freight 0.
 * Overlay that purchase freight onto the matching sale so AR shows Freight under the same S# book.
 * Purchase rows themselves stay excluded from AR debit/credit.
 *
 * Modern purchase→client+sale already copies freight onto the sale. Do NOT overlay a later
 * dispatch's purchase freight onto an earlier zero-freight sale (that created the phantom
 * +100 Freight Remaining after a clean goods-only sale).
 */
export function attachDispatchPurchaseFreightToSales<T extends Record<string, any>>(
  transactions: T[]
): T[] {
  // Vendor- or company-paid dispatch freight is billed back to the client (not client-paid).
  const purchases = transactions.filter((t) => {
    if (
      t.type !== "advance_purchase_inventory" &&
      t.type !== "purchase" &&
      t.type !== "dispatch_purchase"
    ) {
      return false;
    }
    if (t.stock_destination !== "client") return false;
    const freightAmount = Number(t.freight_amount ?? 0) || 0;
    if (freightAmount <= 0) return false;
    const clientPaid = t.freight_paid === true && !t.freight_source_account_id;
    return !clientPaid;
  });

  const sales = transactions.filter((t) => {
    if (!isArLedgerTransaction(t)) return false;
    return (
      t.type === "sale" ||
      t.type === "advance_sale_inventory" ||
      t.type === "dispatch_sale"
    );
  });

  const usedPurchaseIds = new Set<string>();

  // Modern path: sale already carries freight — consume the matching purchase so it
  // cannot be overlaid onto a different (older) zero-freight sale in the 2‑min window.
  for (const p of purchases) {
    const pFr = Number(p.freight_amount ?? 0) || 0;
    const pTime = txTimeMs(p);
    const alreadyOnSale = sales.some((s) => {
      if (!sameArSite(p, s)) return false;
      const sFr = Number(s.freight_amount ?? 0) || 0;
      if (Math.abs(sFr - pFr) > 0.02) return false;
      return Math.abs(txTimeMs(s) - pTime) <= DISPATCH_FREIGHT_MATCH_MS;
    });
    if (alreadyOnSale) usedPurchaseIds.add(p.id);
  }

  // Legacy path: attach remaining purchase freight to the closest zero-freight sale.
  const overlayBySaleId = new Map<string, T>();
  for (const p of purchases) {
    if (usedPurchaseIds.has(p.id)) continue;
    const pTime = txTimeMs(p);
    let best: { sale: (typeof sales)[0]; dist: number } | null = null;
    for (const s of sales) {
      if (overlayBySaleId.has(s.id)) continue;
      if ((Number(s.freight_amount ?? 0) || 0) > 0) continue;
      if (!sameArSite(p, s)) continue;
      const dist = Math.abs(txTimeMs(s) - pTime);
      if (dist > DISPATCH_FREIGHT_MATCH_MS) continue;
      if (!best || dist < best.dist) best = { sale: s, dist };
    }
    if (!best) continue;
    usedPurchaseIds.add(p.id);
    overlayBySaleId.set(best.sale.id, p);
  }

  return transactions.map((tx) => {
    const match = overlayBySaleId.get(tx.id);
    if (!match) return tx;
    return {
      ...tx,
      // Client still owes reimbursement → show as Freight Remaining under sale book
      freight_amount: match.freight_amount,
      freight_paid: false,
      freight_source_account_id: null,
    };
  });
}

export function computeArOpeningBalanceFromTransactions(
  prevTx: any[],
  initialBalance: number
): number {
  let openingBalance = initialBalance;

  if (prevTx.length === 0) {
    return openingBalance;
  }

  const arTx = prevTx.filter(isArLedgerTransaction);

  arTx.sort((a, b) => {
    const da = a.date ? new Date(a.date).getTime() : 0;
    const db = b.date ? new Date(b.date).getTime() : 0;
    if (da !== db) return da - db;
    const ca = a.created_at ? new Date(a.created_at).getTime() : 0;
    const cb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return ca - cb;
  });

  arTx.forEach((tx) => {
    const { debit, credit } = getArLedgerDebitCredit(tx);
    openingBalance += debit - credit;

    const freight = getArFreightDebitCredit(tx);
    if (freight) {
      // Same rule as on-screen rows: balance += debit - credit
      // (company-paid freight is debit-only so reimbursement in paid_amount nets correctly)
      openingBalance += freight.freightDebit - freight.freightCredit;
    }
  });

  return openingBalance;
}

export function buildArLedgerTransactionParams(
  filters: {
    report_mode: string;
    agency_id?: string;
    account_receivable_id?: string;
    company_id?: string;
    product_id?: string;
    date_from?: string;
    date_to?: string;
  },
  withDates: boolean
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.report_mode === "agency") {
    if (filters.agency_id) params.set("agency_id", filters.agency_id);
  } else if (filters.account_receivable_id) {
    params.set("account_receivable_id", filters.account_receivable_id);
  }
  if (filters.company_id) {
    params.set("company_id", filters.company_id);
  }
  if (withDates && filters.date_from && filters.date_to) {
    params.set("date_from", filters.date_from);
    params.set("date_to", filters.date_to);
  }
  if (filters.product_id) {
    params.set("product_id", filters.product_id);
  }
  return params;
}

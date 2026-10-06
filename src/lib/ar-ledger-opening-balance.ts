/** Shared A/R ledger opening-balance logic for site and agency scopes. */

export function computeArOpeningBalanceFromTransactions(
  prevTx: any[],
  initialBalance: number
): number {
  let openingBalance = initialBalance;

  if (prevTx.length === 0) {
    return openingBalance;
  }

  prevTx.sort((a, b) => {
    const da = a.date ? new Date(a.date).getTime() : 0;
    const db = b.date ? new Date(b.date).getTime() : 0;
    if (da !== db) return da - db;
    const ca = a.created_at ? new Date(a.created_at).getTime() : 0;
    const cb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return ca - cb;
  });

  prevTx.forEach((tx) => {
    let debit = 0;
    let credit = 0;

    if (
      tx.type === "sale" ||
      tx.type === "Sale" ||
      tx.type === "SALE" ||
      tx.type === "receivable_advance" ||
      tx.type === "advance_sale_inventory" ||
      tx.type === "advance_sale_payment"
    ) {
      const invoiceTotal = Number(tx.total_amount ?? 0) || 0;
      const paid = Number(tx.paid_amount ?? 0) || 0;
      debit = invoiceTotal;
      credit = paid;
    } else if (tx.type === "receive_able") {
      credit = Number(tx.paid_amount ?? 0) || 0;
    } else if (tx.type === "pay_able_client") {
      debit = Number(tx.paid_amount ?? 0) || 0;
    } else if (tx.type === "sale_return") {
      credit = Number(tx.total_amount ?? 0) || 0;
    }

    openingBalance += debit - credit;

    const freightAmount = Number(tx.freight_amount ?? 0) || 0;
    const freightPaid = tx.freight_paid === true;
    if (freightAmount > 0 && !freightPaid) {
      openingBalance += freightAmount;
    }
  });

  return openingBalance;
}

export function buildArLedgerTransactionParams(
  filters: {
    report_mode: string;
    agency_id?: string;
    account_receivable_id?: string;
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
  if (withDates && filters.date_from && filters.date_to) {
    params.set("date_from", filters.date_from);
    params.set("date_to", filters.date_to);
  }
  if (filters.product_id) {
    params.set("product_id", filters.product_id);
  }
  return params;
}

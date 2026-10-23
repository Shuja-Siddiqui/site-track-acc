/** Ledger amounts for dispatch freight settlement rows (unique types, not description). */

export const DISPATCH_OUTBOUND_FREIGHT_SETTLEMENT =
  "dispatch_outbound_freight_settlement";
export const DISPATCH_RETURN_FREIGHT_SETTLEMENT =
  "dispatch_return_freight_settlement";
/** Legacy single type — kept for older rows only. */
export const DISPATCH_FREIGHT_SETTLEMENT_LEGACY = "dispatch_freight_settlement";

export type DispatchFreightShares = {
  total: number;
  company: number;
  client: number;
  vendor: number;
};

function n(v: string | number | null | undefined): number {
  return parseFloat(String(v ?? 0)) || 0;
}

function pickAmount(desc: string, key: string): number {
  const re = new RegExp(`${key}\\s+([\\d.]+)`, "i");
  const m = desc.match(re);
  return m ? parseFloat(m[1]) || 0 : 0;
}

/** Shares from description (audit / company-vendor amounts). */
export function parseDispatchFreightSettlementShares(
  description: string | null | undefined
): DispatchFreightShares | null {
  if (!description) return null;
  if (!/freight settlement/i.test(description)) return null;
  return {
    total: pickAmount(description, "total"),
    company: pickAmount(description, "company"),
    client: pickAmount(description, "client"),
    vendor: pickAmount(description, "vendor"),
  };
}

export function isDispatchOutboundFreightSettlement(type?: string | null): boolean {
  return type === DISPATCH_OUTBOUND_FREIGHT_SETTLEMENT;
}

export function isDispatchReturnFreightSettlement(type?: string | null): boolean {
  return type === DISPATCH_RETURN_FREIGHT_SETTLEMENT;
}

export function isDispatchFreightSettlementType(type?: string | null): boolean {
  return (
    type === DISPATCH_OUTBOUND_FREIGHT_SETTLEMENT ||
    type === DISPATCH_RETURN_FREIGHT_SETTLEMENT ||
    type === DISPATCH_FREIGHT_SETTLEMENT_LEGACY
  );
}

/**
 * Case 3 outbound: original purchase freight was client-paid.
 * AP is residual-only (no full clear); AR still refunds co+ve overpay.
 * Matches old + new description tags.
 */
export function isOutboundResidualOnlyNoClear(tx: {
  description?: string | null;
}): boolean {
  const d = tx.description || "";
  return (
    /residual AP only \(client paid original/i.test(d) ||
    /residual only \(client paid original; no clear\)/i.test(d)
  );
}

/** Case 2 outbound: company paid purchase freight — clear AR only; residual AP. */
export function isOutboundCompanyPaidResidualAp(tx: {
  description?: string | null;
}): boolean {
  return /cleared AR only \(company paid original; residual AP/i.test(
    tx.description || ""
  );
}

/** Outbound rows where AP must not use full clear amount. */
export function isOutboundApResidualOnly(tx: {
  description?: string | null;
}): boolean {
  return (
    isOutboundResidualOnlyNoClear(tx) || isOutboundCompanyPaidResidualAp(tx)
  );
}

/**
 * Original client share for ledger display.
 * Prefer description (`client 60.00`) — immutable. Do NOT use remaining_payment:
 * receipts allocate against remaining_payment and zero it, which would erase the
 * AR debit while the receipt credit still shows (running balance goes wrong).
 * remaining_payment stays the open-balance field for FIFO allocation only.
 */
export function getSettlementClientShare(tx: {
  type?: string | null;
  remaining_payment?: string | number | null;
  description?: string | null;
}): number {
  const shares = parseDispatchFreightSettlementShares(tx.description);
  if (shares && shares.client > 0) return shares.client;
  // Fallback for malformed/legacy rows without a parseable description
  if (
    isDispatchOutboundFreightSettlement(tx.type) ||
    isDispatchReturnFreightSettlement(tx.type)
  ) {
    return n(tx.remaining_payment);
  }
  return shares?.client ?? 0;
}

/**
 * Company share on vendor bill when company > 0 and not paid from bank/cash.
 * `freight_paid === true` on these rows means company paid from bank.
 */
export function isCompanyShareOnVendorBill(tx: {
  freight_paid?: boolean | null;
}): boolean {
  return tx.freight_paid !== true;
}

/** Company share that stays on the vendor bill (not paid from bank/cash). */
export function getSettlementCompanyOnBillShare(tx: {
  freight_paid?: boolean | null;
  description?: string | null;
}): number {
  if (!isCompanyShareOnVendorBill(tx)) return 0;
  const shares = parseDispatchFreightSettlementShares(tx.description);
  return shares && shares.company > 0 ? shares.company : 0;
}

function companyOnBillAmount(tx: {
  freight_paid?: boolean | null;
  description?: string | null;
}): number {
  return getSettlementCompanyOnBillShare(tx);
}

/**
 * A/R impact by unique type:
 * - outbound: credit = cleared form outbound (total_amount), debit = client share
 * - return: debit = client share only
 * - legacy: debit = client from description (old behaviour)
 */
export function getDispatchFreightSettlementArDebitCredit(tx: {
  type?: string | null;
  description?: string | null;
  total_amount?: string | number | null;
  remaining_payment?: string | number | null;
  freight_paid?: boolean | null;
}): { debit: number; credit: number } | null {
  if (!isDispatchFreightSettlementType(tx.type)) return null;

  if (isDispatchOutboundFreightSettlement(tx.type)) {
    // Case 3 + company bank/AP: company slice of client refund settled off AR
    // (cash or vendor bill) — AR credit left is vendor share only.
    if (
      isOutboundResidualOnlyNoClear(tx) &&
      (tx.freight_paid === true ||
        /company on vendor bill/i.test(tx.description || ""))
    ) {
      const shares = parseDispatchFreightSettlementShares(tx.description);
      const client = getSettlementClientShare(tx);
      const vendor = shares && shares.vendor > 0 ? shares.vendor : 0;
      return { debit: client, credit: client + vendor };
    }
    // Case 2 + company on vendor bill: keep company slice on AR (TB wash with AP+PL).
    // Credit only client+vendor clears; company-bank path still credits full total.
    if (
      isOutboundCompanyPaidResidualAp(tx) &&
      /company on vendor bill/i.test(tx.description || "")
    ) {
      const shares = parseDispatchFreightSettlementShares(tx.description);
      const client = getSettlementClientShare(tx);
      const vendor = shares && shares.vendor > 0 ? shares.vendor : 0;
      return { debit: client, credit: client + vendor };
    }
    // Case 1 clear, Case 2 company-bank clear, or Case 3 default: debit client, credit full
    return {
      debit: getSettlementClientShare(tx),
      credit: n(tx.total_amount),
    };
  }

  if (isDispatchReturnFreightSettlement(tx.type)) {
    return {
      debit: getSettlementClientShare(tx),
      credit: 0,
    };
  }

  // Legacy dispatch_freight_settlement
  const shares = parseDispatchFreightSettlementShares(tx.description);
  if (!shares) return { debit: 0, credit: 0 };
  if (/^Outbound freight settlement/i.test(tx.description || "")) {
    return { debit: shares.client, credit: shares.total };
  }
  return { debit: shares.client > 0 ? shares.client : 0, credit: 0 };
}

/**
 * A/P impact by unique type:
 * - Case 1 outbound: debit = clear total; credit = company-on-bill + client remittance
 *   (vendor share absorbed; company bank share already paid in cash — not credited here)
 * - Case 2/3 outbound: residual AP only — vendor debit, company-on-bill credit
 * - return: debit = vendor share, credit = company on vendor bill
 */
export function getDispatchFreightSettlementApDebitCredit(tx: {
  type?: string | null;
  description?: string | null;
  freight_paid?: boolean | null;
  total_amount?: string | number | null;
  remaining_payment?: string | number | null;
}): { debit: number; credit: number } | null {
  if (!isDispatchFreightSettlementType(tx.type)) return null;

  const shares = parseDispatchFreightSettlementShares(tx.description);
  const companyCredit = companyOnBillAmount(tx);

  if (isDispatchOutboundFreightSettlement(tx.type)) {
    // Case 2/3: residual AP only — vendor debit, company-on-bill credit (not full clear)
    if (isOutboundApResidualOnly(tx)) {
      const vendorDebit = shares && shares.vendor > 0 ? shares.vendor : 0;
      // Case 2: company already paid on purchase — not on bill (no second cash / expense-only)
      const noOutboundCompanyCash =
        /no outbound company cash|company expense recognized;\s*no outbound cash/i.test(
          tx.description || ""
        );
      return {
        debit: vendorDebit,
        credit: noOutboundCompanyCash ? 0 : companyCredit,
      };
    }
    // Case 1: remittance to vendor = company (on bill) + client (collect then pay vendor)
    const clientRemittance = getSettlementClientShare(tx);
    return {
      debit: n(tx.total_amount),
      credit: companyCredit + clientRemittance,
    };
  }

  if (isDispatchReturnFreightSettlement(tx.type)) {
    const vendorDebit = shares && shares.vendor > 0 ? shares.vendor : 0;
    return { debit: vendorDebit, credit: companyCredit };
  }

  // Legacy
  if (!shares) return { debit: 0, credit: 0 };
  if (/^Outbound freight settlement/i.test(tx.description || "")) {
    return { debit: shares.total, credit: companyCredit };
  }
  return {
    debit: shares.vendor > 0 ? shares.vendor : 0,
    credit: companyCredit,
  };
}

/** Who paid freight — stored as freight_paid + freight_source_account_id (no DB column). */
export type FreightPayer = "vendor" | "company" | "client";

export function decodeFreightPayer(tx: {
  freight_amount?: string | number | null;
  freight_paid?: boolean | null;
  freight_source_account_id?: string | null;
}): FreightPayer | null {
  const amount = Number(tx.freight_amount ?? 0) || 0;
  if (amount <= 0) return null;
  if (tx.freight_paid !== true) return "vendor";
  if (tx.freight_source_account_id) return "company";
  return "client";
}

export function getFreightPayerLabel(payer: FreightPayer | null): string {
  if (!payer) return "—";
  if (payer === "vendor") return "Vendor";
  if (payer === "company") return "Company";
  return "Client";
}

/** Dispatch + sale: client reimburses freight when vendor or company paid it upfront. */
export function shouldBillDispatchFreightToClient(payer: FreightPayer | null): boolean {
  return payer === "vendor" || payer === "company";
}

export function shouldBillDispatchFreightToClientFromTx(tx: {
  freight_amount?: string | number | null;
  freight_paid?: boolean | null;
  freight_source_account_id?: string | null;
}): boolean {
  return shouldBillDispatchFreightToClient(decodeFreightPayer(tx));
}

export function getFreightPayerDescription(payer: FreightPayer | null): string {
  if (!payer) return "";
  if (payer === "vendor") {
    return "You owe the vendor for freight; client also owes you that freight amount";
  }
  if (payer === "company") return "Client owes you freight reimbursement";
  return "Client paid freight — no freight in your books";
}

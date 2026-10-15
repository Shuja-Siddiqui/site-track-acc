/** Who paid freight — stored as freight_paid + freight_source_account_id (no DB column). */
export type FreightPayer = "vendor" | "company" | "client";

/**
 * Encoding (no schema change):
 * - vendor: freight on vendor bill — we reimburse via AP (freight_paid=false)
 * - company: we pay transporter from cash/bank (freight_paid=true + source)
 * - client: client pays — no company books (freight_paid=true, no source)
 */
export function encodeFreightPayer(
  payer: FreightPayer,
  sourceAccountId?: string | null
): { freight_paid: boolean; freight_source_account_id: string | null } {
  if (payer === "vendor") {
    return { freight_paid: false, freight_source_account_id: null };
  }
  if (payer === "company") {
    return {
      freight_paid: true,
      freight_source_account_id: sourceAccountId || null,
    };
  }
  // client paid — no cash / AP / AR freight movement
  return { freight_paid: true, freight_source_account_id: null };
}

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

/** Sale invoices: transporter paid by company or client (unpaid = billed on AR). */
export function getSaleFreightPayerLabel(payer: FreightPayer | null): string {
  if (!payer) return "—";
  if (payer === "company") return "Company";
  if (payer === "client") return "Client";
  return "Unpaid";
}

export function getSaleFreightPayerDescription(payer: FreightPayer | null): string {
  if (!payer) return "";
  if (payer === "company") {
    return "Company paid freight from cash/bank — client owes reimbursement (in remaining)";
  }
  if (payer === "client") {
    return "Client paid the transporter directly — freight not on your books";
  }
  return "Freight billed to client (unpaid) — included in remaining AR";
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
    return "Vendor paid freight — you reimburse vendor (AP); client reimburses you (AR / receipt)";
  }
  if (payer === "company") {
    return "Company paid freight — client reimburses you (AR / receipt)";
  }
  return "Client paid the transporter directly — no freight on your AP or AR";
}

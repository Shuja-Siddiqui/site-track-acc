/**
 * Smoke: dashboard open-freight math (mirrors financial-summary-cards).
 * Run: node scripts/smoke-dashboard-freight.mjs
 */
import {
  getDispatchFreightSettlementApDebitCredit,
  getDispatchFreightSettlementArDebitCredit,
  getSettlementCompanyOnBillShare,
  isDispatchFreightSettlementType,
} from "../src/lib/dispatch-freight-settlement-ledger.ts";

const AP_FREIGHT = new Set(["purchase", "advance_purchase_inventory", "payable_advance"]);
const AR_FREIGHT = new Set([
  "sale",
  "advance_sale_inventory",
  "dispatch_sale",
  "receivable_advance",
]);

function billOpenApFreight(tx) {
  const remaining = +tx.remaining_payment || 0;
  if (remaining <= 0) return 0;
  if (tx.freight_paid === true) return 0;
  if (tx.freight_remaining != null && String(tx.freight_remaining) !== "") {
    return Math.max(0, +tx.freight_remaining || 0);
  }
  const freight = +tx.freight_amount || 0;
  if (freight <= 0) return 0;
  return Math.min(freight, remaining);
}

function billOpenArFreight(tx) {
  const remaining = +tx.remaining_payment || 0;
  if (remaining <= 0) return 0;
  const freight = +tx.freight_amount || 0;
  if (freight <= 0) return 0;
  if (tx.freight_paid === true && !tx.freight_source_account_id) return 0;
  if (tx.freight_remaining != null && String(tx.freight_remaining) !== "") {
    return Math.max(0, +tx.freight_remaining || 0);
  }
  return Math.min(freight, remaining);
}

/** Mirrors financial-summary-cards.computeOpenApFreight */
function computeOpenApFreight(txs) {
  const vendorIds = new Set();
  for (const tx of txs) {
    const apId = tx.account_payable_id;
    if (!apId) continue;
    if (AP_FREIGHT.has(tx.type) || isDispatchFreightSettlementType(tx.type)) {
      vendorIds.add(apId);
    }
  }
  let openFreight = 0;
  for (const apId of vendorIds) {
    let billOpen = 0;
    for (const tx of txs) {
      if (tx.account_payable_id !== apId) continue;
      if (!AP_FREIGHT.has(tx.type)) continue;
      billOpen += billOpenApFreight(tx);
    }
    let debitTotal = 0;
    let companyOnBill = 0;
    let openClientRemit = 0;
    for (const tx of txs) {
      if (tx.account_payable_id !== apId) continue;
      if (!isDispatchFreightSettlementType(tx.type)) continue;
      const dc = getDispatchFreightSettlementApDebitCredit(tx);
      if (dc) debitTotal += dc.debit;
      companyOnBill += getSettlementCompanyOnBillShare(tx);
      openClientRemit += Math.max(0, +tx.remaining_payment || 0);
    }
    const open = Math.max(0, billOpen - debitTotal) + companyOnBill + openClientRemit;
    openFreight += Math.max(0, open);
  }
  return Math.round(openFreight * 100) / 100;
}

/** Mirrors financial-summary-cards.computeOpenArFreight (remaining already net of receipts). */
function computeOpenArFreight(txs) {
  const clientIds = new Set();
  for (const tx of txs) {
    const arId = tx.account_receivable_id;
    if (!arId) continue;
    if (AR_FREIGHT.has(tx.type) || isDispatchFreightSettlementType(tx.type)) {
      clientIds.add(arId);
    }
  }
  let openFreight = 0;
  for (const arId of clientIds) {
    let billOpen = 0;
    for (const tx of txs) {
      if (tx.account_receivable_id !== arId) continue;
      if (!AR_FREIGHT.has(tx.type)) continue;
      billOpen += billOpenArFreight(tx);
    }
    let creditTotal = 0;
    let openSettlementClient = 0;
    for (const tx of txs) {
      if (tx.account_receivable_id !== arId) continue;
      if (!isDispatchFreightSettlementType(tx.type)) continue;
      const dc = getDispatchFreightSettlementArDebitCredit(tx);
      if (dc) creditTotal += dc.credit;
      openSettlementClient += Math.max(0, +tx.remaining_payment || 0);
    }
    const open = Math.max(0, billOpen - creditTotal) + openSettlementClient;
    openFreight += Math.max(0, open);
  }
  return Math.round(openFreight * 100) / 100;
}

function assertEq(label, got, want) {
  if (got !== want) {
    console.error(`FAIL ${label}: got ${got}, want ${want}`);
    process.exitCode = 1;
  } else {
    console.log(`OK   ${label}: ${got}`);
  }
}

const AP = "ap1";
const AR = "ar1";

// Case: freights paid / remaining zeroed by allocation → freight cards must be 0
{
  const txs = [
    {
      id: "p1",
      type: "purchase",
      account_payable_id: AP,
      remaining_payment: 0,
      freight_amount: 1000,
      freight_remaining: 0,
      freight_paid: false,
      created_at: "2026-01-01",
    },
    {
      id: "pay1",
      type: "pay_able",
      account_payable_id: AP,
      paid_amount: 1297,
      created_at: "2026-01-03",
    },
    {
      id: "s1",
      type: "sale",
      account_receivable_id: AR,
      remaining_payment: 0,
      freight_amount: 1500,
      freight_remaining: 0,
      freight_paid: false,
      created_at: "2026-01-01",
    },
    {
      id: "rcpt1",
      type: "receive_able",
      account_receivable_id: AR,
      paid_amount: 1500,
      created_at: "2026-01-03",
    },
    {
      id: "out1",
      type: "dispatch_outbound_freight_settlement",
      account_payable_id: AP,
      account_receivable_id: AR,
      total_amount: 1000,
      remaining_payment: 0, // receipt FIFO'd client share to 0
      freight_paid: true, // company share paid from bank — not on vendor bill
      description:
        "Outbound freight settlement | total 1000.00 | company 297.00 | client 1500.00 | vendor 0.00",
      created_at: "2026-01-02",
    },
  ];
  assertEq("paid books AP raw", computeOpenApFreight(txs), 0);
  assertEq("paid books AR raw", computeOpenArFreight(txs), 0);
}

// Case: settlement leaves client share unpaid (no receipt) → AR freight = client share
{
  const txs = [
    {
      id: "s1",
      type: "sale",
      account_receivable_id: AR,
      remaining_payment: 1500,
      freight_amount: 1500,
      freight_paid: false,
      created_at: "2026-01-01",
    },
    {
      id: "out1",
      type: "dispatch_outbound_freight_settlement",
      account_payable_id: AP,
      account_receivable_id: AR,
      total_amount: 1500,
      remaining_payment: 1500,
      freight_paid: false,
      description: "Outbound freight settlement | total 1500.00 | company 0.00 | client 1500.00 | vendor 0.00",
      created_at: "2026-01-02",
    },
  ];
  assertEq("unpaid client share AR", computeOpenArFreight(txs), 1500);
}

// Case: clear = client = 1500, receipt zeros settlement remaining → AR freight 0
{
  const txs = [
    {
      id: "s1",
      type: "sale",
      account_receivable_id: AR,
      remaining_payment: 0,
      freight_amount: 1500,
      freight_remaining: 0,
      freight_paid: false,
      created_at: "2026-01-01",
    },
    {
      id: "out1",
      type: "dispatch_outbound_freight_settlement",
      account_payable_id: AP,
      account_receivable_id: AR,
      total_amount: 1500,
      remaining_payment: 0,
      freight_paid: false,
      description: "Outbound freight settlement | total 1500.00 | company 0.00 | client 1500.00 | vendor 0.00",
      created_at: "2026-01-02",
    },
    {
      id: "rcpt1",
      type: "receive_able",
      account_receivable_id: AR,
      paid_amount: 1500,
      created_at: "2026-01-03",
    },
  ];
  assertEq("receipt clears client share AR", computeOpenArFreight(txs), 0);
}

// Case: return freight client share recovered by receipt (remaining 0) → AR freight 0
// Description still says client 60 (ledger debit); open freight must not use that.
{
  const txs = [
    {
      id: "s1",
      type: "dispatch_sale",
      account_receivable_id: AR,
      remaining_payment: 1100,
      freight_amount: 50,
      freight_paid: true,
      created_at: "2026-01-01",
    },
    {
      id: "ret1",
      type: "dispatch_return_freight_settlement",
      account_receivable_id: AR,
      total_amount: 60,
      remaining_payment: 0,
      freight_paid: true,
      description:
        "Return freight settlement | total 60.00 | company 0.00 | client 60.00 | vendor 0.00",
      created_at: "2026-01-02",
    },
  ];
  assertEq("recovered return freight AR", computeOpenArFreight(txs), 0);
}

// Case: AP company-on-bill residual unpaid (no leftover payment) → 297
{
  const txs = [
    {
      id: "p1",
      type: "purchase",
      account_payable_id: AP,
      remaining_payment: 1000,
      freight_amount: 1000,
      freight_paid: false,
      created_at: "2026-01-01",
    },
    {
      id: "out1",
      type: "dispatch_outbound_freight_settlement",
      account_payable_id: AP,
      account_receivable_id: AR,
      total_amount: 1000,
      remaining_payment: 0,
      freight_paid: false,
      description: "Outbound freight settlement | total 1000.00 | company 297.00 | client 0.00 | vendor 0.00",
      created_at: "2026-01-02",
    },
  ];
  assertEq("unpaid company-on-bill AP", computeOpenApFreight(txs), 297);
}

// Case: company-on-bill then payment soaks → 0
{
  const txs = [
    {
      id: "p1",
      type: "purchase",
      account_payable_id: AP,
      remaining_payment: 1000,
      freight_amount: 1000,
      freight_paid: false,
      created_at: "2026-01-01",
    },
    {
      id: "out1",
      type: "dispatch_outbound_freight_settlement",
      account_payable_id: AP,
      account_receivable_id: AR,
      total_amount: 1000,
      remaining_payment: 0,
      freight_paid: false,
      description: "Outbound freight settlement | total 1000.00 | company 297.00 | client 0.00 | vendor 0.00",
      created_at: "2026-01-02",
    },
    {
      id: "pay1",
      type: "pay_able",
      account_payable_id: AP,
      paid_amount: 1297,
      created_at: "2026-01-03",
    },
  ];
  // pay_able does not clear settlement company-on-bill in open-freight math;
  // company share stays open until settled on the bill side (freight_paid / books).
  assertEq("payment does not clear company-on-bill AP", computeOpenApFreight(txs), 297);
}

if (!process.exitCode) console.log("\nAll smoke checks passed.");

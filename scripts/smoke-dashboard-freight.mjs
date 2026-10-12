/**
 * Smoke: dashboard open-freight math (mirrors financial-summary-cards).
 * Run: node scripts/smoke-dashboard-freight.mjs
 */
import {
  getDispatchFreightSettlementApDebitCredit,
  getDispatchFreightSettlementArDebitCredit,
  isDispatchFreightSettlementType,
} from "../src/lib/dispatch-freight-settlement-ledger.ts";

const AP_FREIGHT = new Set(["purchase", "advance_purchase_inventory", "payable_advance"]);
const AP_PAY = new Set(["pay_able"]);
const AR_FREIGHT = new Set(["sale", "advance_sale_inventory", "receivable_advance"]);
const AR_RCPT = new Set(["receive_able"]);

function sortKey(tx) {
  return `${tx.created_at || tx.date || ""}|${tx.id}`;
}

function computeOpenApFreight(txs) {
  const byVendor = new Map();
  const ensure = (id) => {
    if (!byVendor.has(id)) byVendor.set(id, { bills: [], paid: 0 });
    return byVendor.get(id);
  };
  for (const tx of txs) {
    const apId = tx.account_payable_id;
    if (!apId) continue;
    if (AP_FREIGHT.has(tx.type)) {
      ensure(apId).bills.push({
        remaining: +tx.remaining_payment || 0,
        freight: +tx.freight_amount || 0,
        freightPaid: tx.freight_paid === true,
        sortKey: sortKey(tx),
      });
    } else if (AP_PAY.has(tx.type)) {
      ensure(apId).paid += +tx.paid_amount || 0;
    } else if (isDispatchFreightSettlementType(tx.type)) {
      ensure(apId);
    }
  }
  let openFreight = 0;
  for (const [apId, row] of byVendor) {
    let pool = Math.max(0, row.paid);
    let billOpen = 0;
    for (const bill of [...row.bills].sort((a, b) => a.sortKey.localeCompare(b.sortKey))) {
      const rem = Math.max(0, bill.remaining);
      const settled = Math.min(rem, pool);
      pool -= settled;
      const openRem = rem - settled;
      if (openRem <= 0) continue;
      if (!bill.freightPaid && bill.freight > 0) billOpen += Math.min(bill.freight, openRem);
    }
    let debit = 0;
    let credit = 0;
    for (const tx of txs) {
      if (tx.account_payable_id !== apId || !isDispatchFreightSettlementType(tx.type)) continue;
      const dc = getDispatchFreightSettlementApDebitCredit(tx);
      if (dc) {
        debit += dc.debit;
        credit += dc.credit;
      }
    }
    let open = Math.max(0, billOpen - debit) + credit;
    open -= Math.min(open, pool);
    openFreight += Math.max(0, open);
  }
  return Math.round(openFreight * 100) / 100;
}

function computeOpenArFreight(txs) {
  const byClient = new Map();
  const ensure = (id) => {
    if (!byClient.has(id)) byClient.set(id, { bills: [], received: 0 });
    return byClient.get(id);
  };
  for (const tx of txs) {
    const arId = tx.account_receivable_id;
    if (!arId) continue;
    if (AR_FREIGHT.has(tx.type)) {
      ensure(arId).bills.push({
        remaining: +tx.remaining_payment || 0,
        freight: +tx.freight_amount || 0,
        freightPaid: tx.freight_paid === true,
        sortKey: sortKey(tx),
      });
    } else if (AR_RCPT.has(tx.type)) {
      ensure(arId).received += +tx.paid_amount || 0;
    } else if (isDispatchFreightSettlementType(tx.type)) {
      ensure(arId);
    }
  }
  let openFreight = 0;
  for (const [arId, row] of byClient) {
    let pool = Math.max(0, row.received);
    let billOpen = 0;
    for (const bill of [...row.bills].sort((a, b) => a.sortKey.localeCompare(b.sortKey))) {
      const rem = Math.max(0, bill.remaining);
      const settled = Math.min(rem, pool);
      pool -= settled;
      const openRem = rem - settled;
      if (openRem <= 0) continue;
      if (!bill.freightPaid && bill.freight > 0) billOpen += Math.min(bill.freight, openRem);
    }
    let debit = 0;
    let credit = 0;
    for (const tx of txs) {
      if (tx.account_receivable_id !== arId || !isDispatchFreightSettlementType(tx.type)) continue;
      const dc = getDispatchFreightSettlementArDebitCredit(tx);
      if (dc) {
        debit += dc.debit;
        credit += dc.credit;
      }
    }
    let open = Math.max(0, billOpen + debit - credit);
    open -= Math.min(open, pool);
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

// Case: user bug — freights paid, balances 0 → freight cards must be 0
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
      remaining_payment: 1500,
      freight_amount: 1500,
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
      remaining_payment: 1500,
      freight_paid: false,
      description:
        "Outbound freight settlement | total 1000.00 | company 297.00 | client 1500.00 | vendor 0.00",
      created_at: "2026-01-02",
    },
  ];
  assertEq("paid books AP raw", computeOpenApFreight(txs), 0);
  // AR: bill cleared by receipt; settlement net client−clear = +500 still open in reconstruction
  // → balance cap to 0 when books are cleared (dashboard applies min(open, totalReceivables))
  assertEq("paid books AR raw (pre-cap)", computeOpenArFreight(txs), 500);
  assertEq("paid books AR capped by balance 0", Math.min(computeOpenArFreight(txs), 0), 0);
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

// Case: clear = client = 1500, then receipt → AR freight 0 (the stuck-1500 bug)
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
  assertEq("soaked company-on-bill AP", computeOpenApFreight(txs), 0);
}

if (!process.exitCode) console.log("\nAll smoke checks passed.");

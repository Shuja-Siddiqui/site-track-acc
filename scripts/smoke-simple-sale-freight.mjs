/**
 * Guard: dashboard open-freight + AR ledger helpers must not change for
 * simple sale / sale_return (no dispatch settlement types).
 * Run: node scripts/smoke-simple-sale-freight.mjs
 */
import {
  getArFreightDebitCredit,
  getArLedgerDebitCredit,
} from "../src/lib/ar-ledger-opening-balance.ts";
import {
  getDispatchFreightSettlementArDebitCredit,
  isDispatchFreightSettlementType,
} from "../src/lib/dispatch-freight-settlement-ledger.ts";
import { computeOpenArFreight } from "../src/components/dashboard-new/financial-summary-cards.tsx";

function assertEq(label, got, want) {
  const g = typeof got === "number" ? Math.round(got * 100) / 100 : got;
  const w = typeof want === "number" ? Math.round(want * 100) / 100 : want;
  if (g !== w) {
    console.error(`FAIL ${label}: got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`);
    process.exitCode = 1;
  } else {
    console.log(`OK   ${label}: ${JSON.stringify(g)}`);
  }
}

const AR = "ar-simple";

// ── Simple sale: unpaid freight remaining on invoice ─────────────────────────
{
  const sale = {
    id: "s1",
    type: "sale",
    account_receivable_id: AR,
    total_amount: 1000,
    paid_amount: 0,
    remaining_payment: 1100,
    freight_amount: 100,
    freight_paid: false,
    freight_remaining: 100,
    description: "Simple warehouse sale",
  };
  assertEq("simple sale not a settlement", isDispatchFreightSettlementType(sale.type), false);
  assertEq(
    "settlement helper ignores sale",
    getDispatchFreightSettlementArDebitCredit(sale),
    null
  );

  const { debit, credit } = getArLedgerDebitCredit(sale);
  assertEq("simple sale ledger debit (goods)", debit, 1000);
  assertEq("simple sale ledger credit (paid)", credit, 0);

  const frt = getArFreightDebitCredit(sale);
  assertEq("simple sale freight remaining debit", frt?.freightDebit, 100);
  assertEq("simple sale freight remaining credit", frt?.freightCredit, 0);

  assertEq(
    "dashboard open AR freight = unpaid sale freight",
    computeOpenArFreight([sale]),
    100
  );
}

// ── Simple sale: client-paid freight (net zero on AR) ────────────────────────
{
  const sale = {
    id: "s2",
    type: "sale",
    account_receivable_id: AR,
    total_amount: 1000,
    paid_amount: 0,
    remaining_payment: 1000,
    freight_amount: 80,
    freight_paid: true,
    freight_source_account_id: null, // client paid carrier
    description: "Client paid freight",
  };
  const frt = getArFreightDebitCredit(sale);
  assertEq("client-paid freight debit", frt?.freightDebit, 80);
  assertEq("client-paid freight credit (net zero)", frt?.freightCredit, 80);
  assertEq(
    "dashboard open AR freight ignores client-paid",
    computeOpenArFreight([sale]),
    0
  );
}

// ── Simple sale: company-paid freight still due from client ──────────────────
{
  const sale = {
    id: "s3",
    type: "sale",
    account_receivable_id: AR,
    total_amount: 1000,
    paid_amount: 0,
    remaining_payment: 1100,
    freight_amount: 100,
    freight_paid: true,
    freight_source_account_id: "cash-1",
    freight_remaining: 100,
    description: "Company paid freight",
  };
  const frt = getArFreightDebitCredit(sale);
  assertEq("company-paid freight debit only", frt?.freightDebit, 100);
  assertEq("company-paid freight credit", frt?.freightCredit, 0);
  // Company paid carrier but client still owes reimbursement → Freight (AR) open
  assertEq(
    "dashboard open AR freight includes company-paid reimbursement",
    computeOpenArFreight([sale]),
    100
  );
}

// ── Simple sale_return: negative goods debit ─────────────────────────────────
{
  const ret = {
    id: "sr1",
    type: "sale_return",
    account_receivable_id: AR,
    total_amount: 250,
    paid_amount: 0,
    remaining_payment: 0,
    freight_amount: 0,
    freight_paid: false,
    description: "Sale return of widget",
  };
  assertEq("sale_return not a settlement", isDispatchFreightSettlementType(ret.type), false);
  assertEq(
    "settlement helper ignores sale_return",
    getDispatchFreightSettlementArDebitCredit(ret),
    null
  );
  const { debit, credit } = getArLedgerDebitCredit(ret);
  assertEq("sale_return ledger debit", debit, -250);
  assertEq("sale_return ledger credit", credit, 0);
  assertEq("sale_return adds no open freight", computeOpenArFreight([ret]), 0);
}

// ── Mixed: simple sale + sale_return only (no dispatch settlement) ───────────
{
  const txs = [
    {
      id: "s1",
      type: "sale",
      account_receivable_id: AR,
      total_amount: 1000,
      paid_amount: 200,
      remaining_payment: 900,
      freight_amount: 100,
      freight_paid: false,
      freight_remaining: 100,
    },
    {
      id: "sr1",
      type: "sale_return",
      account_receivable_id: AR,
      total_amount: 100,
      paid_amount: 0,
      remaining_payment: 0,
      freight_amount: 0,
    },
    {
      id: "rcpt1",
      type: "receive_able",
      account_receivable_id: AR,
      paid_amount: 50,
    },
  ];
  assertEq(
    "mixed simple books open freight unchanged by return/receipt rows",
    computeOpenArFreight(txs),
    100
  );
  const saleDc = getArLedgerDebitCredit(txs[0]);
  assertEq("sale debit still invoice total", saleDc.debit, 1000);
  assertEq("sale credit still paid_amount", saleDc.credit, 200);
  const retDc = getArLedgerDebitCredit(txs[1]);
  assertEq("return debit still negative total", retDc.debit, -100);
}

if (!process.exitCode) console.log("\nSimple sale/sale-return guards passed.");

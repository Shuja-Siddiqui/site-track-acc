import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { X, Printer } from "lucide-react";

export interface AccountTransactionSlip {
  id: string;
  type: string;
  total_amount?: string | number | null;
  amount?: number | string;
  description?: string | null;
  created_at: string;
  source_account_id?: string | null;
  destination_account_id?: string | null;
  source_account_name?: string | null;
  source_account_number?: string | null;
  destination_account_name?: string | null;
  destination_account_number?: string | null;
  opening_balance?: string | number | null;
  closing_balance?: string | number | null;
  mode_of_payment?: string | null;
  paid_amount?: string | number | null;
  remaining_payment?: string | number | null;
  date?: string | null;
  purchase_invoice_number?: string | null;
  payment_invoice_number?: string | null;
  receipt_invoice_number?: string | null;
  sale_invoice_number?: string | null;
}

interface AccountTransactionSlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: AccountTransactionSlip | null;
  /** Account currently being viewed — used for Money in / Money out */
  currentAccountId?: string;
  currentAccountName?: string;
  formatCurrency: (amount: number | string | null | undefined) => string;
}

const TYPE_LABELS: Record<string, string> = {
  deposit: "Deposit",
  transfer: "Transfer",
  transfer_in: "Transfer In",
  transfer_out: "Transfer Out",
  purchase: "Purchase",
  purchase_return: "Purchase Return",
  sale: "Sale",
  sale_return: "Sale Return",
  advance_purchase_inventory: "Advance Purchase",
  advance_sale_payment: "Advance Receipt",
  advance_purchase_payment: "Advance Payment",
  advance_sale_inventory: "Advance Sale Stock",
  dispatch_purchase: "Dispatch Purchase",
  dispatch_sale: "Dispatch Sale",
  dispatch_purchase_return: "Dispatch Purchase Return",
  dispatch_sale_return: "Dispatch Sale Return",
  asset_purchase: "Asset Purchase",
  loan: "Loan",
  loan_return: "Loan Return",
  other_expense: "Expense",
  lost_and_damage: "Lost / Damage",
  pay_able: "Payment",
  receive_able: "Receipt",
  freight_paid: "Freight Paid",
  freight_recovered: "Freight Recovered",
  payroll: "Payroll",
  fixed_utility: "Utility",
  fixed_expense: "Fixed Expense",
  miscellaneous: "Miscellaneous",
};

const PAYMENT_LABELS: Record<string, string> = {
  check: "Cheque",
  cash: "Cash",
  bank_transfer: "Bank Transfer",
  pay_order: "Pay Order",
};

function typeLabel(type: string) {
  return TYPE_LABELS[type] || type.replace(/_/g, " ");
}

function paymentLabel(mode: string | null | undefined) {
  if (!mode) return null;
  return PAYMENT_LABELS[mode] || mode.replace(/_/g, " ");
}

function slipDate(date: string | null | undefined, fallback: string) {
  const raw = date || fallback;
  return new Date(raw).toLocaleDateString("en-PK", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function slipTime(date: string | null | undefined, fallback: string) {
  const raw = date || fallback;
  return new Date(raw).toLocaleTimeString("en-PK", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function amountValue(tx: AccountTransactionSlip): number {
  const raw = tx.paid_amount ?? tx.total_amount ?? tx.amount ?? 0;
  const n = typeof raw === "string" ? parseFloat(raw) : raw;
  return Number.isFinite(n) ? n : 0;
}

function moneyDirection(
  tx: AccountTransactionSlip,
  currentAccountId?: string
): "in" | "out" | "neutral" {
  if (!currentAccountId) return "neutral";
  const isDest = tx.destination_account_id === currentAccountId;
  const isSource = tx.source_account_id === currentAccountId;

  if (tx.type === "deposit" && isDest) return "in";
  if (tx.type === "transfer_in" && isDest) return "in";
  if (tx.type === "transfer_out" && isSource) return "out";
  if (tx.type === "receive_able" && isDest) return "in";
  if (tx.type === "pay_able" && isSource) return "out";
  if (tx.type === "freight_paid" && isSource) return "out";
  if (tx.type === "freight_recovered" && isDest) return "in";

  if (isDest && !isSource) return "in";
  if (isSource && !isDest) return "out";
  return "neutral";
}

function referenceNumber(tx: AccountTransactionSlip): string | null {
  return (
    tx.receipt_invoice_number ||
    tx.payment_invoice_number ||
    tx.purchase_invoice_number ||
    tx.sale_invoice_number ||
    null
  );
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function SlipRow({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: ReactNode;
  emphasize?: boolean;
}) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 border-b border-dashed border-stone-300 last:border-0">
      <span className="text-xs font-semibold uppercase tracking-wide text-stone-500 shrink-0">
        {label}
      </span>
      <span
        className={`text-right ${
          emphasize ? "text-base font-bold text-stone-900" : "text-sm font-medium text-stone-800"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function printRowHtml(label: string, value: string | null | undefined, bold = false) {
  if (!value) return "";
  return `
    <div class="row">
      <span class="label">${escapeHtml(label)}</span>
      <span class="value${bold ? " bold" : ""}">${escapeHtml(value)}</span>
    </div>
  `;
}

function openSlipPrintWindow(opts: {
  accountName: string;
  type: string;
  dateLine: string;
  direction: "in" | "out" | "neutral";
  amountText: string;
  paidHow: string | null;
  thisAccount: string | null;
  otherLabel: string;
  otherAccount: string | null;
  otherNumber: string | null;
  note: string | null;
  ref: string | null;
  remaining: string | null;
  balanceAfter: string | null;
  shortId: string;
}) {
  const directionBadge =
    opts.direction === "in"
      ? '<div class="badge in">Money in</div>'
      : opts.direction === "out"
        ? '<div class="badge out">Money out</div>'
        : "";

  const otherValue = opts.otherAccount
    ? opts.otherNumber
      ? `${opts.otherAccount}\n#${opts.otherNumber}`
      : opts.otherAccount
    : null;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(opts.type)} slip</title>
  <style>
    @page { margin: 12mm; size: A5; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: #1c1917;
      background: #fff;
    }
    .slip {
      max-width: 420px;
      margin: 0 auto;
      border: 1px solid #a8a29e;
      padding: 28px 24px;
    }
    .header { text-align: center; border-bottom: 3px double #78716c; padding-bottom: 16px; margin-bottom: 16px; }
    .account { font-size: 10px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: #78716c; margin: 0 0 6px; }
    .type { font-size: 22px; font-weight: 900; text-transform: uppercase; margin: 0; letter-spacing: 0.04em; }
    .date { font-size: 13px; color: #57534e; margin: 8px 0 0; }
    .amount-block { text-align: center; padding: 12px 0 8px; }
    .badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      padding: 3px 10px;
      margin-bottom: 10px;
      border-radius: 2px;
    }
    .badge.in { background: #d1fae5; color: #065f46; }
    .badge.out { background: #ffe4e6; color: #9f1239; }
    .amount {
      font-size: 40px;
      font-weight: 900;
      margin: 0;
      letter-spacing: -0.02em;
      line-height: 1.1;
    }
    .amount.in { color: #065f46; }
    .amount.out { color: #be123c; }
    .paid { font-size: 15px; font-weight: 600; margin: 12px 0 0; color: #44403c; }
    .rows { border-top: 1px dashed #a8a29e; margin-top: 12px; padding-top: 4px; }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding: 10px 0;
      border-bottom: 1px dashed #d6d3d1;
      align-items: flex-start;
    }
    .row:last-child { border-bottom: none; }
    .label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #78716c;
      flex-shrink: 0;
    }
    .value {
      font-size: 14px;
      font-weight: 500;
      text-align: right;
      white-space: pre-line;
    }
    .value.bold { font-size: 15px; font-weight: 700; }
    .id { text-align: center; font-size: 10px; color: #a8a29e; margin-top: 20px; font-family: monospace; }
  </style>
</head>
<body>
  <div class="slip">
    <div class="header">
      <p class="account">${escapeHtml(opts.accountName || "Account slip")}</p>
      <p class="type">${escapeHtml(opts.type)}</p>
      <p class="date">${escapeHtml(opts.dateLine)}</p>
    </div>
    <div class="amount-block">
      ${directionBadge}
      <p class="amount ${opts.direction}">${escapeHtml(opts.amountText)}</p>
      ${opts.paidHow ? `<p class="paid">${escapeHtml(opts.paidHow)}</p>` : ""}
    </div>
    <div class="rows">
      ${printRowHtml("This account", opts.thisAccount, true)}
      ${printRowHtml(opts.otherLabel, otherValue)}
      ${printRowHtml("Note", opts.note)}
      ${printRowHtml("Slip / ref #", opts.ref, true)}
      ${printRowHtml("Still due", opts.remaining)}
      ${printRowHtml("Balance after", opts.balanceAfter, true)}
    </div>
    <p class="id">#${escapeHtml(opts.shortId)}</p>
  </div>
</body>
</html>`;

  // Do not use noopener — browsers return null and the slip never writes.
  const printWindow = window.open("", "_blank", "width=480,height=720");
  if (!printWindow) {
    window.alert("Please allow pop-ups to print the slip.");
    return;
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  // document.write + onload is unreliable; print after the document settles.
  setTimeout(() => {
    try {
      printWindow.print();
    } catch {
      // ignore — user can still print from the opened window
    }
  }, 250);
}

export function AccountTransactionSlipModal({
  isOpen,
  onClose,
  transaction,
  currentAccountId,
  currentAccountName,
}: AccountTransactionSlipModalProps) {
  if (!isOpen || !transaction) return null;

  // Always use real figures for the slip / print (ignore UI balance masking).
  const slipMoney = (amount: number | string | null | undefined) => {
    if (amount === null || amount === undefined || amount === "") return "Rs 0.00";
    const n = typeof amount === "string" ? parseFloat(amount) : Number(amount);
    if (!Number.isFinite(n)) return "Rs 0.00";
    return new Intl.NumberFormat("en-PK", {
      style: "currency",
      currency: "PKR",
      minimumFractionDigits: 2,
    }).format(n);
  };

  const amount = amountValue(transaction);
  const direction = moneyDirection(transaction, currentAccountId);
  const paidHow = paymentLabel(transaction.mode_of_payment);
  const ref = referenceNumber(transaction);
  const remaining =
    transaction.remaining_payment != null &&
    parseFloat(String(transaction.remaining_payment)) !== 0
      ? slipMoney(transaction.remaining_payment)
      : null;

  const otherAccountName =
    currentAccountId && transaction.source_account_id === currentAccountId
      ? transaction.destination_account_name
      : currentAccountId && transaction.destination_account_id === currentAccountId
        ? transaction.source_account_name
        : transaction.source_account_name || transaction.destination_account_name;

  const otherAccountNumber =
    currentAccountId && transaction.source_account_id === currentAccountId
      ? transaction.destination_account_number
      : currentAccountId && transaction.destination_account_id === currentAccountId
        ? transaction.source_account_number
        : transaction.source_account_number || transaction.destination_account_number;

  const amountText = `${direction === "out" ? "−" : direction === "in" ? "+" : ""}${slipMoney(amount).replace(/^Rs\s?|^PKR\s?/, "Rs ")}`;
  const otherLabel =
    direction === "out" ? "Sent to" : direction === "in" ? "From" : "Other account";

  const handlePrint = () => {
    openSlipPrintWindow({
      accountName: currentAccountName || "Account slip",
      type: typeLabel(transaction.type),
      dateLine: `${slipDate(transaction.date, transaction.created_at)} · ${slipTime(transaction.date, transaction.created_at)}`,
      direction,
      amountText,
      paidHow,
      thisAccount: currentAccountName || null,
      otherLabel,
      otherAccount: otherAccountName || null,
      otherNumber: otherAccountNumber || null,
      note: transaction.description || null,
      ref,
      remaining,
      balanceAfter:
        transaction.closing_balance != null && transaction.closing_balance !== ""
          ? slipMoney(transaction.closing_balance)
          : null,
      shortId: transaction.id.slice(0, 8),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-900/55 p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="txn-slip-title"
    >
      <div
        className="relative w-full sm:max-w-md max-h-[92vh] overflow-y-auto bg-stone-100 shadow-2xl sm:rounded-sm"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Tear / slip edge */}
        <div className="h-2 bg-[repeating-linear-gradient(90deg,#a8a29e_0_8px,transparent_8px_16px)]" />

        <div className="px-5 pt-4 pb-2 flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-stone-500">
              Cash / bank slip
            </p>
            <h2 id="txn-slip-title" className="text-lg font-bold text-stone-900 leading-tight">
              {typeLabel(transaction.type)}
            </h2>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0 text-stone-600"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Slip body */}
        <div className="mx-3 mb-3 rounded-sm border border-stone-300 bg-[#f7f6f2] px-5 py-6 text-stone-900">
          <div className="text-center border-b-2 border-double border-stone-400 pb-4 mb-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-stone-500 mb-1">
              {currentAccountName || "Account slip"}
            </p>
            <p className="text-xl font-black uppercase tracking-wide">
              {typeLabel(transaction.type)}
            </p>
            <p className="mt-1 text-sm font-medium text-stone-600">
              {slipDate(transaction.date, transaction.created_at)}
              <span className="mx-1.5 text-stone-400">·</span>
              {slipTime(transaction.date, transaction.created_at)}
            </p>
          </div>

          <div className="text-center py-3 mb-2">
            {direction !== "neutral" && (
              <p
                className={`inline-block mb-2 px-3 py-0.5 text-xs font-bold uppercase tracking-wider rounded-sm ${
                  direction === "in"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                {direction === "in" ? "Money in" : "Money out"}
              </p>
            )}
            <p
              className={`text-4xl sm:text-5xl font-black tabular-nums tracking-tight leading-none ${
                direction === "out"
                  ? "text-rose-700"
                  : direction === "in"
                    ? "text-emerald-800"
                    : "text-stone-900"
              }`}
            >
              {amountText}
            </p>
            {paidHow && (
              <p className="mt-3 text-base font-semibold text-stone-700">{paidHow}</p>
            )}
          </div>

          <div className="border-t border-dashed border-stone-400 pt-1 mt-2">
            {currentAccountName && (
              <SlipRow label="This account" value={currentAccountName} emphasize />
            )}
            {otherAccountName && (
              <SlipRow
                label={otherLabel}
                value={
                  <span>
                    {otherAccountName}
                    {otherAccountNumber ? (
                      <span className="block text-xs font-normal text-stone-500">
                        #{otherAccountNumber}
                      </span>
                    ) : null}
                  </span>
                }
              />
            )}
            {transaction.description && (
              <SlipRow label="Note" value={transaction.description} />
            )}
            {ref && <SlipRow label="Slip / ref #" value={ref} emphasize />}
            {remaining && <SlipRow label="Still due" value={remaining} />}
            {transaction.closing_balance != null && transaction.closing_balance !== "" && (
              <SlipRow
                label="Balance after"
                value={slipMoney(transaction.closing_balance)}
                emphasize
              />
            )}
          </div>

          <p className="mt-5 text-center text-[10px] text-stone-400 font-mono truncate">
            #{transaction.id.slice(0, 8)}
          </p>
        </div>

        <div className="flex gap-2 px-4 pb-5">
          <Button
            type="button"
            variant="outline"
            className="flex-1 h-11 border-stone-400 text-stone-800"
            onClick={handlePrint}
          >
            <Printer className="mr-2 h-4 w-4" />
            Print slip
          </Button>
          <Button
            type="button"
            className="flex-1 h-11 bg-stone-800 hover:bg-stone-900 text-white"
            onClick={onClose}
          >
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}

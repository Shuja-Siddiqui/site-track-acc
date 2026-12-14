import { cn } from "@/lib/utils";

export type PartyBalanceKind = "ar" | "ap";

const formatPkr = (amount: number) =>
  new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    minimumFractionDigits: 2,
  }).format(amount);

/**
 * Sign convention (matches existing ledgers):
 * - AP+ = we owe them (vendor)
 * - AR+ = they owe us (client)
 */
export function partyOwingLabel(kind: PartyBalanceKind, balance: number): string {
  if (Math.abs(balance) < 0.005) return "settled";
  if (kind === "ap") {
    return balance > 0 ? "we owe them" : "they owe us";
  }
  return balance > 0 ? "they owe us" : "we owe them";
}

export function PartyBalanceCaption({
  kind,
  balance,
  className,
  label = "Balance",
}: {
  kind: PartyBalanceKind;
  balance: string | number | null | undefined;
  className?: string;
  label?: string;
}) {
  if (balance === null || balance === undefined || balance === "") return null;
  const amount = Number(balance);
  if (!Number.isFinite(amount)) return null;

  const owing = partyOwingLabel(kind, amount);
  const highlight =
    Math.abs(amount) < 0.005
      ? "text-green-600"
      : kind === "ap"
        ? amount > 0
          ? "text-orange-600"
          : "text-green-600"
        : amount > 0
          ? "text-green-600"
          : "text-orange-600";

  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      {label}:{" "}
      <span className={cn("font-semibold", highlight)}>
        {formatPkr(Math.abs(amount))}
      </span>
      <span className="ml-1">({owing})</span>
    </p>
  );
}

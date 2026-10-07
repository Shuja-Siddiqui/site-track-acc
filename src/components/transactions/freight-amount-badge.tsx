import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  decodeFreightPayer,
  getFreightPayerDescription,
  type FreightPayer,
} from "@/lib/freight-payer";

function formatFreight(amount: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

function freightStatusLine(freightAmount: number, freightPaid: boolean, payer: FreightPayer | null) {
  if (freightAmount <= 0) return null;
  if (payer === "client") return "Client paid — not in your balance";
  const unpaid = !freightPaid;
  return unpaid ? "Outstanding on this invoice" : "Freight settled";
}

type FreightTx = {
  freight_amount?: string | number | null;
  freight_paid?: boolean | null;
  freight_source_account_id?: string | null;
};

export function FreightAmountBadge({ tx }: { tx?: FreightTx | null }) {
  if (!tx) return null;
  const freightAmount = Number(tx.freight_amount ?? 0) || 0;
  if (freightAmount <= 0) return null;

  const freightPaid = tx.freight_paid === true;
  const payer = decodeFreightPayer(tx);
  const status = freightStatusLine(freightAmount, freightPaid, payer);
  const payerHint = getFreightPayerDescription(payer);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          className="mt-1 block w-fit text-[10px] font-normal px-1.5 py-0 leading-5 text-muted-foreground border-dashed"
        >
          Freight {formatFreight(freightAmount)}
          {status === "Outstanding on this invoice" ? " · due" : freightPaid ? " · paid" : ""}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {payerHint && <p>{payerHint}</p>}
        {status && <p className="text-muted-foreground text-xs mt-0.5">{status}</p>}
      </TooltipContent>
    </Tooltip>
  );
}

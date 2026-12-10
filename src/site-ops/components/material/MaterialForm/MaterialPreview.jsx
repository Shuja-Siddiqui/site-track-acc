import React from "react";
import { Eye, Package } from "lucide-react";
import { useTranslation } from "react-i18next";

const MaterialPreview = ({
  materialName,
  unit,
  quantity,
  priority = "",
  isMultiStage = false,
  stageQuantities = [],
  stageNames = [],
  actualMaterial = null,
  remainingMaterial = null,
  stageMaterialStats = [],
  hideEstimatedQty = false,
  showRemainingOnly = false,
}) => {
  const totalRequestedQty = stageQuantities.reduce(
    (sum, item) => sum + (Number(item.qty) || 0),
    0,
  );
  const displayStageNames = (
    stageNames.length > 0
      ? stageNames
      : stageQuantities.map((item) => item.stageName)
  ).filter(Boolean);
  const stageLabel =
    displayStageNames.length === 0
      ? "—"
      : displayStageNames.length === 1
        ? displayStageNames[0]
        : displayStageNames.join(", ");
  const { t } = useTranslation();
  const priorityKey = String(priority || "").toLowerCase();
  const priorityStyles =
    priorityKey === "high"
      ? "bg-rose-100/80 text-rose-700"
      : priorityKey === "medium"
        ? "bg-amber-100/80 text-amber-700"
        : priorityKey === "low"
          ? "bg-slate-100 text-slate-600"
          : "bg-slate-100 text-slate-500";
  const priorityDot =
    priorityKey === "high"
      ? "bg-rose-500"
      : priorityKey === "medium"
        ? "bg-amber-500"
        : priorityKey === "low"
          ? "bg-slate-400"
          : "bg-slate-300";
  const displayQty = isMultiStage ? totalRequestedQty || "—" : quantity || "—";

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--theme-color)]/30 bg-gradient-to-b from-[var(--theme-color)]/10 to-[var(--theme-color)]/5 p-4">
      <div>
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--theme-color)] text-white shadow-sm">
            <Eye className="h-3.5 w-3.5" />
          </span>
          <span className="text-xs font-bold tracking-tight text-slate-800">
            {t("material_preview")}
          </span>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Assigned Stage
            </span>
            <p className="mt-0.5 text-xs font-medium text-slate-800">
              {stageLabel}
            </p>
          </div>
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Selected Material
            </span>
            <p className="mt-0.5 text-xs font-semibold text-[var(--theme-color)]">
              {materialName || "—"}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-[var(--theme-color)]/20 pt-2">
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Unit
              </span>
              <p className="mt-0.5 text-xs font-medium text-slate-800">
                {unit || "—"}
              </p>
            </div>
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Quantity
              </span>
              <p className="mt-0.5 text-sm font-bold text-slate-900">
                {displayQty}
              </p>
            </div>
          </div>
          {showRemainingOnly && remainingMaterial != null ? (
            <div className="border-t border-[var(--theme-color)]/20 pt-2">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Remaining Material
              </span>
              <p className="mt-0.5 text-xs font-bold text-slate-900">
                {remainingMaterial}
              </p>
            </div>
          ) : !hideEstimatedQty &&
            Array.isArray(stageMaterialStats) &&
            stageMaterialStats.length > 1 ? (
            <div className="space-y-1 border-t border-[var(--theme-color)]/20 pt-2">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Stage-wise Estimated QTY / Remaining
              </span>
              {stageMaterialStats.map((row) => (
                <div
                  key={row.stageName}
                  className="flex items-center justify-between rounded-md bg-white/70 px-2 py-1"
                >
                  <span className="text-[11px] font-medium text-slate-700">
                    {row.stageName}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-900">
                    {Number(row.qty ?? 0)} /{" "}
                    {Number(row.remaining_material ?? 0)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between px-2 pt-0.5 text-[11px] font-bold text-slate-800">
                <span>Total</span>
                <span>
                  {actualMaterial != null ? actualMaterial : "—"} /{" "}
                  {remainingMaterial != null ? remainingMaterial : "—"}
                </span>
              </div>
            </div>
          ) : !hideEstimatedQty &&
            (actualMaterial != null || remainingMaterial != null) ? (
            <div className="grid grid-cols-2 gap-2 border-t border-[var(--theme-color)]/20 pt-2">
              <div>
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Estimated QTY
                </span>
                <p className="mt-0.5 text-xs font-bold text-slate-900">
                  {actualMaterial != null ? actualMaterial : "—"}
                </p>
              </div>
              <div>
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Remaining Material
                </span>
                <p className="mt-0.5 text-xs font-bold text-slate-900">
                  {remainingMaterial != null ? remainingMaterial : "—"}
                </p>
              </div>
            </div>
          ) : null}
          {isMultiStage && stageQuantities.length > 0 ? (
            <div className="space-y-1 border-t border-[var(--theme-color)]/20 pt-2">
              {stageQuantities.map((item) => (
                <div
                  key={item.stageName}
                  className="flex items-center justify-between rounded-md bg-white/70 px-2 py-1"
                >
                  <span className="text-[11px] font-medium text-slate-700">
                    {item.stageName}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-900">
                    {item.qty || "—"}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
          <div className="border-t border-[var(--theme-color)]/20 pt-2">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Priority
            </span>
            <div
              className={`mt-1 inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold ${priorityStyles}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${priorityDot}`} />
              {priority
                ? `${priority.charAt(0).toUpperCase()}${priority.slice(1)} Urgency`
                : "Not set"}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 border-t border-[var(--theme-color)]/20 pt-3 text-[11px] leading-relaxed text-slate-500">
        <span className="font-medium text-slate-700">Audit Rule:</span> Requests
        above 25 units may require site supervisor sign-off.
      </div>
    </div>
  );
};

export default MaterialPreview;

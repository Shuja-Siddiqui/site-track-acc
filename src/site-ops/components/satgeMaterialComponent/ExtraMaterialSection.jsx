import { Plus } from "lucide-react";
import {
  formatQtyChanged,
  getQtyChangedClassName,
  getSortedStageItems,
} from "./stageMaterialUtils";

export function ExtraMaterialSection({
  stage,
  extraMaterial,
  extraTotalAmount,
  canEdit,
  canAdd,
  getProductDetailsById,
  onAddItem,
  onEdit,
  onDelete,
}) {
  const showAdd = canAdd ?? canEdit;
  const colCount = canEdit ? 9 : 8;
  return (
    <div className="border-t border-slate-200">
      <div className="px-3 sm:px-6 py-3 bg-amber-50/80 border-b border-amber-100 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h4 className="text-sm sm:text-base font-bold text-amber-900">
          Extra Material
        </h4>
        <div>
          {showAdd && (
            <button
              type="button"
              onClick={() => onAddItem(stage)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:px-4 sm:py-2 bg-[var(--theme-color)] text-white rounded-md text-[10px] sm:text-xs font-medium whitespace-nowrap w-full sm:w-auto"
            >
              <Plus className="h-4 w-4" /> Add Item
            </button>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-amber-50/50">
            <tr>
              <th className="px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                Name
              </th>
              <th className="px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                Unit
              </th>
              <th className="min-w-[88px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                Qty
              </th>
              <th className="min-w-[96px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                Previous Qty
              </th>
              <th className="min-w-[100px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                Qty Changed
              </th>
              <th className="min-w-[110px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                Updated By
              </th>
              <th className="min-w-[96px] px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                Unit Price
              </th>
              <th className="px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                Total Price
              </th>
              {canEdit && (
                <th className="px-3 sm:px-6 py-2 sm:py-3 text-left text-[11px] font-medium text-slate-500">
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-slate-200">
            {extraMaterial.length === 0 ? (
              <tr>
                <td
                  colSpan={colCount}
                  className="px-4 sm:px-6 py-6 text-center text-xs sm:text-sm text-slate-400"
                >
                  No extra materials for this stage
                </td>
              </tr>
            ) : (
              getSortedStageItems(extraMaterial, (item) =>
                getProductDetailsById(item.productId).name ||
                String(item.productId ?? ""),
              ).map((item) => (
                <tr key={`extra-${item.id}`}>
                  <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                    {getProductDetailsById(item.productId).name}
                  </td>
                  <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-600">
                    {getProductDetailsById(item.productId).unit}
                  </td>
                  <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                    {item.qty}
                  </td>
                  <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-600">
                    {Number.isFinite(Number(item?.previousQty))
                      ? item.previousQty
                      : "—"}
                  </td>
                  <td
                    className={`px-3 sm:px-6 py-3 sm:py-4 text-[13px] font-semibold ${getQtyChangedClassName(item)}`}
                  >
                    {formatQtyChanged(item)}
                  </td>
                  <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-700">
                    {item.updatedByName || item.createdByName || "—"}
                  </td>
                  <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                    {Number(item.rate || 0).toFixed(2)}
                  </td>
                  <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px] text-slate-900">
                    {(Number(item.qty || 0) * Number(item.rate || 0)).toFixed(
                      2,
                    )}
                  </td>
                  {canEdit && (
                    <td className="px-3 sm:px-6 py-3 sm:py-4 text-[13px]">
                      <button
                        type="button"
                        onClick={() => onEdit(stage, item)}
                        className="text-blue-600 hover:underline mr-3"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(stage, item)}
                        className="text-red-600 hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {extraMaterial.length > 0 && (
        <div className="px-3 sm:px-6 py-2 border-t border-amber-100 bg-amber-50/40 flex justify-end">
          <div className="text-sm font-semibold text-amber-900">
            Extra Total: {Number(extraTotalAmount || 0).toFixed(2)}
          </div>
        </div>
      )}
    </div>
  );
}

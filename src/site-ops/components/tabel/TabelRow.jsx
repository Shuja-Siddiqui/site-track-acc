import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

const getStatusMeta = (status) => {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "completed") {
    return {
      dotClass: "bg-emerald-500",
      badgeClass:
        "bg-emerald-50 text-emerald-700 border border-emerald-200",
      label: status,
    };
  }
  if (normalized === "in-progress" || normalized === "in progress") {
    return {
      dotClass: "bg-blue-500",
      badgeClass: "bg-blue-50 text-blue-700 border border-blue-200",
      label: status,
    };
  }
  if (["pending", "data uploading"].includes(normalized)) {
    return {
      dotClass: "bg-amber-500",
      badgeClass: "bg-amber-50 text-amber-700 border border-amber-200",
      label: status,
    };
  }
  return {
    dotClass: "bg-slate-400",
    badgeClass: "bg-slate-50 text-slate-700 border border-slate-200",
    label: status || "—",
  };
};

export const TabelRow = ({
  booking,
  viewMode = "table",
  showViewButton = true,
  renderStatus = null,
  renderActions = null,
  onRowClick = null,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const selectSite = (id) => {
    navigate(`/site-ops/${id}`);
  };
  const statusMeta = getStatusMeta(booking?.status);
  const hasActions = showViewButton || typeof renderActions === "function";

  const handleRowClick = () => {
    if (typeof onRowClick === "function") onRowClick(booking);
  };

  if (viewMode === "grid") {
    return (
      <div
        className={`group rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${
          onRowClick ? "cursor-pointer" : ""
        }`}
        onClick={handleRowClick}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
              <h3 className="truncate text-sm font-semibold text-slate-900 group-hover:text-[var(--theme-color)]">
                {booking?.name || "—"}
              </h3>
            </div>
            <p className="truncate text-xs text-slate-500">
              {booking?.client_name || "—"}
            </p>
          </div>
          {typeof renderStatus === "function" ? (
            <div onClick={(e) => e.stopPropagation()}>
              {renderStatus(booking, statusMeta)}
            </div>
          ) : (
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          )}
        </div>
        <div className="mb-4 grid grid-cols-2 gap-2 text-xs text-slate-500">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">
              City
            </div>
            <div className="font-medium text-slate-700">
              {booking?.city || "—"}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">
              Province
            </div>
            <div className="font-medium text-slate-700">
              {booking?.province || "—"}
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-[10px] uppercase tracking-wide text-slate-400">
              Plot Size
            </div>
            <div className="font-mono text-[11px] font-medium text-slate-700">
              {booking?.plot_size || "—"}
            </div>
          </div>
        </div>
        {hasActions ? (
          <div
            className="flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {showViewButton ? (
              <button
                type="button"
                onClick={() => selectSite(booking?.id)}
                className="w-full rounded-md bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
              >
                {t("view")}
              </button>
            ) : null}
            {typeof renderActions === "function"
              ? renderActions(booking)
              : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <tr
      className={`group transition-colors hover:bg-slate-50/80 ${
        onRowClick ? "cursor-pointer" : ""
      }`}
      onClick={handleRowClick}
    >
      <td className="px-4 py-3.5 font-semibold text-slate-900">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
          <span className="transition-colors group-hover:text-[var(--theme-color)]">
            {booking?.name || "—"}
          </span>
        </div>
      </td>
      <td className="px-4 py-3.5 font-medium text-slate-600">
        {booking?.client_name || "—"}
      </td>
      <td className="hidden px-4 py-3.5 text-slate-500 md:table-cell">
        {booking?.city || "—"}
      </td>
      <td className="hidden px-4 py-3.5 text-slate-500 md:table-cell">
        {booking?.province || "—"}
      </td>
      <td className="hidden px-4 py-3.5 font-mono text-[11px] text-slate-600 md:table-cell">
        {booking?.plot_size || "—"}
      </td>
      <td
        className="hidden px-4 py-3.5 md:table-cell"
        onClick={(e) => e.stopPropagation()}
      >
        {typeof renderStatus === "function" ? (
          renderStatus(booking, statusMeta)
        ) : (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${statusMeta.badgeClass}`}
          >
            {statusMeta.label}
          </span>
        )}
      </td>
      {hasActions ? (
        <td
          className="px-4 py-3.5 text-right"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="inline-flex items-center justify-end gap-1.5">
            {showViewButton ? (
              <button
                type="button"
                onClick={() => selectSite(booking?.id)}
                className="rounded-md bg-[var(--theme-color)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
              >
                {t("view")}
              </button>
            ) : null}
            {typeof renderActions === "function"
              ? renderActions(booking)
              : null}
          </div>
        </td>
      ) : null}
    </tr>
  );
};

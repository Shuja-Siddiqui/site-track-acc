import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Building2 } from "lucide-react";

const StageSelector = ({
  value,
  onChange,
  availableStages = [],
  isMultiSelect = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const { t } = useTranslation();
  const selectedValues = Array.isArray(value)
    ? value
    : value
      ? [value]
      : [];

  const handleStageSelect = (stageName) => {
    if (isMultiSelect) {
      const alreadySelected = selectedValues.includes(stageName);
      const nextValue = alreadySelected
        ? selectedValues.filter((name) => name !== stageName)
        : [...selectedValues, stageName];
      onChange({ target: { name: "stageName", value: nextValue } });
      return;
    }
    onChange({ target: { name: "stageName", value: stageName } });
    setIsOpen(false);
  };

  const displayLabel = isMultiSelect
    ? selectedValues.length
      ? selectedValues.join(", ")
      : "Select Stage"
    : value || "Select Stage";

  return (
    <div className="relative">
      <label className="mb-1 block text-xs font-semibold text-slate-700">
        {t("stage_name")} <span className="text-rose-500">*</span>
      </label>
      <div
        className={`relative flex w-full cursor-pointer items-center rounded-lg border bg-white py-2 pl-9 pr-8 text-xs transition ${
          isOpen
            ? "border-[var(--theme-color)] ring-1 ring-[var(--theme-color)]"
            : "border-slate-300 hover:border-slate-400"
        }`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <span
          className={`block truncate ${
            selectedValues.length || value ? "text-slate-800" : "text-slate-400"
          }`}
        >
          {displayLabel}
        </span>
        <ChevronDown
          className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          <div className="max-h-60 overflow-y-auto">
            {availableStages.length > 0 ? (
              availableStages.map((stageName) => (
                <button
                  key={stageName}
                  type="button"
                  onClick={() => handleStageSelect(stageName)}
                  className={`w-full px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--theme-color)]/10 ${
                    selectedValues.includes(stageName)
                      ? "bg-[var(--theme-color)]/10 font-semibold text-[var(--theme-color)]"
                      : "text-slate-700"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {isMultiSelect && (
                      <input
                        type="checkbox"
                        checked={selectedValues.includes(stageName)}
                        readOnly
                        className="rounded border-slate-300 text-[var(--theme-color)] focus:ring-[var(--theme-color)]"
                      />
                    )}
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    {stageName}
                  </div>
                </button>
              ))
            ) : (
              <div className="px-3 py-2 text-xs text-slate-500">
                No stages available
              </div>
            )}
          </div>
        </div>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
      )}
    </div>
  );
};

export default StageSelector;

import React from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp } from "lucide-react";

const QuantityInput = ({ value, onChange, disabled = false }) => {
  const { t } = useTranslation();
  const numericValue = Number(value) || 0;

  return (
    <div>
      <label
        htmlFor="qty"
        className="mb-1 block text-xs font-semibold text-slate-700"
      >
        {t("quantity")}
      </label>
      <div className="relative flex items-center">
        <input
          name="qty"
          id="qty"
          type="number"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          min="0"
          step="0.01"
          disabled={disabled}
          readOnly={disabled}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-8 text-xs font-semibold text-slate-800 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)] disabled:cursor-not-allowed disabled:text-slate-400"
        />
        {!disabled ? (
          <div className="absolute right-1 flex flex-col">
            <button
              type="button"
              className="px-1 text-slate-400 hover:text-slate-600"
              onClick={() => onChange(String(numericValue + 1))}
              tabIndex={-1}
            >
              <ChevronUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              className="px-1 text-slate-400 hover:text-slate-600"
              onClick={() =>
                onChange(String(Math.max(0, numericValue - 1)))
              }
              tabIndex={-1}
            >
              <ChevronDown className="h-3 w-3" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default QuantityInput;

import React from "react";
import { useTranslation } from "react-i18next";

const UnitSelector = ({ value }) => {
  const { t } = useTranslation();

  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-slate-700">
        {t("unit")}
      </label>
      <div className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800">
        {value || "Select unit"}
      </div>
    </div>
  );
};

export default UnitSelector;

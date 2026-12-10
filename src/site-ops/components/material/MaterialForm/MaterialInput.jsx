import { useState } from "react";
import { useSelector } from "react-redux";

const fieldClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--theme-color)] focus:outline-none focus:ring-1 focus:ring-[var(--theme-color)]";

const MaterialInput = ({
  name,
  placeholder,
  value,
  onChange,
  type = "text",
  required = true,
  options,
  asDropdown = false,
}) => {
  const [isFocused, setIsFocused] = useState(false);

  const formattedPlaceholder = placeholder
    .replace("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const materialDescriptions = useSelector(
    (state) => state?.product?.list || [],
  );
  const sourceOptions =
    Array.isArray(options) && options.length > 0
      ? options
      : materialDescriptions;

  const filteredOptions = sourceOptions.filter((item) =>
    item.name.toLowerCase().includes(value?.toLowerCase()),
  );

  if (asDropdown) {
    return (
      <div className="relative">
        <label
          htmlFor={name}
          className="mb-1 block text-xs font-semibold text-slate-700"
        >
          {formattedPlaceholder} <span className="text-rose-500">*</span>
        </label>
        <select
          name={name}
          id={name}
          value={value || ""}
          required={required}
          onChange={(e) => {
            const selected = sourceOptions.find(
              (item) => String(item?.name) === String(e.target.value),
            );
            onChange({
              target: {
                name,
                value: selected?.name || e.target.value,
                productId: selected?.id,
                unit: selected?.unit,
              },
            });
          }}
          className={fieldClass}
        >
          <option value="">Select {formattedPlaceholder}</option>
          {sourceOptions.map((item, index) => (
            <option key={item.id || index} value={item.name}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div className="relative">
      <label
        htmlFor={name}
        className="mb-1 block text-xs font-semibold text-slate-700"
      >
        {formattedPlaceholder}
      </label>
      <input
        type={type}
        name={name}
        id={name}
        value={value}
        onChange={onChange}
        required={required}
        placeholder={formattedPlaceholder}
        className={fieldClass}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setTimeout(() => setIsFocused(false), 200)}
      />

      {isFocused && value?.length > 0 && filteredOptions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-md">
          {filteredOptions.map((item, index) => (
            <li
              key={item.id || index}
              className="cursor-pointer px-3 py-2 text-xs hover:bg-[var(--theme-color)]/10"
              onMouseDown={() => {
                onChange({
                  target: {
                    name,
                    value: item.name,
                    productId: item.id,
                    unit: item.unit,
                  },
                });
                setIsFocused(false);
              }}
            >
              {item.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default MaterialInput;

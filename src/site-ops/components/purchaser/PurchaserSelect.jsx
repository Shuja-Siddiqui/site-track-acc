import Select from "react-select";

const MAX_MENU_PRODUCTS = 3;
const MAX_SUMMARY_PRODUCTS = 3;

const formatProductLine = (productNames = [], allProducts = false, max = MAX_MENU_PRODUCTS) => {
  if (allProducts) return "All products";
  if (!productNames.length) return "No products";

  const visible = productNames.slice(0, max);
  const remaining = productNames.length - visible.length;
  const base = visible.join(" · ");
  return remaining > 0 ? `${base} · +${remaining}` : base;
};

export const PurchaserSelect = ({
  users,
  products = [],
  p,
  index,
  formData,
  setFormData,
  t,
}) => {
  const purchaserOptions = users
    ?.filter((u) => String(u?.role || "").toLowerCase() === "purchaser")
    .map((user) => {
      const allProducts = Boolean(user?.purchaserAllProducts);
      const productNames = allProducts
        ? []
        : user?.productNames && user.productNames.length > 0
          ? user.productNames
          : (user?.productIds || [])
              .map((pid) => products.find((prod) => prod.id === pid)?.name)
              .filter(Boolean);

      const siteCount = Number(user?.assignedSiteCount || 0);
      const productLine = formatProductLine(productNames, allProducts, MAX_MENU_PRODUCTS);
      const searchText = `${user.name} ${
        allProducts ? "all products" : productNames.join(" ")
      } sites ${siteCount}`;

      return {
        value: user.id,
        name: user.name,
        siteCount,
        allProducts,
        productNames,
        productLine,
        searchText,
        label: user.name,
      };
    });

  const selectedOption =
    purchaserOptions.find(
      (o) => Number(o.value) === Number(p.ids || p.userId || 0),
    ) || null;

  const filterOption = (option, rawInput) =>
    String(option.data.searchText || "")
      .toLowerCase()
      .includes(String(rawInput || "").toLowerCase());

  const formatOptionLabel = (option, { context }) => {
    if (context === "value") {
      return (
        <span className="truncate text-sm font-medium text-[#131b2e]">
          {option.name}
        </span>
      );
    }

    return (
      <div className="flex min-w-0 flex-col gap-0.5 py-0.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold text-[#131b2e]">
            {option.name}
          </span>
          <span className="shrink-0 text-[10px] font-medium tabular-nums text-[#767586]">
            {option.siteCount} {option.siteCount === 1 ? "site" : "sites"}
          </span>
        </div>
        <span className="truncate text-[11px] text-[#9a97a8]" title={option.productLine}>
          {option.productLine}
        </span>
      </div>
    );
  };

  const selectedSummary = selectedOption
    ? formatProductLine(
        selectedOption.productNames,
        selectedOption.allProducts,
        MAX_SUMMARY_PRODUCTS,
      )
    : null;

  return (
    <div className="w-full min-w-0">
      <Select
        options={purchaserOptions}
        filterOption={filterOption}
        formatOptionLabel={formatOptionLabel}
        getOptionLabel={(option) => option.name}
        getOptionValue={(option) => option.value}
        value={selectedOption}
        onChange={(selected) => {
          const updatedPurchasers = [...formData.purchasers];
          updatedPurchasers[index].ids = Number(selected?.value) || "";
          setFormData({ ...formData, purchasers: updatedPurchasers });
        }}
        placeholder={t("select_purchaser")}
        className="w-full"
        classNamePrefix="purchaser-select"
        menuPlacement="bottom"
        menuPosition="fixed"
        menuShouldScrollIntoView={false}
        menuPortalTarget={
          typeof document !== "undefined" ? document.body : null
        }
        styles={{
          control: (base, state) => {
            const theme =
              (typeof window !== "undefined" &&
                getComputedStyle(document.documentElement)
                  .getPropertyValue("--theme-color")
                  .trim()) ||
              "#4648d4";
            return {
              ...base,
              padding: "2px 4px",
              borderRadius: "8px",
              borderColor: state.isFocused ? theme : "rgba(199,196,215,0.7)",
              boxShadow: state.isFocused ? `0 0 0 2px ${theme}40` : "none",
              "&:hover": {
                borderColor: state.isFocused ? theme : "rgba(199,196,215,0.9)",
              },
              minHeight: "42px",
              height: "42px",
            };
          },
          valueContainer: (base) => ({
            ...base,
            paddingTop: 0,
            paddingBottom: 0,
          }),
          indicatorsContainer: (base) => ({
            ...base,
            height: "42px",
          }),
          option: (base, state) => ({
            ...base,
            paddingTop: 8,
            paddingBottom: 8,
            backgroundColor: state.isSelected
              ? "rgba(70, 72, 212, 0.08)"
              : state.isFocused
                ? "rgba(242, 243, 255, 0.95)"
                : "white",
            color: "#131b2e",
            cursor: "pointer",
          }),
          menuPortal: (base) => ({
            ...base,
            zIndex: 9999,
          }),
          menu: (base) => ({
            ...base,
            zIndex: 9999,
            marginTop: 4,
            borderRadius: 12,
            overflow: "hidden",
            border: "1px solid rgba(199,196,215,0.45)",
            boxShadow: "0 12px 28px rgba(19, 27, 46, 0.12)",
          }),
        }}
      />
      {selectedSummary ? (
        <p
          className="mt-1.5 truncate text-[11px] leading-snug text-[#767586]"
          title={selectedSummary}
        >
          <span className="font-medium text-[#464554]">Deals in:</span>{" "}
          {selectedSummary}
        </p>
      ) : null}
    </div>
  );
};

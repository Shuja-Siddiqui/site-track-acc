// RoleButton.jsx
const RoleButton = ({ role, selectedRole, onSelect }) => {
  const mapRoleValue = (role) => {
    switch (role) {
      case "Super Admin":
        return "admin";
      case "Admin":
        return "admin";
      case "Director":
        return "director";
      case "Seller":
        return "seller";
      case "QS":
      case "QA":
      case "QS / QA":
        return "qa";
      case "Purchaser":
        return "purchaser";
      case "Accountant":
        return "accountant";
      case "Supervisor":
      case "Site Supervisor":
        return "supervisor";
      case "Sr. Engineer":
      case "Sr Engineer":
        return "sr_engineer";
      case "All Users":
        return "";
      default:
        return String(role || "")
          .toLowerCase()
          .replace(/\s+/g, "_");
    }
  };

  const isSelected = selectedRole === mapRoleValue(role);

  const buttonClass = `px-2 py-1 text-[11px] sm:text-sm rounded-md border whitespace-nowrap ${
    isSelected
      ? "bg-[var(--theme-color)] text-white border-[var(--theme-color)]"
      : "bg-gray-100 border-gray-300 text-black"
  }`;

  return (
    <button type="button" onClick={() => onSelect(role)} className={buttonClass}>
      {role}
    </button>
  );
};

export default RoleButton;

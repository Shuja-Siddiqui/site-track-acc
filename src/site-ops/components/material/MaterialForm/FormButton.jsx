import React from "react";

const FormButton = ({
  type,
  onClick,
  variant,
  children,
  customClass = "",
  disabled = false,
}) => {

  // Dynamically generate classes
  const baseClasses = `
    relative w-auto p-2 md:py-3 md:px-3 rounded-xl
    font-medium text-xs md:text-sm
    focus:outline-none focus:ring-2 focus:ring-offset-2
    overflow-hidden
    ${disabled ? "opacity-60 cursor-not-allowed" : ""}
  `;

  const primaryClasses = `
    bg-[var(--theme-color)]
    text-white
    shadow-lg shadow-black-500/30
    focus:ring-[var(--theme-color)]
    ${disabled ? "" : "cursor-pointer"}
  `;

  const deleteClasses = `
    bg-red-600
    text-white
    shadow-lg shadow-red-500/30
    focus:ring-red-500
    ${disabled ? "" : "cursor-pointer"}
  `;

  const defaultClasses = `
    bg-gray-100
    text-gray-700
    shadow-md
    focus:ring-gray-400
    ${disabled ? "" : "cursor-pointer"}
  `;

  const variantClasses =
    variant === "primary"
      ? primaryClasses
      : variant === "delete"
      ? deleteClasses
      : defaultClasses;

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${baseClasses} ${variantClasses} ${customClass}`}
    >
      {children}
    </button>
  );
};

export default FormButton;

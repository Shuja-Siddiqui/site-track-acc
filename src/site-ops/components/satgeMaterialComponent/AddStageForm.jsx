import React, { useState } from "react";
import { X } from "lucide-react";
import { useSelector } from "react-redux";

export const AddStageForm = ({ onSubmit, onClose }) => {
  const [formData, setFormData] = useState({
    stage: "",
    productId: "",
    description: "",
    unit: "",
    qty: "",
  });

  const materialDescriptions = useSelector((state) => state.product.list);
  const [stageFocused, setStageFocused] = useState(false);
  const [descFocused, setDescFocused] = useState(false);

  const stagesArray = [
    "BASEMENT",
    "BASEMENT RAFT",
    "BASEMENT R.WALL",
    "BASEMENT SLAB",
    "Foundation",
    "G.F P.C.C",
    "G.F B.WORK",
    "G.F SLAB",
    "G.F PLASTER",
    "F.F B.WORK",
    "F.F SLAB",
    "F.F PLASTER",
    "F.F P.C.C",
    "S.F B.WORK",
    "S.F SLAB",
    "S.F PLASTER",
    "S.F P.C.C",
    "ROOF TREATMENT",
    "Boundary wall",
    "Passage",
    "PARAPET WALL",
    "OHT",
    "UGW",
    "Septic Tank",
  ];

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const { stage, productId, qty } = formData;
    if (!stage || !productId || !qty) {
      alert("All fields are required.");
      return;
    }

    onSubmit({
      stage,
      productId,
      qty,
    });

    setFormData({
      stage: "",
      productId: "",
      unit: "",
      qty: "",
    });
    onClose();
  };

  const filteredStages = stagesArray.filter((item) =>
    item.toLowerCase().includes(formData.stage.toLowerCase())
  );

  const filteredDescriptions = materialDescriptions?.filter((item) =>
    item?.name.toLowerCase().includes(formData.description.toLowerCase())
  );

  return (
    <div className="relative max-w-md mx-auto bg-white p-4 rounded-xl shadow-lg border">
      <button
        onClick={onClose}
        className="absolute top-2 right-2 text-gray-500 hover:text-red-600"
      >
        <X className="w-5 h-5" />
      </button>

      <h2 className="text-2xl font-semibold text-gray-800 mb-4">
        Add New Stage
      </h2>

      <form onSubmit={handleSubmit} className="grid gap-4">
        {/* Stage */}
        <div className="relative">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Stage
          </label>
          <input
            type="text"
            name="stage"
            value={formData.stage}
            onChange={handleChange}
            onFocus={() => setStageFocused(true)}
            onBlur={() => setTimeout(() => setStageFocused(false), 150)}
            className="w-full border-gray-300 rounded-lg shadow-sm focus:ring-blue-500 focus:border-blue-500 px-3 py-2"
            placeholder="e.g. FOUNDATION"
            autoComplete="off"
          />
          {stageFocused && filteredStages.length > 0 && (
            <ul className="absolute z-10 top-full left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-md max-h-60 overflow-y-auto mt-1">
              {filteredStages.map((item, index) => (
                <li
                  key={index}
                  onMouseDown={() =>
                    setFormData((prev) => ({ ...prev, stage: item }))
                  }
                  className="px-4 py-2 hover:bg-blue-100 cursor-pointer"
                >
                  {item}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Description */}
        <div className="relative">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Description
          </label>
          <input
            type="text"
            name="description"
            value={formData.description}
            onChange={handleChange}
            onFocus={() => setDescFocused(true)}
            onBlur={() => setTimeout(() => setDescFocused(false), 150)}
            className="w-full border-gray-300 rounded-lg shadow-sm focus:ring-blue-500 focus:border-blue-500 px-3 py-2"
            placeholder="e.g. Excavation"
            autoComplete="off"
          />
          {descFocused && filteredDescriptions.length > 0 && (
            <ul className="absolute z-10 top-full left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-md max-h-60 overflow-y-auto mt-1">
              {filteredDescriptions.map((item, index) => (
                <li
                  key={index}
                  onMouseDown={() =>
                    setFormData((prev) => ({
                      ...prev,
                      productId: item.id,
                      description: item.name,
                      unit: item.unit,
                    }))
                  }
                  className="px-4 py-2 hover:bg-blue-100 cursor-pointer"
                >
                  {item?.name}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Unit & Qty */}
        <div className="grid grid-cols-2 gap-4">
          <div className="relative">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Unit
            </label>
            <input
              type="text"
              name="unit"
              value={formData.unit}
              className="w-full border-gray-300 rounded-lg shadow-sm focus:ring-blue-500 focus:border-blue-500 px-3 py-2"
              placeholder="e.g. CFT"
              autoComplete="off"
              readOnly
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Qty
            </label>
            <input
              type="text"
              name="qty"
              value={formData.qty}
              onChange={handleChange}
              className="w-full border-gray-300 rounded-lg shadow-sm focus:ring-blue-500 focus:border-blue-500 px-3 py-2"
              placeholder="e.g. 200"
              min="0"
            />
          </div>
        </div>

        {/* Submit */}
        <button
          type="submit"
          className="w-full bg-[var(--theme-color)] text-white font-semibold py-2 px-4 rounded-lg  transition duration-200"
        >
          Save Stage Material
        </button>
      </form>
    </div>
  );
};

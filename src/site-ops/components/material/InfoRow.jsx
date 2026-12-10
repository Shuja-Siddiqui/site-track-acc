import React from 'react';

const InfoRow = ({ label, value, highlight = false }) => {
  return (
    <div className="flex items-center gap-2 ">
      <span className="font-medium text-gray-500 text-[10px] md:text-base">{label}:</span>
      <span className={`text-[10px] md:text-base ${highlight ? 'font-semibold text-blue-700' : 'font-medium text-gray-800'}`}>
        {value||"_"}
      </span>
    </div>
  );
};

export default InfoRow;
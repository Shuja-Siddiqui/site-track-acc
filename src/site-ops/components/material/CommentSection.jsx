import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, MessageSquare } from "lucide-react";
import { useTranslation } from "react-i18next";

const CommentSection = ({ comment }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    if (comment?.length > 0) {
      setIsOpen(true);
    }else{
      setIsOpen(false)
    }
  }, [comment]);

  return (
    <div className="">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between px-1 py-0.5 text-[9px] font-medium text-gray-700 transition-all duration-200"
      >
        <div className="flex items-center gap-2">
          <MessageSquare size={12} />
          <span>{t("comments")}</span>
        </div>
        {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>

      <div
        className={`overflow-hidden transition-all duration-300 ease-in-out ${
          isOpen ? "mt-1 max-h-32 opacity-100" : "max-h-0 opacity-0"
        }`}
      >
        {comment ? (
          <div className="border-l-2 border-blue-400 p-1 text-[9px] text-blue-800">
            {comment}
          </div>
        ) : (
          <div className="p-1.5 text-[9px] italic text-gray-500">{t("no_comments_available")}</div>
        )}
      </div>
    </div>
  );
};

export default CommentSection;

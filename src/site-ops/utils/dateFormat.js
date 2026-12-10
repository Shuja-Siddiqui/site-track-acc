export const parseDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const str = String(value).trim();
  if (!str) return null;

  const ddMmYyyy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(str);
  if (ddMmYyyy) {
    const day = Number(ddMmYyyy[1]);
    const month = Number(ddMmYyyy[2]);
    const year = Number(ddMmYyyy[3]);
    const parsed = new Date(year, month - 1, day);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const isoDate = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (isoDate) {
    const parsed = new Date(str);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const formatDate = (value, fallback = "-") => {
  const date = parseDate(value);
  if (!date) return fallback;

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
};

export const formatTime = (value, fallback = "-") => {
  const date = parseDate(value);
  if (!date) return fallback;

  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

export const formatDateTime = (value) => {
  if (!value) return { date: "N/A", time: "N/A" };

  const date = parseDate(value);
  if (!date) return { date: "N/A", time: "N/A" };

  return {
    date: formatDate(date),
    time: formatTime(date),
  };
};

export const formatDateTimeString = (value, fallback = "-") => {
  const date = parseDate(value);
  if (!date) return fallback;

  return `${formatDate(date)}, ${formatTime(date)}`;
};

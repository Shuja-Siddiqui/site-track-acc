/** Procure inventory product ids are UUID strings (legacy nominals were ints). */
export const toProductId = (value) => {
  if (value == null) return "";
  return String(value).trim();
};

export const sameProductId = (a, b) => {
  const left = toProductId(a);
  const right = toProductId(b);
  return Boolean(left) && left === right;
};

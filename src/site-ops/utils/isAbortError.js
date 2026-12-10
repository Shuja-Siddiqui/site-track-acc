/** True when a fetch was aborted / canceled (Axios or AbortController). */
export const isAbortError = (err) => {
  if (!err) return false;
  const code = err.code || err?.name;
  return (
    err.name === "AbortError" ||
    err.name === "CanceledError" ||
    code === "ERR_CANCELED" ||
    code === "ECONNABORTED" ||
    err.__CACHE_FIRST_ABORTED === true
  );
};

export const markAborted = () => {
  const err = new Error("Request aborted");
  err.name = "AbortError";
  err.__CACHE_FIRST_ABORTED = true;
  return err;
};

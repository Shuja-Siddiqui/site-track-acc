import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { refreshAccessToken } from "@/lib/queryClient";
import { initTheme } from "@/theme";

initTheme();

/**
 * All /api calls (except auth) must send JWT.
 * On 401: refresh once and retry so expired tokens don't fall through as unscoped global data.
 */
const originalFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const isApi = url.includes("/api/") && !url.includes("/api/auth/");
  if (!isApi) {
    return originalFetch(input, init);
  }

  const headers = new Headers(init?.headers);
  const token = localStorage.getItem("accessToken");
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const doFetch = (authHeaders: Headers) =>
    originalFetch(input, {
      ...init,
      headers: authHeaders,
      credentials: init?.credentials ?? "include",
    });

  let res = await doFetch(headers);

  if (res.status === 401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.set("Authorization", `Bearer ${newToken}`);
      res = await doFetch(headers);
    }
  }

  return res;
};

createRoot(document.getElementById("root")!).render(<App />);

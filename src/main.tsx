import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

/** Ensure /api calls send JWT so accountant company-scope can resolve on the server. */
const originalFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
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
  return originalFetch(input, {
    ...init,
    headers,
    credentials: init?.credentials ?? "include",
  });
};

createRoot(document.getElementById("root")!).render(<App />);

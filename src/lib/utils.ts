import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Scroll a create-form dialog (or page) back to the top after Reset. */
export function scrollFormToTop(container: HTMLElement | null | undefined) {
  if (!container) return;
  container.scrollTo({ top: 0, behavior: "smooth" });
}

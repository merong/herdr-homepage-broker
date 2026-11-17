import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// shadcn/ui's lib/utils.ts. The upstream registry now imports `cn` from the
// "cn" package; clsx + tailwind-merge is the same function without a new dep.
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

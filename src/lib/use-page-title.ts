import { useEffect } from "react";

/** Sets document.title for the lifetime of the page (mirrors the old per-route `head` meta). */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

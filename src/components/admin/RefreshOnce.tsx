"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reloads the page's data one time, when what it started in the background should be ready. */
export function RefreshOnce({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setTimeout(() => router.refresh(), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [router, seconds]);
  return null;
}

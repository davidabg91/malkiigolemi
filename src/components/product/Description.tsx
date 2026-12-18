"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

/** A long description, cut to its beginning on a phone until „Виж повече“ is pressed. A computer shows it whole. */
export function Description({ long, children }: { long: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const cut = long && !open;
  return (
    <>
      <div className={cut ? "max-lg:max-h-60 max-lg:overflow-hidden max-lg:[mask-image:linear-gradient(#000_65%,transparent)]" : ""}>{children}</div>
      {long && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="-mb-5 mt-3 flex h-14 w-full items-center justify-between border-t border-line text-left text-[0.95rem] font-bold lg:hidden"
        >
          {open ? "Виж по-малко" : "Виж повече"}
          <ChevronDown className={`h-5 w-5 transition ${open ? "rotate-180" : ""}`} strokeWidth={2.4} aria-hidden />
        </button>
      )}
    </>
  );
}

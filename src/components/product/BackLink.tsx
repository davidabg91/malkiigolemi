"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cameFromShop } from "@/components/layout/RouteScrollTop";

/** „Назад“ on a phone: the page the person came from, or the product's category when they came from outside the shop. */
export function BackLink({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (!cameFromShop() || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        router.back();
      }}
      className="flex h-9 shrink-0 items-center gap-0.5 rounded-full pl-2 pr-3.5 text-sm font-semibold raised active:scale-95 lg:hidden"
    >
      <ChevronLeft className="h-4 w-4" strokeWidth={2.4} aria-hidden />
      Назад
    </Link>
  );
}

import { Fira_Sans } from "next/font/google";
import type { CSSProperties, ReactNode } from "react";
import { splitTitle } from "@/lib/split-title";

// Not preloaded: on the home page and a product's page the first of these headings is far below what is seen first.
export const heavy = Fira_Sans({ weight: "900", style: "italic", subsets: ["cyrillic"], display: "swap", preload: false });

/**
 * The headings of the shop's sections, after the owner's picture: heavy slanted capitals, the last line in
 * white on a red band with an orange edge (the two colours of the logo). `eyebrow` is a small line above the
 * heading, `lead` the first half of a heading that runs over two lines of one size. See `.band-heading`.
 */
export function BandHeading({ id, eyebrow, lead, title, action }: { id: string; eyebrow?: string; lead?: string; title: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-2 sm:mb-8 sm:gap-4">
      <div className={`band-heading ${heavy.className}`}>
        {eyebrow && <p className="band-eyebrow">{eyebrow}</p>}
        <h2 id={id}>
          {lead && <span className="band-lead">{lead} </span>}
          <span className="band">{title}</span>
        </h2>
      </div>
      {action}
    </div>
  );
}

/**
 * The title of a page in the same look. It is split over the two lines by itself, and the letters are as large as the
 * longer line allows, because the names of categories and the words of a search can be of any length.
 */
export function PageTitle({ children, center = false, className = "" }: { children: string; center?: boolean; className?: string }) {
  const { lead, band } = splitTitle(children);
  return (
    <div className={`page-title ${center ? "text-center" : ""} ${className}`}>
      <h1 className={`band-heading ${heavy.className}`} style={{ "--letters": Math.max(lead.length, band.length) } as CSSProperties}>
        {lead && <span className="band-lead">{lead} </span>}
        <span className="band">{band}</span>
      </h1>
    </div>
  );
}

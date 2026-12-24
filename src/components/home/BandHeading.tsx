import { Fira_Sans } from "next/font/google";
import type { ReactNode } from "react";

// Not preloaded: the first of these headings is below the category tiles.
const heavy = Fira_Sans({ weight: "900", style: "italic", subsets: ["cyrillic"], display: "swap", preload: false });

/**
 * The headings of the home page's sections, after the owner's picture: heavy slanted capitals, the last line in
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

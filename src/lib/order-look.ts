/**
 * The colours of an order's way, the same on its page (app/(shop)/porachka), in its e-mails (lib/mail-layout.ts) and in
 * their pictures (scripts/order-scenes.mts): each stage has a background from light to stronger, a dark ink that reads
 * on both, and a strong accent for its step.
 */
export type OrderStage = "unpaid" | "placed" | "confirmed" | "shipped" | "ready" | "delivered" | "cancelled";

export const STAGE_LOOK: Record<OrderStage, { from: string; to: string; ink: string; accent: string }> = {
  unpaid: { from: "#ffe3d6", to: "#ffb89a", ink: "#5a1d08", accent: "#e2551f" },
  placed: { from: "#ffeeb8", to: "#ffcf5c", ink: "#4a3000", accent: "#e99a00" },
  confirmed: { from: "#d6ebff", to: "#97ccff", ink: "#0b3358", accent: "#2b86dc" },
  shipped: { from: "#e4dbff", to: "#b9a4ff", ink: "#2a1a66", accent: "#6d4fe0" },
  ready: { from: "#cdf5ea", to: "#80dfc6", ink: "#063f31", accent: "#0f9b7a" },
  delivered: { from: "#dbf7d2", to: "#97e08f", ink: "#0d3d16", accent: "#27a044" },
  cancelled: { from: "#efe8e4", to: "#d6cac3", ink: "#3b302b", accent: "#8a7b73" },
};

export const stepLabels = (pickup: boolean) => ["Приета", "Потвърдена", ...(pickup ? ["Готова за вземане", "Взета"] : ["Изпратена", "Доставена"])];
/** The stage whose colour each of the four steps has. */
export const stepStages = (pickup: boolean): OrderStage[] => ["placed", "confirmed", pickup ? "ready" : "shipped", "delivered"];
/** How far a status is on that way, counted from 0. */
export const stepOf = (status: string) => Math.max(0, ["new", "confirmed", "shipped", "delivered"].indexOf(status));

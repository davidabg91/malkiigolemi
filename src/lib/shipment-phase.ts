/**
 * Where a parcel is, read from the courier's own short words (orders.shipment_status). Econt gives no list of what it
 * may say, so its words are always shown as they are, and the phase only picks their colour, icon and picture.
 */
export type ShipmentPhase = "label" | "moving" | "courier" | "waiting" | "delivered" | "returned" | "problem";

export function shipmentPhase(status: string | null | undefined): ShipmentPhase {
  const s = (status ?? "").toLowerCase();
  // The first that fits: "не е доставена" must not count as delivered, nor "чака куриер (връщане)" as on its way.
  if (/изгуб|липсва|унищож|повреден|не е доставен|недоставен/.test(s)) return "problem";
  if (/върн|връщ|отказ|анулир/.test(s)) return "returned";
  if (/очаква получ|за получаване|чака получател/.test(s)) return "waiting";
  if (/доставена|получена|връчена/.test(s)) return "delivered";
  if (!s || /очаква предаване|създадена|подготвена|регистрирана/.test(s)) return "label";
  if (/куриер|разнос/.test(s)) return "courier";
  return "moving";
}

/** The same words without "Пратката е" before them, for a narrow place. */
export function shipmentWords(status: string | null | undefined) {
  const s = (status ?? "").trim().replace(/^Пратката (е )?/, "");
  return s ? s[0].toLocaleUpperCase("bg") + s.slice(1) : "Товарителницата е готова";
}

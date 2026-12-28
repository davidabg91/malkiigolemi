import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import type { RefusalPayer } from "./econt";
import { site } from "./site";

/** How the shop sends with Econt. Kept in the settings table and edited under Админ → Куриери. */
export type EcontSettings = {
  /** The Econt client profile waybills are sent for (the company), from the profiles of the e-Econt login. */
  senderClientId: number | null;
  senderClientName: string;
  senderClientCompany: boolean;
  /** Authorised person named on the waybill; Econt requires one when sending for a company. */
  senderAgent: string;
  /** Sender name used only when no Econt profile is chosen. */
  senderName: string;
  senderPhone: string;
  /** Parcels are taken to an Econt office, or a courier collects them from the shop's address. */
  senderMode: "office" | "address";
  senderOfficeCode: string;
  senderCity: string;
  senderAddress: string;
  /** Kilograms the goods count as when no weight is written on them; the packing is added (lib/product-weight.ts). */
  defaultWeight: number;
  /** Who pays Econt: the shop (the customer already paid delivery with the order) or the customer at pickup. */
  payer: "sender" | "receiver";
  /** How the shop pays Econt: cash at the office, or on account under its contract. */
  senderPayment: "cash" | "credit";
  inspectBeforePay: boolean;
  /** The customer may also try the goods out before paying ("преглед и тест"). */
  testBeforePay: boolean;
  /** Who pays Econt when the customer refuses the parcel after looking at it (see EcontLabelInput.refusal). */
  refusal: RefusalPayer;
  sms: boolean;
  /** Econt's number of the shop's cash-on-delivery agreement: how the collected money is paid out (by bank…). */
  codTemplate: string;
  /** That agreement in words, its client's name and whether it is "по департамент"; copied from Econt when it is chosen. */
  codLabel: string;
  codClient: string;
  codPacking: boolean;
  /** Customers choosing Econt pay Econt's own price for their parcel (asked at checkout) instead of the shop's flat price. */
  exactPrice: boolean;
};

export const DEFAULT_ECONT_SETTINGS: EcontSettings = {
  senderClientId: null,
  senderClientName: "",
  senderClientCompany: false,
  senderAgent: "",
  senderName: site.name,
  senderPhone: site.phone,
  senderMode: "office",
  senderOfficeCode: "",
  senderCity: "Плевен",
  senderAddress: "",
  defaultWeight: 1,
  payer: "sender",
  senderPayment: "cash",
  inspectBeforePay: true,
  // The shop promises "преглед и тест"; a parcel refused after that travels at the customer's cost (the terms say so).
  testBeforePay: true,
  refusal: "customer",
  sms: false,
  codTemplate: "",
  codLabel: "",
  codClient: "",
  codPacking: false,
  exactPrice: true,
};

const KEY = "econt_settings";

export async function getEcontSettings(): Promise<EcontSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (!row) return { ...DEFAULT_ECONT_SETTINGS };
  try {
    return { ...DEFAULT_ECONT_SETTINGS, ...(JSON.parse(row.value) as Partial<EcontSettings>) };
  } catch {
    return { ...DEFAULT_ECONT_SETTINGS };
  }
}

export async function saveEcontSettings(value: EcontSettings) {
  const json = JSON.stringify(value);
  await db
    .insert(settings)
    .values({ key: KEY, value: json })
    .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: new Date() } });
}

/** What still has to be filled in before a waybill can be made; empty when ready. */
export function missingSenderFields(s: EcontSettings): string[] {
  const missing: string[] = [];
  if (!s.senderClientId && !s.senderName.trim()) missing.push("име на подателя");
  if (s.senderClientId && s.senderClientCompany && !s.senderAgent.trim()) missing.push("упълномощено лице на фирмата");
  if (!s.senderPhone.trim()) missing.push("телефон на подателя");
  if (s.senderMode === "office" && !s.senderOfficeCode.trim()) missing.push("офис на Еконт, от който изпращаш");
  if (s.senderMode === "address" && (!s.senderCity.trim() || !s.senderAddress.trim())) missing.push("адрес, от който куриерът взема пратките");
  return missing;
}

import "server-only";
import { and, eq, isNull, not, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { countUnreadChats } from "./chat";
import { awaitingPaymentSql } from "./stripe";
import { fbClaims, orders, storePayments, withdrawals } from "@/db/schema";

/** Things waiting for the admin: shown as badges in the admin menu and on the shop header's profile icon. */
export type AdminAlerts = { newOrders: number; withdrawals: number; fbClaims: number; storePayments: number; chats: number; total: number };

export async function getAdminAlerts(): Promise<AdminAlerts> {
  const count = sql<number>`count(*)`;
  const [[o], [w], [f], [p], chats] = await Promise.all([
    db.select({ n: count }).from(orders).where(and(eq(orders.status, "new"), not(awaitingPaymentSql()))),
    db.select({ n: count }).from(withdrawals).where(isNull(withdrawals.handledAt)),
    // Facebook comments a person should look at: still waiting, or left out because no quantity was found in them.
    db
      .select({ n: count })
      .from(fbClaims)
      .where(or(eq(fbClaims.status, "pending"), and(eq(fbClaims.status, "rejected"), eq(fbClaims.skipReason, "unclear")))),
    db.select({ n: count }).from(storePayments).where(isNull(storePayments.seenAt)),
    countUnreadChats(),
  ]);
  const a = { newOrders: Number(o.n), withdrawals: Number(w.n), fbClaims: Number(f.n), storePayments: Number(p.n), chats };
  return { ...a, total: a.newOrders + a.withdrawals + a.fbClaims + a.storePayments + a.chats };
}

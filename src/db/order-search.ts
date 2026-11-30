/**
 * Search keys of orders (see lib/name-key.ts). An order is saved without one, and a trigger in the database
 * (drizzle/0034_order_search_key.sql) empties it whenever the order's name, Facebook name or city changes, so no
 * code that writes orders has to know about it: the keys still missing are filled in before each search in
 * Админ → Поръчки, and on every build (db:setup). To rebuild all keys after changing lib/name-key.ts, add a
 * migration with `UPDATE orders SET search_key = NULL`.
 */
import { and, eq, isNull } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { nameSearchKey } from "../lib/name-key";
import * as schema from "./schema";

type Db = LibSQLDatabase<typeof schema>;

const { orders } = schema;

/** Gives every order that has no search key its key. Returns how many it filled in. */
export async function fillOrderSearchKeys(db: Db): Promise<number> {
  const rows = await db
    .select({ id: orders.id, name: orders.name, fbName: orders.fbName, city: orders.city })
    .from(orders)
    .where(isNull(orders.searchKey));
  for (let i = 0; i < rows.length; i += 100) {
    const updates = rows.slice(i, i + 100).map((r) =>
      db
        .update(orders)
        .set({ searchKey: nameSearchKey(r.name, r.fbName, r.city) })
        // Only if nothing changed since it was read; a change in between leaves it for the next time.
        .where(
          and(
            eq(orders.id, r.id),
            isNull(orders.searchKey),
            eq(orders.name, r.name),
            eq(orders.city, r.city),
            r.fbName === null ? isNull(orders.fbName) : eq(orders.fbName, r.fbName),
          ),
        ),
    );
    const [first, ...rest] = updates;
    await db.batch([first, ...rest]);
  }
  return rows.length;
}

ALTER TABLE `orders` ADD `search_key` text;
--> statement-breakpoint
-- Whatever code changes an order's name, Facebook name or city, its search key is emptied here and built again
-- by fillOrderSearchKeys (src/db/order-search.ts) before the next search. A statement that sets the key itself
-- along with them keeps it.
CREATE TRIGGER IF NOT EXISTS `orders_search_key_stale`
AFTER UPDATE OF `name`, `fb_name`, `city` ON `orders`
WHEN NEW.`search_key` IS OLD.`search_key`
  AND (NEW.`name` IS NOT OLD.`name` OR NEW.`fb_name` IS NOT OLD.`fb_name` OR NEW.`city` IS NOT OLD.`city`)
BEGIN
  UPDATE `orders` SET `search_key` = NULL WHERE `id` = NEW.`id`;
END;

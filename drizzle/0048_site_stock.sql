ALTER TABLE `order_items` ADD `stock_taken` integer;--> statement-breakpoint
ALTER TABLE `products` ADD `on_hand` integer;--> statement-breakpoint
ALTER TABLE `products` ADD `color_on_hand` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
UPDATE `order_items` SET `stock_taken` = 0 WHERE coalesce(`merged_from_id`, `order_id`) IN (SELECT `id` FROM `orders` WHERE `source` = 'site');

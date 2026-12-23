ALTER TABLE `order_items` ADD `merged_from_id` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `merged_into_id` integer;--> statement-breakpoint
CREATE INDEX `orders_merged_idx` ON `orders` (`merged_into_id`);
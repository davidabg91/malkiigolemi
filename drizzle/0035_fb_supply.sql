CREATE TABLE `supplier_orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer,
	`fb_post_id` integer,
	`name` text NOT NULL,
	`color` text,
	`qty` integer NOT NULL,
	`received` integer,
	`arrived_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`fb_post_id`) REFERENCES `fb_posts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `order_items` ADD `supplier_order_id` integer REFERENCES supplier_orders(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `order_items` ADD `arrived_at` integer;--> statement-breakpoint
CREATE INDEX `order_items_supplier_idx` ON `order_items` (`supplier_order_id`);--> statement-breakpoint
UPDATE `order_items` SET `arrived_at` = (SELECT `ready_at` FROM `orders` WHERE `orders`.`id` = `order_items`.`order_id`) WHERE `order_id` IN (SELECT `id` FROM `orders` WHERE `ready_at` IS NOT NULL);

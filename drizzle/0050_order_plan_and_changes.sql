ALTER TABLE `orders` ADD `admin_note` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `ship_on` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `refund_due` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `goods_due` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `shop_pays_shipping` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `orders_ship_on_idx` ON `orders` (`ship_on`);
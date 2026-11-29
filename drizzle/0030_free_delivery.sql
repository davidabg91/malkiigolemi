ALTER TABLE `products` ADD `free_delivery` text;--> statement-breakpoint
ALTER TABLE `products` ADD `free_delivery_address` integer DEFAULT false NOT NULL;
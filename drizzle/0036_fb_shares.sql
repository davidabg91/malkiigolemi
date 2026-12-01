CREATE TABLE `fb_shares` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`text` text NOT NULL,
	`auto` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`error` text,
	`post_url` text,
	`started_at` integer,
	`posted_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `fb_shares_status_idx` ON `fb_shares` (`status`);--> statement-breakpoint
CREATE INDEX `fb_shares_product_idx` ON `fb_shares` (`product_id`);
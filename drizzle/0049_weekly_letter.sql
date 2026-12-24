CREATE TABLE `letter_optouts` (
	`person` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `letter_sends` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`letter_id` integer NOT NULL,
	`person` text NOT NULL,
	`email` text,
	`token` text NOT NULL,
	`status` text DEFAULT 'waiting' NOT NULL,
	`error` text,
	`sent_at` integer,
	`clicked_at` integer,
	`clicks` integer DEFAULT 0 NOT NULL,
	`left_at` integer,
	FOREIGN KEY (`letter_id`) REFERENCES `letters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `letter_sends_token_unique` ON `letter_sends` (`token`);--> statement-breakpoint
CREATE UNIQUE INDEX `letter_sends_person_idx` ON `letter_sends` (`letter_id`,`person`);--> statement-breakpoint
CREATE INDEX `letter_sends_status_idx` ON `letter_sends` (`letter_id`,`status`);--> statement-breakpoint
CREATE INDEX `letter_sends_who_idx` ON `letter_sends` (`person`);--> statement-breakpoint
CREATE TABLE `letters` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day` text NOT NULL,
	`subject` text NOT NULL,
	`subject_by_hand` integer DEFAULT false NOT NULL,
	`promo_ids` text DEFAULT '[]' NOT NULL,
	`fresh_ids` text DEFAULT '[]' NOT NULL,
	`locked_until` integer,
	`problem` text,
	`finished_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `letters_day_unique` ON `letters` (`day`);--> statement-breakpoint
ALTER TABLE `orders` ADD `letter_id` integer;--> statement-breakpoint
CREATE INDEX `orders_letter_idx` ON `orders` (`letter_id`);
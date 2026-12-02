CREATE TABLE `fb_reads` (
	`fb_id` text PRIMARY KEY NOT NULL,
	`comments` integer NOT NULL,
	`read_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `fb_runs` ADD `seen` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `fb_runs` ADD `unchanged` integer DEFAULT 0 NOT NULL;
CREATE TABLE `fb_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`data` text NOT NULL,
	`at` integer NOT NULL
);

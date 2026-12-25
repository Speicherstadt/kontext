CREATE TABLE `domain_logo` (
	`domain` text PRIMARY KEY NOT NULL,
	`asked_at` integer NOT NULL,
	`checked_at` integer,
	`type` text,
	`image` blob
);

CREATE TABLE `scheduled_mails` (
	`account_id` text NOT NULL,
	`email_id` text NOT NULL,
	`send_at` integer NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `email_id`)
);
--> statement-breakpoint
CREATE INDEX `scheduled_mails_send_at` ON `scheduled_mails` (`send_at`);
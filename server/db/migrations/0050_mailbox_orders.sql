CREATE TABLE `mailbox_orders` (
	`member_id` text PRIMARY KEY NOT NULL,
	`account_ids` text NOT NULL,
	`updated_at` integer NOT NULL
);

CREATE TABLE `pgp_own_passkeys` (
	`member_id` text NOT NULL,
	`credential_id` text NOT NULL,
	`private_key` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`member_id`, `credential_id`),
	FOREIGN KEY (`member_id`) REFERENCES `pgp_own`(`member_id`) ON UPDATE no action ON DELETE cascade
);

ALTER TABLE `stalwart_grant` ADD `second_step` text;
--> statement-breakpoint
UPDATE `stalwart_grant` SET `second_step` = 'sso' WHERE `issuer` <> '';

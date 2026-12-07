CREATE TABLE `project_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `project_groups_name_unique` ON `project_groups` (`name`);--> statement-breakpoint
ALTER TABLE `projects` ADD `group_id` text;
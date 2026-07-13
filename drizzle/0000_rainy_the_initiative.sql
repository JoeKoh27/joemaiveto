CREATE TABLE `broadcast_state` (
	`room` text PRIMARY KEY NOT NULL,
	`payload` text NOT NULL,
	`updated_at` integer NOT NULL
);

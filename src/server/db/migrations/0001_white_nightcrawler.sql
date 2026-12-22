ALTER TABLE "dishes" DROP CONSTRAINT "dishes_spice_level_check";--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_spice_level_check" CHECK ("dishes"."spice_level" BETWEEN 0 AND 5);
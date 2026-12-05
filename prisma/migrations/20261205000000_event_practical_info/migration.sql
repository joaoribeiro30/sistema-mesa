BEGIN;

ALTER TABLE "events"
    ADD COLUMN "address" VARCHAR(240),
    ADD COLUMN "doors_open_at" TIMESTAMPTZ(3),
    ADD COLUMN "age_rating" VARCHAR(120),
    ADD COLUMN "limit_per_order" INTEGER CHECK ("limit_per_order" IS NULL OR "limit_per_order" BETWEEN 1 AND 50),
    ADD COLUMN "support_contact" VARCHAR(120);

COMMIT;

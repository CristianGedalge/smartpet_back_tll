import { MigrationInterface, QueryRunner } from 'typeorm';

export class NormalizePaymentSubscription1795110000000 implements MigrationInterface {
  name = 'NormalizePaymentSubscription1795110000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      'LOCK TABLE "pago", "suscripcion" IN SHARE ROW EXCLUSIVE MODE',
    );
    await runner.query(`DO $$ BEGIN
      IF EXISTS (
        SELECT 1 FROM "pago" p
        LEFT JOIN "suscripcion" s ON s."id" = p."suscripcion_id"
        WHERE s."id" IS NULL
          OR p."usuario_id" IS DISTINCT FROM s."usuario_id"
          OR p."plan_id" IS DISTINCT FROM s."plan_id"
      ) THEN
        RAISE EXCEPTION 'Payment subscription mismatch: normalization aborted';
      END IF;
    END $$`);
    await runner.query(`ALTER TABLE "pago"
      DROP CONSTRAINT "FK_pago_usuario",
      DROP CONSTRAINT "FK_pago_plan",
      DROP COLUMN "usuario_id",
      DROP COLUMN "plan_id"`);
    await runner.query(
      'CREATE INDEX "IDX_pago_suscripcion" ON "pago" ("suscripcion_id")',
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'LOCK TABLE "pago", "suscripcion" IN SHARE ROW EXCLUSIVE MODE',
    );
    await runner.query(`ALTER TABLE "pago"
      ADD COLUMN "usuario_id" uuid,
      ADD COLUMN "plan_id" uuid`);
    await runner.query(`UPDATE "pago" p
      SET "usuario_id" = s."usuario_id", "plan_id" = s."plan_id"
      FROM "suscripcion" s WHERE s."id" = p."suscripcion_id"`);
    await runner.query(`ALTER TABLE "pago"
      ALTER COLUMN "usuario_id" SET NOT NULL,
      ALTER COLUMN "plan_id" SET NOT NULL,
      ADD CONSTRAINT "FK_pago_usuario" FOREIGN KEY ("usuario_id")
        REFERENCES "usuario"("id") ON DELETE CASCADE,
      ADD CONSTRAINT "FK_pago_plan" FOREIGN KEY ("plan_id")
        REFERENCES "plan"("id") ON DELETE RESTRICT`);
    await runner.query('DROP INDEX "IDX_pago_suscripcion"');
  }
}

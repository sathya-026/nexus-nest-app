import { MigrationInterface, QueryRunner } from "typeorm";

export class AddJobsTable1798629551764 implements MigrationInterface {
    name = 'AddJobsTable1798629551764'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "jobs" ("id" uuid NOT NULL, "org_id" uuid NOT NULL, "agent_id" uuid NOT NULL, "type" character varying(50) NOT NULL, "input" jsonb NOT NULL, "status" character varying(20) NOT NULL DEFAULT 'queued', "result" jsonb, "error" text, "attempts" integer NOT NULL DEFAULT '0', "max_attempts" integer NOT NULL DEFAULT '5', "run_after" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "locked_by" character varying(100), "lease_expires_at" TIMESTAMP WITH TIME ZONE, "dedupe_key" character varying(255), "request_id" character varying(64), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_jobs_status" CHECK ("status" IN ('queued', 'running', 'succeeded', 'failed')), CONSTRAINT "PK_jobs" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_jobs_active_dedupe" ON "jobs" ("dedupe_key") WHERE "status" IN ('queued', 'running')`);
        await queryRunner.query(`CREATE INDEX "IDX_jobs_lease" ON "jobs" ("lease_expires_at") WHERE "status" = 'running'`);
        await queryRunner.query(`CREATE INDEX "IDX_jobs_claim" ON "jobs" ("run_after") WHERE "status" = 'queued'`);
        await queryRunner.query(`ALTER TABLE "jobs" ADD CONSTRAINT "FK_jobs_agent" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`
            INSERT INTO "jobs" ("id", "org_id", "agent_id", "type", "input", "dedupe_key")
            SELECT gen_random_uuid(), a."org_id", d."agent_id", 'index_document',
                    jsonb_build_object('document_id', d."id"), 'index_document:' || d."id"
            FROM "documents" d
            JOIN "agents" a ON a."id" = d."agent_id"
            WHERE d."status" = 'indexing'
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "jobs" DROP CONSTRAINT "FK_jobs_agent"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_jobs_claim"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_jobs_lease"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_jobs_active_dedupe"`);
        await queryRunner.query(`DROP TABLE "jobs"`);
    }

}

import { MigrationInterface, QueryRunner } from "typeorm";

export class McpToolsAndAgentLinks1798272374655 implements MigrationInterface {
    name = 'McpToolsAndAgentLinks1798272374655';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "tools" DROP CONSTRAINT "FK_35c67d65ff68f53daf154d862db"`);
        await queryRunner.query(`ALTER TABLE "tool_calls" DROP CONSTRAINT "tool_calls_tool_ref_xor"`);
        await queryRunner.query(`
            CREATE TABLE "mcp" (
                "id" BIGSERIAL NOT NULL,
                "org_id" uuid NOT NULL,
                "name" character varying(255) NOT NULL,
                "endpoint_url" text NOT NULL,
                "auth_type" character varying(50) NOT NULL DEFAULT 'none',
                "server_type" character varying(50) NOT NULL DEFAULT 'external',
                "headers" jsonb,
                "status" boolean NOT NULL DEFAULT true,
                "last_synced_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_8d67eeb70e7ea0332150517d1cb" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "agent_tools" (
                "id" BIGSERIAL NOT NULL,
                "agent_id" uuid NOT NULL,
                "tool_id" bigint NOT NULL,
                "is_enabled" boolean NOT NULL DEFAULT true,
                "description_override" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_e8d4875844d8db55922c4cc5308" UNIQUE ("agent_id", "tool_id"),
                CONSTRAINT "PK_950db085e94f8d3fd8b9728d62b" PRIMARY KEY ("id")
            )
        `);

        await queryRunner.query(`ALTER TABLE "tools" ADD "org_id" uuid`);
        await queryRunner.query(`
            UPDATE "tools" AS tool
            SET "org_id" = agent."org_id"
            FROM "agents" AS agent
            WHERE agent."id" = tool."agent_id"
        `);
        await queryRunner.query(`
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM "tools" WHERE "org_id" IS NULL) THEN
                    RAISE EXCEPTION 'Cannot backfill tools.org_id: one or more tools have no matching agent';
                END IF;
            END;
            $$;
        `);
        await queryRunner.query(`
            INSERT INTO "agent_tools" ("agent_id", "tool_id")
            SELECT "agent_id", "id" FROM "tools"
        `);
        await queryRunner.query(`ALTER TABLE "tools" ALTER COLUMN "org_id" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "tools" DROP COLUMN "agent_id"`);
        await queryRunner.query(`ALTER TABLE "tools" ADD "mcp_server_id" bigint`);
        await queryRunner.query(`ALTER TABLE "tools" ADD "mcp_tool_name" character varying(255)`);

        await queryRunner.query(`
            UPDATE "tool_calls" AS tool_call
            SET "tool_name" = tool."name"
            FROM "tools" AS tool
            WHERE tool_call."tool_id" = tool."id"
              AND tool_call."tool_name" IS NULL
        `);
        await queryRunner.query(`
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM "tool_calls" WHERE "tool_name" IS NULL) THEN
                    RAISE EXCEPTION 'Cannot make tool_calls.tool_name required: one or more calls have no name';
                END IF;
                IF EXISTS (SELECT 1 FROM "tool_calls" WHERE length("tool_name") > 255) THEN
                    RAISE EXCEPTION 'Cannot narrow tool_calls.tool_name to 255 characters: longer values exist';
                END IF;
            END;
            $$;
        `);
        await queryRunner.query(`
            ALTER TABLE "tool_calls"
            ALTER COLUMN "tool_name" TYPE character varying(255)
            USING "tool_name"::character varying(255)
        `);
        await queryRunner.query(`ALTER TABLE "tool_calls" ALTER COLUMN "tool_name" SET NOT NULL`);

        await queryRunner.query(`ALTER TABLE "agent_tools" ADD CONSTRAINT "FK_6cd8d0d6927bc95c8767e44eb79" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "agent_tools" ADD CONSTRAINT "FK_5f5ed36361643858d499d142adb" FOREIGN KEY ("tool_id") REFERENCES "tools"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tools" ADD CONSTRAINT "FK_49d1109887fbcc2be40e3548eaa" FOREIGN KEY ("mcp_server_id") REFERENCES "mcp"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            DO $$
            BEGIN
                IF EXISTS (
                    SELECT 1
                    FROM "tools" AS tool
                    LEFT JOIN "agent_tools" AS assignment ON assignment."tool_id" = tool."id"
                    GROUP BY tool."id"
                    HAVING COUNT(assignment."agent_id") <> 1
                ) THEN
                    RAISE EXCEPTION 'Cannot revert tools to one-agent ownership: every tool must have exactly one agent assignment';
                END IF;
            END;
            $$;
        `);
        await queryRunner.query(`ALTER TABLE "tools" ADD "agent_id" uuid`);
        await queryRunner.query(`
            UPDATE "tools" AS tool
            SET "agent_id" = assignment."agent_id"
            FROM "agent_tools" AS assignment
            WHERE assignment."tool_id" = tool."id"
        `);
        await queryRunner.query(`ALTER TABLE "tools" ALTER COLUMN "agent_id" SET NOT NULL`);

        await queryRunner.query(`ALTER TABLE "tools" DROP CONSTRAINT "FK_49d1109887fbcc2be40e3548eaa"`);
        await queryRunner.query(`ALTER TABLE "agent_tools" DROP CONSTRAINT "FK_5f5ed36361643858d499d142adb"`);
        await queryRunner.query(`ALTER TABLE "agent_tools" DROP CONSTRAINT "FK_6cd8d0d6927bc95c8767e44eb79"`);
        await queryRunner.query(`ALTER TABLE "tools" DROP COLUMN "mcp_tool_name"`);
        await queryRunner.query(`ALTER TABLE "tools" DROP COLUMN "mcp_server_id"`);
        await queryRunner.query(`ALTER TABLE "tools" DROP COLUMN "org_id"`);
        await queryRunner.query(`DROP TABLE "agent_tools"`);
        await queryRunner.query(`DROP TABLE "mcp"`);

        await queryRunner.query(`ALTER TABLE "tool_calls" ALTER COLUMN "tool_name" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ALTER COLUMN "tool_name" TYPE text`);
        await queryRunner.query(`UPDATE "tool_calls" SET "tool_name" = NULL WHERE "tool_id" IS NOT NULL`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_tool_ref_xor" CHECK (("tool_id" IS NOT NULL) <> ("tool_name" IS NOT NULL))`);
        await queryRunner.query(`ALTER TABLE "tools" ADD CONSTRAINT "FK_35c67d65ff68f53daf154d862db" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }
}

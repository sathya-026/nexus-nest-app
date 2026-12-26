import { MigrationInterface, QueryRunner } from "typeorm";

export class McpToolsAndAgentLinks1798272374655 implements MigrationInterface {
    name = 'McpToolsAndAgentLinks1798272374655'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "tools" DROP CONSTRAINT "FK_35c67d65ff68f53daf154d862db"`);
        await queryRunner.query(`ALTER TABLE "tool_calls" DROP CONSTRAINT "tool_calls_tool_ref_xor"`);
        await queryRunner.query(`CREATE TABLE "mcp" ("id" BIGSERIAL NOT NULL, "org_id" uuid NOT NULL, "name" character varying(255) NOT NULL, "endpoint_url" text NOT NULL, "auth_type" character varying(50) NOT NULL DEFAULT 'none', "server_type" character varying(50) NOT NULL DEFAULT 'external', "headers" jsonb, "status" boolean NOT NULL DEFAULT true, "last_synced_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_8d67eeb70e7ea0332150517d1cb" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "agent_tools" ("id" BIGSERIAL NOT NULL, "agent_id" uuid NOT NULL, "tool_id" bigint NOT NULL, "is_enabled" boolean NOT NULL DEFAULT true, "description_override" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_e8d4875844d8db55922c4cc5308" UNIQUE ("agent_id", "tool_id"), CONSTRAINT "PK_950db085e94f8d3fd8b9728d62b" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "tools" DROP COLUMN "agent_id"`);
        await queryRunner.query(`ALTER TABLE "tools" ADD "org_id" uuid NOT NULL`);
        await queryRunner.query(`ALTER TABLE "tools" ADD "mcp_server_id" bigint`);
        await queryRunner.query(`ALTER TABLE "tools" ADD "mcp_tool_name" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "tool_calls" DROP CONSTRAINT "FK_6b919572e72dacc7a2d9b5cbcc5"`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ALTER COLUMN "tool_id" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "tool_calls" DROP COLUMN "tool_name"`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ADD "tool_name" character varying(255) NOT NULL`);
        await queryRunner.query(`ALTER TABLE "agent_tools" ADD CONSTRAINT "FK_6cd8d0d6927bc95c8767e44eb79" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "agent_tools" ADD CONSTRAINT "FK_5f5ed36361643858d499d142adb" FOREIGN KEY ("tool_id") REFERENCES "tools"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tools" ADD CONSTRAINT "FK_49d1109887fbcc2be40e3548eaa" FOREIGN KEY ("mcp_server_id") REFERENCES "mcp"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ADD CONSTRAINT "FK_6b919572e72dacc7a2d9b5cbcc5" FOREIGN KEY ("tool_id") REFERENCES "tools"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "tool_calls" DROP CONSTRAINT "FK_6b919572e72dacc7a2d9b5cbcc5"`);
        await queryRunner.query(`ALTER TABLE "tools" DROP CONSTRAINT "FK_49d1109887fbcc2be40e3548eaa"`);
        await queryRunner.query(`ALTER TABLE "agent_tools" DROP CONSTRAINT "FK_5f5ed36361643858d499d142adb"`);
        await queryRunner.query(`ALTER TABLE "agent_tools" DROP CONSTRAINT "FK_6cd8d0d6927bc95c8767e44eb79"`);
        await queryRunner.query(`ALTER TABLE "tool_calls" DROP COLUMN "tool_name"`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ADD "tool_name" text`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ALTER COLUMN "tool_id" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ADD CONSTRAINT "FK_6b919572e72dacc7a2d9b5cbcc5" FOREIGN KEY ("tool_id") REFERENCES "tools"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tools" DROP COLUMN "mcp_tool_name"`);
        await queryRunner.query(`ALTER TABLE "tools" DROP COLUMN "mcp_server_id"`);
        await queryRunner.query(`ALTER TABLE "tools" DROP COLUMN "org_id"`);
        await queryRunner.query(`ALTER TABLE "tools" ADD "agent_id" uuid NOT NULL`);
        await queryRunner.query(`DROP TABLE "agent_tools"`);
        await queryRunner.query(`DROP TABLE "mcp"`);
        await queryRunner.query(`ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_tool_ref_xor" CHECK (((tool_id IS NOT NULL) <> (tool_name IS NOT NULL)))`);
        await queryRunner.query(`ALTER TABLE "tools" ADD CONSTRAINT "FK_35c67d65ff68f53daf154d862db" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

}

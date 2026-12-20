import { MigrationInterface, QueryRunner } from "typeorm";

export class AddNameToToolCallEntitiy1790877329772 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE messages ALTER COLUMN content DROP NOT NULL;

            ALTER TABLE tool_calls ADD COLUMN tool_name text;
            ALTER TABLE tool_calls ALTER COLUMN tool_id DROP NOT NULL;
            ALTER TABLE tool_calls ADD CONSTRAINT tool_calls_tool_ref_xor
                CHECK ((tool_id IS NOT NULL) <> (tool_name IS NOT NULL));
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE messages ALTER COLUMN content SET NOT NULL;

            ALTER TABLE tool_calls DROP CONSTRAINT tool_calls_tool_ref_xor;
            ALTER TABLE tool_calls ALTER COLUMN tool_id SET NOT NULL;
            ALTER TABLE tool_calls DROP COLUMN tool_name;
        `);
    }

}

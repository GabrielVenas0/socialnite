export class AddPerceptualHash1770000000000 {
    name = 'AddPerceptualHash1770000000000'

    async up(queryRunner) {
        await queryRunner.query(`ALTER TABLE "drive_file" ADD COLUMN "phash" bit(64)`);
        await queryRunner.query(`ALTER TABLE "drive_file" ADD COLUMN "phashMid" bit(64)`);
        await queryRunner.query(`ALTER TABLE "drive_file" ADD COLUMN "phashEnd" bit(64)`);
        await queryRunner.query(`ALTER TABLE "drive_file" ADD COLUMN "deduplicatedFromId" character varying(32)`);
        await queryRunner.query(`CREATE INDEX "IDX_drive_file_phash" ON "drive_file" ("phash") WHERE "phash" IS NOT NULL`);
    }

    async down(queryRunner) {
        await queryRunner.query(`DROP INDEX "public"."IDX_drive_file_phash"`);
        await queryRunner.query(`ALTER TABLE "drive_file" DROP COLUMN "deduplicatedFromId"`);
        await queryRunner.query(`ALTER TABLE "drive_file" DROP COLUMN "phashEnd"`);
        await queryRunner.query(`ALTER TABLE "drive_file" DROP COLUMN "phashMid"`);
        await queryRunner.query(`ALTER TABLE "drive_file" DROP COLUMN "phash"`);
    }
}
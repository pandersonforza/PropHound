-- AlterTable: replace teamBonused boolean with bonusNotes text
ALTER TABLE "Project" ADD COLUMN "bonusNotes" TEXT;
UPDATE "Project" SET "bonusNotes" = 'Bonus paid' WHERE "teamBonused" = true;
ALTER TABLE "Project" DROP COLUMN "teamBonused";

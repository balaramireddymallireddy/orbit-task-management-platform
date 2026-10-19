-- DropIndex
DROP INDEX "Task_identifier_key";

-- CreateIndex
CREATE UNIQUE INDEX "Task_projectId_identifier_key" ON "Task"("projectId", "identifier");


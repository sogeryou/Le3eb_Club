-- Optional stable Apple binding. Existing users remain NULL; no identity or business rows are rewritten.
ALTER TABLE "User" ADD COLUMN "appleSubject" TEXT;
CREATE UNIQUE INDEX "User_appleSubject_key" ON "User"("appleSubject");

-- CreateEnum
CREATE TYPE "GreetingTextId" AS ENUM ('welcome', 'play', 'help', 'team');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "greetingsOff" BOOLEAN;

-- CreateTable
CREATE TABLE "Greeting" (
    "id" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "textId" "GreetingTextId" NOT NULL,
    "day" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "repliedAt" DOUBLE PRECISION,

    CONSTRAINT "Greeting_pkey" PRIMARY KEY ("id")
);

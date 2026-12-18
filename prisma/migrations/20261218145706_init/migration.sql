-- CreateEnum
CREATE TYPE "PingSource" AS ENUM ('SCHEDULED', 'MANUAL');

-- CreateTable
CREATE TABLE "MonitoredUrl" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "url" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastCheckedAt" TIMESTAMP(3),
    "lastHttpStatus" INTEGER,
    "lastResponseTimeMs" INTEGER,
    "lastSuccess" BOOLEAN,
    "nextPingAt" TIMESTAMP(3),
    "nextScheduledPingAt" TIMESTAMP(3),
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "processingUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonitoredUrl_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PingLog" (
    "id" TEXT NOT NULL,
    "monitoredUrlId" TEXT NOT NULL,
    "source" "PingSource" NOT NULL DEFAULT 'SCHEDULED',
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "success" BOOLEAN NOT NULL,
    "httpStatus" INTEGER,
    "responseTimeMs" INTEGER,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PingLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MonitoredUrl_url_key" ON "MonitoredUrl"("url");

-- CreateIndex
CREATE INDEX "MonitoredUrl_isActive_nextPingAt_idx" ON "MonitoredUrl"("isActive", "nextPingAt");

-- CreateIndex
CREATE INDEX "MonitoredUrl_createdAt_idx" ON "MonitoredUrl"("createdAt");

-- CreateIndex
CREATE INDEX "PingLog_monitoredUrlId_createdAt_idx" ON "PingLog"("monitoredUrlId", "createdAt");

-- AddForeignKey
ALTER TABLE "PingLog" ADD CONSTRAINT "PingLog_monitoredUrlId_fkey" FOREIGN KEY ("monitoredUrlId") REFERENCES "MonitoredUrl"("id") ON DELETE CASCADE ON UPDATE CASCADE;

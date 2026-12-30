-- "Employers waiting for you": the employers' emails the user has dealt with,
-- and which reminders went out, so each goes out once.
CREATE TABLE "employer_replies_done" (
    "userId" TEXT NOT NULL,
    "replyId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employer_replies_done_pkey" PRIMARY KEY ("userId","replyId")
);

CREATE TABLE "employer_reminders" (
    "userId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employer_reminders_pkey" PRIMARY KEY ("userId","slot")
);

ALTER TABLE "employer_replies_done" ADD CONSTRAINT "employer_replies_done_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "employer_reminders" ADD CONSTRAINT "employer_reminders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

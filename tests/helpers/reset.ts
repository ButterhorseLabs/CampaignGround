import { PrismaClient } from "@prisma/client";

// All app tables, in no particular order — foreign-key checks are deferred
// to commit, by which point every table is empty. Used to reset the test
// database to a clean slate mid-run (see 00-onboarding.test.ts).
const TABLES = [
  "User",
  "Campaign",
  "CampaignMembership",
  "Invite",
  "Precinct",
  "Household",
  "Voter",
  "Volunteer",
  "Donor",
  "Donation",
  "Event",
  "EventAttendee",
  "Task",
  "CanvassLog",
  "CallLog",
  "ContactClaim",
  "PasswordResetToken",
];

export async function resetTestDatabase(testUrl: string): Promise<void> {
  const client = new PrismaClient({ datasources: { db: { url: testUrl } } });
  try {
    await client.$transaction([
      client.$executeRawUnsafe("PRAGMA defer_foreign_keys = ON"),
      ...TABLES.map((t) => client.$executeRawUnsafe(`DELETE FROM "${t}"`)),
    ]);
  } finally {
    await client.$disconnect();
  }
}

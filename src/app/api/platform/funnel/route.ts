import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePlatformOwner } from "@/lib/api-auth";
import { summarizeFunnel, type FunnelRow } from "@/lib/activation-funnel";

// SQLite returns MIN() over a DateTime column as epoch-ms bigint, not a Date,
// and COUNT() as bigint.
interface FunnelQueryRow {
  campaignId: string;
  campaignName: string;
  officeSought: string;
  ownerName: string | null;
  teamSize: bigint;
  signedUpAt: Date;
  firstVoterAt: bigint | null;
  firstVolunteerAt: bigint | null;
  firstInviteAt: bigint | null;
  activatedAt: bigint | null;
}

const iso = (ms: bigint | null) => (ms === null ? null : new Date(Number(ms)).toISOString());

// GET /api/platform/funnel — per-campaign setup step times, signup through
// activation, worked out from records the app already stores. Only campaign
// identity (candidate, office, owner's name), times, and counts leave the
// database, never record contents (docs/legal/privacy.md).
export async function GET() {
  const access = await requirePlatformOwner();
  if ("error" in access) return access.error;

  // A volunteer "besides the owner" is any roster entry not linked to one of
  // the campaign's owners. Any logged canvass or call is a contact attempt.
  const rows = await db.$queryRaw<FunnelQueryRow[]>`
    SELECT
      c."id" AS "campaignId",
      c."candidateName" AS "campaignName",
      c."officeSought" AS "officeSought",
      (SELECT u."name" FROM "CampaignMembership" m JOIN "User" u ON u."id" = m."userId"
        WHERE m."campaignId" = c."id" AND m."role" = 'owner'
        ORDER BY m."createdAt" LIMIT 1) AS "ownerName",
      (SELECT COUNT(*) FROM "CampaignMembership" m WHERE m."campaignId" = c."id") AS "teamSize",
      c."createdAt" AS "signedUpAt",
      (SELECT MIN(v."createdAt") FROM "Voter" v WHERE v."campaignId" = c."id") AS "firstVoterAt",
      (SELECT MIN(vol."createdAt") FROM "Volunteer" vol
        WHERE vol."campaignId" = c."id"
          AND NOT EXISTS (
            SELECT 1 FROM "CampaignMembership" m
            WHERE m."campaignId" = c."id" AND m."role" = 'owner' AND m."userId" = vol."userId"
          )) AS "firstVolunteerAt",
      (SELECT MIN(i."createdAt") FROM "Invite" i WHERE i."campaignId" = c."id") AS "firstInviteAt",
      -- Earliest of the two; SQLite's scalar MIN() is NULL if either side is.
      MIN(COALESCE(cl."first", ca."first"), COALESCE(ca."first", cl."first")) AS "activatedAt"
    FROM "Campaign" c
    LEFT JOIN (SELECT "campaignId", MIN("createdAt") AS "first" FROM "CanvassLog" GROUP BY "campaignId") cl
      ON cl."campaignId" = c."id"
    LEFT JOIN (SELECT "campaignId", MIN("createdAt") AS "first" FROM "CallLog" GROUP BY "campaignId") ca
      ON ca."campaignId" = c."id"
    ORDER BY c."createdAt" DESC
  `;

  const items: FunnelRow[] = rows.map((r) => ({
    campaignId: r.campaignId,
    campaignName: r.campaignName,
    officeSought: r.officeSought,
    ownerName: r.ownerName,
    teamSize: Number(r.teamSize),
    signedUpAt: r.signedUpAt.toISOString(),
    firstVoterAt: iso(r.firstVoterAt),
    firstVolunteerAt: iso(r.firstVolunteerAt),
    firstInviteAt: iso(r.firstInviteAt),
    activatedAt: iso(r.activatedAt),
  }));

  return NextResponse.json({ summary: summarizeFunnel(items), items });
}

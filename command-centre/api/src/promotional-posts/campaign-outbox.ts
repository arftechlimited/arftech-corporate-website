import type { PromotionalDatabase } from "./contracts.js";

export interface CampaignFetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
export type CampaignFetcher = (input: string | URL | Request, init?: RequestInit) => Promise<CampaignFetchResponse>;

interface ClaimedCampaign {
  id: string;
  post_id: string;
  campaign_id: string;
  title: string;
  body: string;
  destination_url: string | null;
  attempts: number;
}
interface CampaignResult {
  accepted?: boolean;
  duplicate?: boolean;
  recipient_count?: number;
}

function internalActionUrl(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value.slice(0, 2048);
}

export async function enqueueActivePromotionalCampaigns(db: PromotionalDatabase): Promise<number> {
  const result = await db.query<{ post_id: string }>(
    `INSERT INTO promotional_campaign_outbox (post_id)
     SELECT p.id FROM promotional_posts p
     WHERE p.status='published' AND p.destination_scope='homepage'
       AND (p.starts_at IS NULL OR p.starts_at<=now())
       AND (p.ends_at IS NULL OR p.ends_at>now())
     ON CONFLICT (post_id) DO NOTHING
     RETURNING post_id`,
  );
  return result.rows.length;
}

export async function dispatchPendingPromotionalCampaigns(
  db: PromotionalDatabase,
  fetcher: CampaignFetcher | undefined,
  secret: string | undefined,
  apiBaseUrl = "https://api.arftech.com.ng",
  limit = 10,
): Promise<{ enqueued: number; sent: number; deferred: number }> {
  const enqueued = await enqueueActivePromotionalCampaigns(db);
  if (!fetcher || !secret || secret.length < 32) return { enqueued, sent: 0, deferred: 0 };

  const claimed = await db.query<ClaimedCampaign>(
    `WITH due AS (
       SELECT o.id
       FROM promotional_campaign_outbox o
       JOIN promotional_posts p ON p.id=o.post_id
       WHERE p.status='published' AND p.destination_scope='homepage'
         AND (p.starts_at IS NULL OR p.starts_at<=now())
         AND (p.ends_at IS NULL OR p.ends_at>now())
         AND (
           (o.status='pending' AND o.next_attempt_at<=now())
           OR (o.status='processing' AND o.locked_until<now())
         )
       ORDER BY o.created_at
       FOR UPDATE OF o SKIP LOCKED
       LIMIT $1
     )
     UPDATE promotional_campaign_outbox o
       SET status='processing', attempts=o.attempts+1,
           locked_until=now()+interval '10 minutes'
     FROM due, promotional_posts p
     WHERE o.id=due.id AND p.id=o.post_id
     RETURNING o.id,o.post_id,o.campaign_id,o.attempts,p.title,
       COALESCE(NULLIF(trim(p.body),''),p.title) AS body,p.destination_url`,
    [Math.max(1, Math.min(50, limit))],
  );

  let sent = 0;
  let deferred = 0;
  for (const item of claimed.rows) {
    try {
      const response = await fetcher(
        new URL("/api/internal/admin/customer-promotion-campaigns", apiBaseUrl),
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-arftech-promotion-campaign-secret": secret,
          },
          signal: AbortSignal.timeout(10_000),
          body: JSON.stringify({
            post_id: item.post_id,
            campaign_id: item.campaign_id,
            status: "published",
            title: item.title.slice(0, 140),
            body: item.body.slice(0, 2000),
            action_url: internalActionUrl(item.destination_url),
          }),
        },
      );
      const result = response.ok ? await response.json() as CampaignResult : {};
      if (response.ok && result.accepted === true) {
        await db.query(
          `UPDATE promotional_campaign_outbox
           SET status='sent',sent_at=now(),locked_until=NULL,last_error=NULL,
               recipient_count=$2
           WHERE id=$1::uuid`,
          [item.id, Number.isSafeInteger(result.recipient_count) ? result.recipient_count : 0],
        );
        sent++;
      } else {
        const retryMinutes = response.status === 400 || response.status === 401 || response.status === 403 ? 60 : Math.min(60, 2 ** Math.min(item.attempts, 6));
        await db.query(
          `UPDATE promotional_campaign_outbox
           SET status='pending',locked_until=NULL,
               next_attempt_at=now()+($2::text || ' minutes')::interval,
               last_error=$3
           WHERE id=$1::uuid`,
          [item.id, retryMinutes, `platform_api_http_${response.status}`],
        );
        deferred++;
      }
    } catch {
      await db.query(
        `UPDATE promotional_campaign_outbox
         SET status='pending',locked_until=NULL,
             next_attempt_at=now()+($2::text || ' minutes')::interval,
             last_error='platform_api_unreachable'
         WHERE id=$1::uuid`,
        [item.id, Math.min(60, 2 ** Math.min(item.attempts, 6))],
      );
      deferred++;
    }
  }
  return { enqueued, sent, deferred };
}

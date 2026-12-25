import { randomUUID } from "node:crypto";
import type { CampaignFetchResponse } from "../promotional-posts/campaign-outbox.js";

export type ProductNotificationFetcher = (input: string | URL | Request, init?: RequestInit) => Promise<CampaignFetchResponse>;

export interface ProductNotificationTransaction {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
export interface ProductNotificationEventInput {
  productId: string;
  eventType: "new_product" | "restock";
  title: string;
  body: string;
}
export async function enqueueCustomerProductNotification(
  tx: ProductNotificationTransaction,
  event: ProductNotificationEventInput,
): Promise<boolean> {
  const table = await tx.query<{ exists: boolean }>(
    "SELECT to_regclass('public.customer_product_notification_outbox') IS NOT NULL AS exists",
  );
  // The guarded production migration may still be pending. Check first so a
  // missing optional notification table never aborts the catalogue transaction.
  // Once the migration is present, the outbox insert shares the caller transaction.
  if (table.rows[0]?.exists !== true) return false;
  const result = await tx.query<{ event_id: string }>(
    `INSERT INTO customer_product_notification_outbox
       (event_id,product_id,event_type,title,body,action_url)
     SELECT $1::uuid,$2::uuid,$3,$4,$5,'/store.html'
     WHERE $3 <> 'restock' OR NOT EXISTS (
       SELECT 1 FROM customer_product_notification_outbox
       WHERE product_id=$2::uuid AND event_type='restock'
         AND created_at>now()-interval '6 hours'
         AND status IN ('pending','processing','sent')
     )
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id`,
    [randomUUID(), event.productId, event.eventType, event.title.trim().slice(0, 140), event.body.trim().slice(0, 2000)],
  );
  return result.rows.length > 0;
}
interface ProductNotificationDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface DueProductNotification {
  id: string;
  event_id: string;
  product_id: string;
  event_type: "new_product" | "restock";
  title: string;
  body: string;
  action_url: string;
  attempts: number;
}
interface NotificationResult { accepted?: boolean; recipient_count?: number; }

function safeActionUrl(value: string): string {
  return value.startsWith("/") && !value.startsWith("//") ? value.slice(0, 2048) : "/store.html";
}

export async function dispatchPendingCustomerProductNotifications(
  db: ProductNotificationDatabase,
  fetcher: ProductNotificationFetcher | undefined,
  secret: string | undefined,
  apiBaseUrl = "https://api.arftech.com.ng",
  limit = 25,
): Promise<{ sent: number; deferred: number }> {
  if (!fetcher || !secret || secret.length < 32) return { sent: 0, deferred: 0 };
  const claimed = await db.query<DueProductNotification>(
    `WITH due AS (
       SELECT id FROM customer_product_notification_outbox
       WHERE ((status='pending' AND next_attempt_at<=now())
          OR (status='processing' AND locked_until<now()))
       ORDER BY created_at
       FOR UPDATE SKIP LOCKED
       LIMIT $1
     )
     UPDATE customer_product_notification_outbox o
       SET status='processing',attempts=o.attempts+1,locked_until=now()+interval '2 minutes'
     FROM due
     WHERE o.id=due.id
     RETURNING o.id,o.event_id,o.product_id,o.event_type,o.title,o.body,o.action_url,o.attempts`,
    [Math.max(1, Math.min(50, limit))],
  );
  let sent = 0;
  let deferred = 0;
  for (const item of claimed.rows) {
    try {
      const response = await fetcher(new URL("/api/internal/admin/customer-promotion-campaigns", apiBaseUrl), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-arftech-promotion-campaign-secret": secret,
        },
        body: JSON.stringify({
          post_id: item.event_id,
          campaign_id: item.event_id,
          status: "published",
          category: "product",
          title: item.title.slice(0, 140),
          body: item.body.slice(0, 2000),
          action_url: safeActionUrl(item.action_url),
        }),
      });
      const result = response.ok ? await response.json() as NotificationResult : {};
      if (response.ok && result.accepted === true) {
        await db.query(
          `UPDATE customer_product_notification_outbox
           SET status='sent',sent_at=now(),locked_until=NULL,last_error=NULL,
               recipient_count=$2
           WHERE id=$1::uuid`,
          [item.id, Number.isSafeInteger(result.recipient_count) ? result.recipient_count : 0],
        );
        sent++;
      } else {
        const retryMinutes = [400,401,403].includes(response.status)
          ? 60 : Math.min(60, 2 ** Math.min(item.attempts, 6));
        await db.query(
          `UPDATE customer_product_notification_outbox
           SET status='pending',locked_until=NULL,
               next_attempt_at=now()+($2::text || ' minutes')::interval,last_error=$3
           WHERE id=$1::uuid`,
          [item.id, retryMinutes, `platform_api_http_${response.status}`],
        );
        deferred++;
      }
    } catch {
      await db.query(
        `UPDATE customer_product_notification_outbox
         SET status='pending',locked_until=NULL,
             next_attempt_at=now()+($2::text || ' minutes')::interval,
             last_error='platform_api_unreachable'
         WHERE id=$1::uuid`,
        [item.id, Math.min(60, 2 ** Math.min(item.attempts, 6))],
      );
      deferred++;
    }
  }
  return { sent, deferred };
}

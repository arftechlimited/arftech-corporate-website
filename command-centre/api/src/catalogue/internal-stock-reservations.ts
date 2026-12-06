import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { RequestHandler } from "express";

interface StockTransaction { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>; }
interface StockDatabase { transaction<T>(work: (tx: StockTransaction) => Promise<T>): Promise<T>; }
const UUID = z.string().uuid();
const reserveSchema = z.object({
  action:z.literal("reserve"), productId:UUID, customerId:UUID.optional(),
  guestTokenHash:z.string().regex(/^[0-9a-f]{64}$/).optional(),
  orderReference:z.string().trim().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/),
  idempotencyKey:z.string().trim().min(16).max(200), quantity:z.number().int().min(1).max(100),
}).strict().refine(v => Boolean(v.customerId) !== Boolean(v.guestTokenHash));
const transitionSchema=z.object({action:z.enum(["commit","release","extend"]),reservationReference:UUID}).strict();
function safeSecretEqual(expected:string,supplied:string|undefined):boolean {
  if(!supplied || expected.length<32) return false;
  const a=Buffer.from(expected,"utf8"), b=Buffer.from(supplied,"utf8");
  return a.length===b.length && timingSafeEqual(a,b);
}
export function createInternalStockReservationsRouter(db:StockDatabase|undefined,sharedSecret:string|undefined,organisationSlug="arftech-limited"):RequestHandler {
  const router=Router();
  router.post("/stock/reservations",async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    if(!sharedSecret || !safeSecretEqual(sharedSecret,req.header("x-arftech-stock-service-secret"))){res.status(401).json({error:"internal_service_unauthorized"});return;}
    if(!db){res.status(503).json({error:"stock_service_unavailable"});return;}
    if(req.body?.action==="reserve"){
      const parsed=reserveSchema.safeParse(req.body);
      if(!parsed.success){res.status(400).json({error:"invalid_reservation_request"});return;}
      try{
        const result=await db.transaction(async tx=>{
          const org=await tx.query<{id:string}>("SELECT id FROM organisations WHERE slug=$1 AND status='active' LIMIT 1",[organisationSlug]);
          const orgId=org.rows[0]?.id;if(!orgId)throw new Error("stock_organisation_unavailable");
          const products=await tx.query<{id:string;name:string;stock_quantity:number;price:string|null}>(
            `SELECT id,name,stock_quantity,price::text AS price FROM catalogue_products
             WHERE id=$1::uuid AND organisation_id=$2::uuid AND workflow_status='approved'
               AND is_published=true AND verified=true AND payment_enabled=true FOR UPDATE`,
            [parsed.data.productId,orgId]);
          const product=products.rows[0];
          if(!product?.price || !/^\d+(\.\d{1,2})?$/.test(product.price) || Number(product.price)<=0)throw new Error("stock_product_not_purchasable");
          const ownerColumn=parsed.data.customerId?"customer_id":"guest_token_hash";
          const ownerValue=parsed.data.customerId??parsed.data.guestTokenHash!;
          const existing=await tx.query<{id:string;status:string;quantity:number;expires_at:Date|string;unit_price:string}>(
            `SELECT id,status,quantity,expires_at,unit_price::text AS unit_price FROM catalogue_stock_reservations
             WHERE ${ownerColumn}=$1 AND checkout_idempotency_key=$2 AND product_id=$3::uuid AND order_reference=$4 LIMIT 1`,
            [ownerValue,parsed.data.idempotencyKey,product.id,parsed.data.orderReference]);
          let reusableReservation: {id:string;unit_price:string}|null=null;
          if(existing.rows[0]){
            const old=existing.rows[0];
            if(old.status==="reserved"&&new Date(old.expires_at).getTime()>Date.now()){
              return {reservationReference:old.id,status:"reserved",productName:product.name,unitPrice:old.unit_price,expiresAt:new Date(old.expires_at).toISOString()};
            }
            if(old.status!=="released"||Number(old.quantity)!==parsed.data.quantity)throw new Error("stock_reservation_no_longer_active");
            reusableReservation={id:old.id,unit_price:old.unit_price};
          }
          await tx.query(`UPDATE catalogue_stock_reservations SET status='expired',updated_at=now()
            WHERE product_id=$1::uuid AND organisation_id=$2::uuid AND status='reserved' AND expires_at<=now()`,[product.id,orgId]);
          const active=await tx.query<{reserved:string}>(`SELECT COALESCE(SUM(quantity),0)::text AS reserved
            FROM catalogue_stock_reservations WHERE product_id=$1::uuid AND organisation_id=$2::uuid
            AND status='reserved' AND expires_at>now()`,[product.id,orgId]);
          if(Number(product.stock_quantity)-Number(active.rows[0]?.reserved??0)<parsed.data.quantity)throw new Error("insufficient_stock");
          if(reusableReservation){
            const renewed=await tx.query<{id:string;expires_at:Date|string}>(`UPDATE catalogue_stock_reservations
              SET status='reserved',expires_at=now()+interval '15 minutes',released_at=NULL,updated_at=now()
              WHERE id=$1::uuid AND status='released' RETURNING id,expires_at`,[reusableReservation.id]);
            if(!renewed.rows[0])throw new Error("stock_reservation_no_longer_active");
            return {reservationReference:renewed.rows[0].id,status:"reserved",productName:product.name,
              unitPrice:reusableReservation.unit_price,expiresAt:new Date(renewed.rows[0].expires_at).toISOString()};
          }
          const saved=await tx.query<{id:string;expires_at:Date|string}>(`INSERT INTO catalogue_stock_reservations
            (organisation_id,product_id,customer_id,guest_token_hash,order_reference,checkout_idempotency_key,
             quantity,unit_price,currency,status,expires_at)
            VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8::numeric,'NGN','reserved',now()+interval '15 minutes')
            RETURNING id,expires_at`,[orgId,product.id,parsed.data.customerId??null,parsed.data.guestTokenHash??null,
              parsed.data.orderReference,parsed.data.idempotencyKey,parsed.data.quantity,product.price]);
          if(!saved.rows[0])throw new Error("stock_reservation_failed");
          return {reservationReference:saved.rows[0].id,status:"reserved",productName:product.name,unitPrice:product.price,expiresAt:new Date(saved.rows[0].expires_at).toISOString()};
        });
        res.status(200).json(result);
      }catch(error){
        const code=error instanceof Error?error.message:"";
        const map:Record<string,number>={stock_organisation_unavailable:503,stock_product_not_purchasable:409,stock_reservation_no_longer_active:409,insufficient_stock:409};
        res.status(map[code]??503).json({error:map[code]?code:"stock_reservation_temporarily_unavailable"});
      }
      return;
    }
    const parsed=transitionSchema.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:"invalid_reservation_transition"});return;}
    try{
      const result=await db.transaction(async tx=>{
        // Keep a single lock order for every stock mutation: product first,
        // reservation second. Reserve already locks the product before it
        // expires reservation rows; commit must not invert that order.
        const initial=await tx.query<{id:string;product_id:string;organisation_id:string}>(
          "SELECT id,product_id,organisation_id FROM catalogue_stock_reservations WHERE id=$1::uuid",[parsed.data.reservationReference]);
        const candidate=initial.rows[0];if(!candidate)throw new Error("stock_reservation_not_found");
        if(parsed.data.action==="commit"){
          const product=await tx.query<{id:string;stock_quantity:number}>(
            "SELECT id,stock_quantity FROM catalogue_products WHERE id=$1::uuid AND organisation_id=$2::uuid FOR UPDATE",
            [candidate.product_id,candidate.organisation_id]);
          if(!product.rows[0])throw new Error("stock_commit_conflict");
        }
        const found=await tx.query<{id:string;product_id:string;organisation_id:string;quantity:number;status:string;expires_at:Date|string}>(
          "SELECT id,product_id,organisation_id,quantity,status,expires_at FROM catalogue_stock_reservations WHERE id=$1::uuid FOR UPDATE",[parsed.data.reservationReference]);
        const row=found.rows[0];if(!row)throw new Error("stock_reservation_not_found");
        if(row.product_id!==candidate.product_id||row.organisation_id!==candidate.organisation_id)throw new Error("stock_reservation_changed");
        const target=parsed.data.action==="commit"?"committed":parsed.data.action==="release"?"released":"reserved";
        if(row.status===target && parsed.data.action!=="extend")return {reservationReference:row.id,status:row.status};
        if(parsed.data.action==="extend"){
          if(row.status!=="reserved")throw new Error("stock_reservation_not_active");
          if(new Date(row.expires_at).getTime()<=Date.now()){
            await tx.query("UPDATE catalogue_stock_reservations SET status='expired',updated_at=now() WHERE id=$1::uuid",[row.id]);
            return {reservationReference:row.id,status:"expired"};
          }
          const extended=await tx.query<{expires_at:Date|string}>(
            "UPDATE catalogue_stock_reservations SET expires_at=GREATEST(expires_at,now()+interval '60 minutes'),updated_at=now() WHERE id=$1::uuid AND status='reserved' RETURNING expires_at",
            [row.id]);
          const expiry=extended.rows[0]?.expires_at;
          if(!expiry)throw new Error("stock_reservation_extend_failed");
          return {reservationReference:row.id,status:"reserved",expiresAt:new Date(expiry).toISOString()};
        }
        if(parsed.data.action==="release"){
          if(row.status!=="reserved")throw new Error("stock_reservation_not_active");
          await tx.query("UPDATE catalogue_stock_reservations SET status='released',released_at=now(),updated_at=now() WHERE id=$1::uuid",[row.id]);
          return {reservationReference:row.id,status:"released"};
        }
        if(!["reserved","expired"].includes(row.status))throw new Error("stock_reservation_not_active");
        if(row.status==="reserved" && new Date(row.expires_at).getTime()<=Date.now()){
          await tx.query("UPDATE catalogue_stock_reservations SET status='expired',updated_at=now() WHERE id=$1::uuid",[row.id]);
        }
        if(row.status==="expired" || new Date(row.expires_at).getTime()<=Date.now()){
          const availability=await tx.query<{stock_quantity:number;reserved:string}>(
            `SELECT p.stock_quantity,COALESCE((SELECT SUM(r.quantity) FROM catalogue_stock_reservations r
              WHERE r.product_id=p.id AND r.organisation_id=p.organisation_id
                AND r.status='reserved' AND r.expires_at>now()),0)::text AS reserved
             FROM catalogue_products p WHERE p.id=$1::uuid AND p.organisation_id=$2::uuid`,
            [row.product_id,row.organisation_id]);
          if(!availability.rows[0] || Number(availability.rows[0].stock_quantity)-Number(availability.rows[0].reserved)<row.quantity){
            return {reservationReference:row.id,status:"expired"};
          }
        }
        if(parsed.data.action==="commit"){
          const changed=await tx.query<{id:string}>(`UPDATE catalogue_products SET stock_quantity=stock_quantity-$3::integer,
            availability=CASE WHEN stock_quantity-$3::integer>0 THEN 'in_stock' ELSE 'out_of_stock' END,updated_at=now()
            WHERE id=$1::uuid AND organisation_id=$2::uuid AND stock_quantity >= $3::integer RETURNING id`,
            [row.product_id,row.organisation_id,row.quantity]);
          if(!changed.rows[0])throw new Error("stock_commit_conflict");
          await tx.query("UPDATE catalogue_stock_reservations SET status='committed',committed_at=now(),updated_at=now() WHERE id=$1::uuid",[row.id]);
          return {reservationReference:row.id,status:"committed"};
        }
        await tx.query("UPDATE catalogue_stock_reservations SET status='released',released_at=now(),updated_at=now() WHERE id=$1::uuid",[row.id]);
        return {reservationReference:row.id,status:"released"};
      });
      if(result.status==="expired" && parsed.data.action==="commit"){res.status(409).json({error:"stock_reservation_expired"});return;}
      res.status(200).json(result);
    }catch(error){
      const code=error instanceof Error?error.message:"";
      const map:Record<string,number>={stock_reservation_not_found:404,stock_reservation_not_active:409,stock_commit_conflict:409};
      res.status(map[code]??503).json({error:map[code]?code:"stock_reservation_transition_failed"});
    }
  });
  return router;
}

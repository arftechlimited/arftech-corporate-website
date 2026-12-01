import test from "node:test";
import assert from "node:assert/strict";
import { CreateEnquirySchema, UpdateEnquirySchema, EnquiryListSchema, CreateSupportTicketSchema, UpdateSupportTicketSchema, CreateSupportCommunicationSchema, CreateSupportFeedbackSchema, SupportPerformanceSchema } from "./contracts.js";

test("CRM enquiry validates references and contact details", () => {
  assert.equal(CreateEnquirySchema.safeParse({
    referenceCode: "CRM-2026-001",
    contactName: "Example Client",
    contactEmail: "client@example.com",
    subject: "Enterprise platform enquiry",
  }).success, true);
  assert.equal(CreateEnquirySchema.safeParse({
    referenceCode: "bad ref",
    contactName: "A",
    contactEmail: "not-an-email",
    subject: "x",
  }).success, false);
});

test("CRM update requires a meaningful supported change", () => {
  assert.equal(UpdateEnquirySchema.safeParse({}).success, false);
  assert.equal(UpdateEnquirySchema.safeParse({ status: "proposal" }).success, true);
  assert.equal(UpdateEnquirySchema.safeParse({ status: "in_progress" }).success, false);
});

test("CRM list validates provider data", () => {
  assert.equal(EnquiryListSchema.safeParse([]).success, true);
  assert.equal(EnquiryListSchema.safeParse([{ id: "invalid" }]).success, false);
});


test("support tickets require a customer, category and meaningful issue description", () => {
  const valid = {
    category: "technical", subject: "Cannot access customer portal",
    description: "Customer receives an error after signing in.",
    customerName: "Example Customer", customerEmail: "customer@example.com",
    priority: "high",
  };
  assert.equal(CreateSupportTicketSchema.safeParse(valid).success, true);
  assert.equal(CreateSupportTicketSchema.safeParse({ ...valid, customerEmail: "invalid" }).success, false);
  assert.equal(CreateSupportTicketSchema.safeParse({ ...valid, category: "unknown" }).success, false);
  assert.equal(CreateSupportTicketSchema.safeParse({ ...valid, description: "no" }).success, false);
  assert.equal(CreateSupportTicketSchema.safeParse({ ...valid, customerEmail: undefined, customerPhone: "07000000000" }).success, true);
  assert.equal(CreateSupportTicketSchema.safeParse({ ...valid, customerEmail: undefined, customerPhone: undefined }).success, false);
});

test("support ticket updates accept only supported status and priority changes", () => {
  assert.equal(UpdateSupportTicketSchema.safeParse({ status: "pending_customer" }).success, true);
  assert.equal(UpdateSupportTicketSchema.safeParse({ priority: "urgent" }).success, true);
  assert.equal(UpdateSupportTicketSchema.safeParse({ status: "in_progress" }).success, false);
  assert.equal(UpdateSupportTicketSchema.safeParse({}).success, false);
});


test("support communication entries validate channel and direction", () => {
  const base = { channel: "email", direction: "outbound", message: "Sent the customer an update." };
  assert.equal(CreateSupportCommunicationSchema.safeParse(base).success, true);
  assert.equal(CreateSupportCommunicationSchema.safeParse({ ...base, direction: "internal" }).success, false);
  assert.equal(CreateSupportCommunicationSchema.safeParse({ ...base, channel: "internal_note", direction: "internal" }).success, true);
  assert.equal(CreateSupportCommunicationSchema.safeParse({ ...base, channel: "whatsapp", direction: "inbound", message: "" }).success, false);
});

test("customer feedback requires a 1–5 rating and customer name", () => {
 const valid={rating:5,category:"overall",customerName:"Example Customer",comment:"Excellent service."};
 assert.equal(CreateSupportFeedbackSchema.safeParse(valid).success,true);
 assert.equal(CreateSupportFeedbackSchema.safeParse({...valid,rating:6}).success,false);
 assert.equal(CreateSupportFeedbackSchema.safeParse({...valid,rating:0}).success,false);
 assert.equal(CreateSupportFeedbackSchema.safeParse({...valid,customerName:" "}).success,false);
 assert.equal(CreateSupportFeedbackSchema.safeParse({...valid,category:"invalid"}).success,false);
});

test("support performance summary validates workload and satisfaction metrics", () => {
 const valid={tickets:{total:10,open:4,completed:6,urgent:1,averageAgeDays:2.5},
  satisfaction:{responses:3,averageRating:4.33,fiveStar:2,lowRatings:0},
  categories:[{category:"technical",tickets:4,averageRating:4.5}],
  monthly:[{month:"2026-12",tickets:5,completed:3}]};
 assert.equal(SupportPerformanceSchema.safeParse(valid).success,true);
 assert.equal(SupportPerformanceSchema.safeParse({...valid,tickets:{...valid.tickets,open:-1}}).success,false);
 assert.equal(SupportPerformanceSchema.safeParse({...valid,satisfaction:{...valid.satisfaction,averageRating:6}}).success,false);
});

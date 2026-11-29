import test from "node:test";
import assert from "node:assert/strict";
import {
  CreateAnnouncementSchema,
  AttendanceRecordSchema,
} from "./contracts.js";

test("attendance records require valid timestamps and never require location data", () => {
  const record = {
    id: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c1",
    staffProfileId: "9c00b741-4a8a-4c35-a8f9-1c98e13d10c2",
    workDate: "2026-11-29",
    clockInAt: "2026-11-29T08:00:00.000Z",
    clockOutAt: null,
    status: "present",
  };
  assert.equal(AttendanceRecordSchema.safeParse(record).success, true);
  assert.equal(AttendanceRecordSchema.safeParse({ ...record, clockInAt: "not-a-date" }).success, false);
  assert.equal(AttendanceRecordSchema.safeParse({ ...record, gpsCoordinates: "6.5,3.3" }).success, false);
});

test("announcements validate bounded text and optional expiry", () => {
  assert.equal(CreateAnnouncementSchema.safeParse({
    title: "Office maintenance notice",
    body: "The main office will undergo scheduled maintenance this weekend.",
    divisionId: "artificial-intelligence-automation",
  }).success, true);
  assert.equal(CreateAnnouncementSchema.safeParse({
    title: "Hi", body: "",
  }).success, false);
  assert.equal(CreateAnnouncementSchema.safeParse({
    title: "Office maintenance notice",
    body: "The main office will undergo scheduled maintenance this weekend.",
    expiresAt: "2020-01-01T00:00:00.000Z",
  }).success, false);
});

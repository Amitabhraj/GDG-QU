import test from "node:test";
import assert from "node:assert/strict";
import { communityAdmin } from "../api/_lib/community.js";

const request = (method, body, url = "/api/certificates/community/events") => ({
  method, body, url, headers: { host: "localhost", "content-type": "application/json" }
});
const context = db => ({ supabaseAdmin: db, userClaims: { sub: "test-admin" } });
const noDatabase = { from() { throw Error("Unexpected database access"); } };

test("viewers cannot change community records", async () => {
  await assert.rejects(communityAdmin(request("POST", {}), context(noDatabase), { role:"viewer" }, "viewer@example.com", ["events"]), e => e.status === 403);
});
test("event managers cannot edit projects", async () => {
  await assert.rejects(communityAdmin(request("POST", {}), context(noDatabase), { role:"event_manager" }, "admin@example.com", ["projects"]), e => e.status === 403);
});
test("event records require an official GDG URL", async () => {
  await assert.rejects(communityAdmin(request("POST", { title:"Workshop", gdg_url:"https://example.com/event" }), context(noDatabase), { role:"super_admin" }, "admin@example.com", ["events"]), /official GDG/);
});
test("invalid badge counts are rejected", async () => {
  await assert.rejects(communityAdmin(request("POST", { title:"Badge", min_count:0 }), context(noDatabase), { role:"super_admin" }, "admin@example.com", ["badges"]), /Minimum count/);
});
test("summary counts verified participation separately", async () => {
  const db = { from(table) { return { select() { return {
    eq(column, value) { assert.equal(column,"status"); assert.equal(value,"verified"); return Promise.resolve({count:2}); },
    then(resolve) { resolve({count: table === "community_members" ? 3 : 1}); }
  }; } }; } };
  const response = await communityAdmin(request("GET", undefined), context(db), {role:"viewer"}, "viewer@example.com", ["summary"]);
  const data = await response.json();
  assert.equal(data.counts.members,3);
  assert.equal(data.counts.verified,2);
});

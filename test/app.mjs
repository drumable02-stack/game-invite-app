import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { valid } from "../src/validation.ts";
test("formats", () => {
  for (const code of ["#2PP", "7758-9436-2835-8981", "https://hoyo.link/x"])
    assert.ok(valid("both", code));
  for (const code of [
    "abc",
    "a bcd",
    "http://x.com",
    "1234-",
    "https://",
    "AAAA\n",
  ])
    assert.ok(!valid("both", code));
  assert.ok(!valid("code", "https://example.org") && !valid("link", "1234"));
});
test("RLS, queue, ownership, quotas, reports, requests and clock", async () => {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
create publication supabase_realtime;`);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  const run = async (sql) => (await db.query(sql)).rows;
  const user = (n) =>
    run("set app.uid='00000000-0000-0000-0000-00000000000" + n + "'");
  const state = async () => (await run("select inventory() s"))[0].s;
  await run("set role anon");
  await assert.rejects(run("select inventory()"));
  await run("set role authenticated");
  await user(1);
  await run("select request_service('test','memo')");
  await assert.rejects(run("select create_invite('pubgm','abcd',51)"));
  await run("select create_invite('pubgm','abcd',4)");
  const id = "'" + (await state()).mine[0].id + "'";
  await run("select toggle_pause(" + id + ")");
  assert.ok((await state()).mine[0].paused);
  await run("select toggle_pause(" + id + ")");
  await assert.rejects(run("select claim_invite('pubgm')"));
  await user(2);
  await run("select delete_invite(" + id + ")");
  await assert.rejects(run("select * from invites"));
  for (let n = 2; n <= 4; n++) {
    await user(n);
    assert.equal((await state()).counts.pubgm, 6 - n);
    await run("select claim_invite('pubgm')");
    assert.equal((await state()).received[0].code, "abcd");
    await assert.rejects(run("select claim_invite('pubgm')"));
    for (let k = 0; k < 2; k++) await run("select report_invite(" + id + ")");
  }
  await user(1);
  await run("select toggle_pause(" + id + ")");
  assert.ok((await state()).mine[0].paused);
  assert.equal((await state()).mine[0].reports, 3);
  await assert.rejects(run("select set_count(" + id + ",2)"));
  await run("select set_count(" + id + ",3)");
  await run("select delete_invite(" + id + ")");
  assert.equal((await state()).mine.length, 0);
  assert.ok((await run("select tick from inventory_clock"))[0].tick > 0);
  await run("select create_invite('pubgm','first',2)");
  await run("select create_invite('pubgm','second',1)");
  for (const [index, expected] of ["first", "second", "first"].entries()) {
    await user(5 + index);
    await run("select claim_invite('pubgm')");
    assert.equal((await state()).received[0].code, expected);
  }
  await user(8);
  await assert.rejects(run("select claim_invite('pubgm')"));
  await run("reset role");
  assert.equal((await run("select * from service_requests")).length, 1);
  await db.close();
});

import { test } from "node:test";
import assert from "node:assert/strict";

test("absichtlich rot (Probelauf ci-ok, wird nie gemergt)", () => {
  assert.equal(1, 2);
});

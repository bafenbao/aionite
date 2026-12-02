import assert from "node:assert/strict";
import test from "node:test";
import { getTopNavDensity } from "../src/utils/topNavLayout.ts";

test("keeps the full top navigation at 1600px and above", () => {
  assert.equal(getTopNavDensity(1600), "full");
  assert.equal(getTopNavDensity(1760), "full");
});

test("uses the compact top navigation below 1600px", () => {
  assert.equal(getTopNavDensity(1599), "compact");
  assert.equal(getTopNavDensity(1440), "compact");
  assert.equal(getTopNavDensity(1280), "compact");
  assert.equal(getTopNavDensity(1200), "compact");
  assert.equal(getTopNavDensity(960), "compact");
});

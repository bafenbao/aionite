import assert from "node:assert/strict";
import test from "node:test";
import { getDetailsLayoutMode } from "../src/utils/detailsLayout.ts";

test("keeps the immersive layout when the details pane is at least 1280px wide", () => {
  assert.equal(getDetailsLayoutMode(1280), "wide");
  assert.equal(getDetailsLayoutMode(1460), "wide");
});

test("uses the compact two-column layout between 840px and 1279px", () => {
  assert.equal(getDetailsLayoutMode(840), "compact");
  assert.equal(getDetailsLayoutMode(1052), "compact");
  assert.equal(getDetailsLayoutMode(1279), "compact");
});

test("stacks the details content when the pane is between 640px and 839px", () => {
  assert.equal(getDetailsLayoutMode(839), "stacked");
  assert.equal(getDetailsLayoutMode(700), "stacked");
  assert.equal(getDetailsLayoutMode(640), "stacked");
});

test("uses the micro layout when the pane is narrower than 640px", () => {
  assert.equal(getDetailsLayoutMode(639), "micro");
  assert.equal(getDetailsLayoutMode(480), "micro");
  assert.equal(getDetailsLayoutMode(240), "micro");
});

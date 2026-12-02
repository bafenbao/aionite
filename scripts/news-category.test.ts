import assert from "node:assert/strict";
import test from "node:test";
import { getNewsCategoryLabel } from "../src/utils/news.ts";

const translate = ((key: string) => key) as any;

test("maps Steam news categories to translation keys", () => {
  assert.equal(getNewsCategoryLabel("MAJOR UPDATE", translate), "gameDetails.majorUpdate");
  assert.equal(getNewsCategoryLabel("PATCH NOTES", translate), "newsArticle.categories.patchNotes");
  assert.equal(getNewsCategoryLabel("COMMUNITY", translate), "newsArticle.categories.community");
  assert.equal(getNewsCategoryLabel("NEWS", translate), "newsArticle.categories.news");
});

test("preserves unknown labels and falls back for missing categories", () => {
  assert.equal(getNewsCategoryLabel("Custom", translate), "Custom");
  assert.equal(getNewsCategoryLabel(undefined, translate), "gameDetails.updateCategory");
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

function flattenValues(value, prefix = "", entries = new Map()) {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flattenValues(child, prefix ? `${prefix}.${key}` : key, entries);
    }
  } else {
    entries.set(prefix, value);
  }

  return entries;
}

function getPlaceholders(value) {
  if (typeof value !== "string") return [];

  return [
    ...new Set(Array.from(value.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g), (match) => match[1].trim()))
  ].sort();
}

function categorySlug(category) {
  return category
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function validateBuiltinTheme(manifest, enTranslation, zhCNTranslation, errors) {
  const prefix = `themes.builtIn.${manifest.id}`;
  const en = flattenValues(enTranslation, "themes");
  const zhCN = flattenValues(zhCNTranslation, "themes");

  function requireNonEmpty(value, path) {
    if (typeof value !== "string" || !value.trim()) {
      errors.push(`${path} must be a non-empty string`);
    }
  }

  for (const [key, original] of [
    ["name", manifest.name],
    ["description", manifest.description]
  ]) {
    requireNonEmpty(en.get(`${prefix}.${key}`), `en:${prefix}.${key}`);
    requireNonEmpty(zhCN.get(`${prefix}.${key}`), `zh-CN:${prefix}.${key}`);
    if (en.get(`${prefix}.${key}`) !== original) {
      errors.push(`en:${prefix}.${key} must match the manifest value "${original}"`);
    }
  }

  const categories = new Set(
    (manifest.settings || []).map((setting) => setting.category?.trim()).filter(Boolean)
  );
  for (const category of categories) {
    const slug = categorySlug(category);
    requireNonEmpty(en.get(`${prefix}.categories.${slug}`), `en:${prefix}.categories.${slug}`);
    requireNonEmpty(zhCN.get(`${prefix}.categories.${slug}`), `zh-CN:${prefix}.categories.${slug}`);
    if (en.get(`${prefix}.categories.${slug}`) !== category) {
      errors.push(`en:${prefix}.categories.${slug} must match the manifest category "${category}"`);
    }
  }

  for (const setting of manifest.settings || []) {
    const settingPrefix = `${prefix}.settings.${setting.id}`;
    for (const key of ["label", "description"]) {
      requireNonEmpty(en.get(`${settingPrefix}.${key}`), `en:${settingPrefix}.${key}`);
      requireNonEmpty(zhCN.get(`${settingPrefix}.${key}`), `zh-CN:${settingPrefix}.${key}`);
      if (en.get(`${settingPrefix}.${key}`) !== setting[key]) {
        errors.push(`en:${settingPrefix}.${key} must match the manifest value "${setting[key]}"`);
      }
    }

    if (setting.options !== undefined) {
      const enOptions = en.get(`${settingPrefix}.options`);
      const zhCNOptions = zhCN.get(`${settingPrefix}.options`);
      if (!Array.isArray(enOptions) || enOptions.length !== setting.options.length) {
        errors.push(`en:${settingPrefix}.options must be an array matching the manifest length`);
      } else {
        setting.options.forEach((option, index) => {
          requireNonEmpty(enOptions[index], `en:${settingPrefix}.options.${index}`);
          if (enOptions[index] !== option) {
            errors.push(
              `en:${settingPrefix}.options.${index} must match the manifest option "${option}"`
            );
          }
        });
      }
      if (!Array.isArray(zhCNOptions) || zhCNOptions.length !== setting.options.length) {
        errors.push(`zh-CN:${settingPrefix}.options must be an array matching the manifest length`);
      } else {
        zhCNOptions.forEach((option, index) => {
          requireNonEmpty(option, `zh-CN:${settingPrefix}.options.${index}`);
        });
      }
    }
  }
}

try {
  const [zhCN, en, html, ...manifests] = await Promise.all([
    readFile(new URL("src/i18n/locales/zh-CN.json", root), "utf8"),
    readFile(new URL("src/i18n/locales/en.json", root), "utf8"),
    readFile(new URL("index.html", root), "utf8"),
    ...["default", "console-default"].map((id) =>
      readFile(new URL(`resources/themes/${id}/theme.json`, root), "utf8")
    )
  ]);

  const zhCNLocale = JSON.parse(zhCN);
  const enLocale = JSON.parse(en);
  const zhCNEntries = flattenValues(zhCNLocale);
  const enEntries = flattenValues(enLocale);
  const zhCNKeys = [...zhCNEntries.keys()].sort();
  const enKeys = [...enEntries.keys()].sort();

  assert.deepEqual(
    zhCNKeys,
    enKeys,
    "zh-CN.json and en.json must contain exactly the same flattened keys"
  );
  assert.ok(zhCNKeys.includes("app.title"), "app.title translation is required");
  assert.ok(zhCNKeys.includes("language.name"), "language.name translation is required");

  const errors = [];
  for (const key of zhCNKeys) {
    const zhCNPlaceholders = getPlaceholders(zhCNEntries.get(key));
    const enPlaceholders = getPlaceholders(enEntries.get(key));
    if (JSON.stringify(zhCNPlaceholders) !== JSON.stringify(enPlaceholders)) {
      errors.push(
        `Placeholder mismatch for "${key}": zh-CN [${zhCNPlaceholders.join(", ")}], en [${enPlaceholders.join(", ")}]`
      );
    }
  }

  for (const key of zhCNKeys) {
    const pluralSuffix = key.match(/_(one|other)$/)?.[1];
    if (!pluralSuffix) continue;

    const pairedKey = key.replace(/_(one|other)$/, pluralSuffix === "one" ? "_other" : "_one");
    if (!zhCNKeys.includes(pairedKey)) {
      errors.push(`Plural key "${key}" is missing paired key "${pairedKey}"`);
    }
  }

  for (const [locale, entries] of [
    ["zh-CN", zhCNEntries],
    ["en", enEntries]
  ]) {
    for (const [key, value] of entries) {
      // Backup file extensions, current and legacy, are compatibility filenames and not brand labels.
      const brandText =
        typeof value === "string" ? value.replace(/\.(?:openplay|aionite)backup\b/gi, "") : value;
      if (typeof brandText === "string" && /OpenPlay/i.test(brandText)) {
        errors.push(`${locale}: "${key}" contains the legacy brand name`);
      }
    }
  }

  for (const manifest of manifests) {
    validateBuiltinTheme(JSON.parse(manifest), enLocale.themes, zhCNLocale.themes, errors);
  }

  assert.equal(errors.length, 0, errors.join("\n"));

  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
  assert.match(
    htmlTag,
    /(?:\s)lang\s*=\s*(["'])zh-CN\1(?=\s|\/?>)/,
    'index.html must declare <html lang="zh-CN">'
  );
  assert.match(html, /<title>\s*aioNite\s*<\/title>/, "index.html title must be aioNite");

  console.log(`i18n check passed: ${zhCNKeys.length} matching keys in both locales.`);
} catch (error) {
  console.error(`i18n check failed: ${error.message}`);
  process.exitCode = 1;
}

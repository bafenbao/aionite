import type { TFunction } from "i18next";
import type { ThemeInfo } from "../types/themes";

type BuiltinThemeId = "default" | "console-default";

function isSupportedBuiltinTheme(
  theme: ThemeInfo
): theme is ThemeInfo & { manifest: ThemeInfo["manifest"] & { id: BuiltinThemeId } } {
  return (
    theme.is_builtin && (theme.manifest.id === "default" || theme.manifest.id === "console-default")
  );
}

function categorySlug(category: string): string {
  return category
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function translatedValue(
  t: TFunction,
  key: string,
  fallback: string | undefined,
  override?: string
): string {
  const translated = t(key, { defaultValue: override ?? fallback ?? "", returnObjects: false });
  return typeof translated === "string" && translated.trim() ? translated : (fallback ?? key);
}

export function localizeBuiltinThemeCategory(
  theme: ThemeInfo,
  category: string,
  t: TFunction
): string {
  if (!isSupportedBuiltinTheme(theme)) return category;
  return translatedValue(
    t,
    `themes.builtIn.${theme.manifest.id}.categories.${categorySlug(category)}`,
    category
  );
}

export function localizeBuiltinTheme(theme: ThemeInfo, t: TFunction): ThemeInfo {
  if (!isSupportedBuiltinTheme(theme)) return theme;

  const prefix = `themes.builtIn.${theme.manifest.id}`;
  const settings = theme.manifest.settings?.map((setting) => {
    const settingPrefix = `${prefix}.settings.${setting.id}`;
    const localizedOptions = setting.options?.map((option, index) =>
      translatedValue(t, `${settingPrefix}.options.${index}`, option)
    );

    return {
      ...setting,
      label: translatedValue(t, `${settingPrefix}.label`, setting.label),
      description: translatedValue(t, `${settingPrefix}.description`, setting.description),
      options: localizedOptions
    };
  });

  return {
    ...theme,
    manifest: {
      ...theme.manifest,
      name: translatedValue(t, `${prefix}.name`, theme.manifest.name),
      description: translatedValue(t, `${prefix}.description`, theme.manifest.description),
      settings
    }
  };
}

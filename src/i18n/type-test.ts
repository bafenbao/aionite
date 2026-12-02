import { t } from "i18next";
void t("app.title");
// @ts-expect-error unknown translation key
void t("__missing_translation_key__");

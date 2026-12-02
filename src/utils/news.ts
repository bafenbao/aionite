import type { TFunction } from "i18next";

export function getNewsCategoryLabel(category: string | undefined, t: TFunction): string {
  switch (category) {
    case "MAJOR UPDATE":
      return t("gameDetails.majorUpdate");
    case "PATCH NOTES":
      return t("newsArticle.categories.patchNotes");
    case "COMMUNITY":
      return t("newsArticle.categories.community");
    case "NEWS":
      return t("newsArticle.categories.news");
    default:
      return category || t("gameDetails.updateCategory");
  }
}

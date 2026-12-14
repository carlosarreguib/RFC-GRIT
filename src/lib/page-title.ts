import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

/**
 * Browser-tab title of a screen ("Productos · Refrigerants RFC"); the suffix comes from the title
 * template of the root layout. `key` is a full message key, e.g. "nav.products".
 */
export async function pageTitle(key: string): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t(key as never) };
}

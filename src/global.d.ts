import type es from "./i18n/messages/es.json";
import type { formats } from "./i18n/formats";

declare module "next-intl" {
  interface AppConfig {
    Locale: "es" | "en";
    Messages: typeof es;
    Formats: typeof formats;
  }
}

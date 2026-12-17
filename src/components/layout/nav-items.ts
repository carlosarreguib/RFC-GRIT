import {
  Building2,
  CalendarRange,
  CalendarCheck,
  CalendarClock,
  Calculator,
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Table2,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavSection = "operations" | "masters" | "admin";

export type NavItem = {
  href: string;
  /** key under `nav.*` in the message files */
  labelKey:
    | "dashboard"
    | "rfc"
    | "purchases"
    | "sales"
    | "purchaseForecast"
    | "salesForecast"
    | "products"
    | "companies"
    | "settings"
    | "users"
    | "yearClose"
    | "quotes";
  icon: LucideIcon;
  /** group heading in the sidebar (`nav.sections.*`) */
  section: NavSection;
  /** plan phase that implements the screen (shown in the placeholder) */
  phase: number;
};

export const NAV_SECTIONS: NavSection[] = ["operations", "masters", "admin"];

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    labelKey: "dashboard",
    icon: LayoutDashboard,
    section: "operations",
    phase: 7,
  },
  { href: "/rfc", labelKey: "rfc", icon: Table2, section: "operations", phase: 7 },
  { href: "/purchases", labelKey: "purchases", icon: Truck, section: "operations", phase: 6 },
  { href: "/sales", labelKey: "sales", icon: ShoppingCart, section: "operations", phase: 6 },
  {
    href: "/purchase-forecast",
    labelKey: "purchaseForecast",
    icon: CalendarRange,
    section: "operations",
    phase: 7,
  },
  {
    href: "/sales-forecast",
    labelKey: "salesForecast",
    icon: CalendarClock,
    section: "operations",
    phase: 7,
  },
  { href: "/quotes", labelKey: "quotes", icon: Calculator, section: "operations", phase: 12 },
  { href: "/products", labelKey: "products", icon: Package, section: "masters", phase: 6 },
  { href: "/companies", labelKey: "companies", icon: Building2, section: "masters", phase: 6 },
  { href: "/settings", labelKey: "settings", icon: Settings, section: "admin", phase: 6 },
  { href: "/users", labelKey: "users", icon: Users, section: "admin", phase: 4 },
  { href: "/year-close", labelKey: "yearClose", icon: CalendarCheck, section: "admin", phase: 10 },
];

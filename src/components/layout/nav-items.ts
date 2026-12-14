import {
  BarChart3,
  Building2,
  CalendarRange,
  CalendarCheck,
  CalendarClock,
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Table2,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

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
    | "yearClose";
  icon: LucideIcon;
  /** plan phase that implements the screen (shown in the placeholder) */
  phase: number;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", labelKey: "dashboard", icon: LayoutDashboard, phase: 7 },
  { href: "/rfc", labelKey: "rfc", icon: Table2, phase: 7 },
  { href: "/purchases", labelKey: "purchases", icon: Truck, phase: 6 },
  { href: "/sales", labelKey: "sales", icon: ShoppingCart, phase: 6 },
  { href: "/purchase-forecast", labelKey: "purchaseForecast", icon: CalendarRange, phase: 7 },
  { href: "/sales-forecast", labelKey: "salesForecast", icon: CalendarClock, phase: 7 },
  { href: "/products", labelKey: "products", icon: Package, phase: 6 },
  { href: "/companies", labelKey: "companies", icon: Building2, phase: 6 },
  { href: "/settings", labelKey: "settings", icon: Settings, phase: 6 },
  { href: "/users", labelKey: "users", icon: Users, phase: 4 },
  { href: "/year-close", labelKey: "yearClose", icon: CalendarCheck, phase: 10 },
];

export const BRAND_ICON = BarChart3;

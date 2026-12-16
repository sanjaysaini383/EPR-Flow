/** Sidebar navigation; the breadcrumb takes its labels from here too. */
export type NavItem = { label: string; path: string; icon: NavIcon };
export type NavGroup = { label: string; items: NavItem[] };

export type NavIcon =
  | "dashboard"
  | "impact"
  | "alerts"
  | "materials"
  | "brands"
  | "plants"
  | "gst"
  | "targets"
  | "certificates"
  | "recyclers"
  | "extraction"
  | "reports"
  | "calendar"
  | "audit"
  | "settings"
  | "members"
  | "budgets"
  | "plan";

export const NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", path: "dashboard", icon: "dashboard" },
      { label: "Waste impact", path: "impact", icon: "impact" },
      { label: "Alerts", path: "alerts", icon: "alerts" },
    ],
  },
  {
    label: "Data",
    items: [
      { label: "Materials", path: "materials", icon: "materials" },
      { label: "Brands", path: "brands", icon: "brands" },
      { label: "Plants", path: "plants", icon: "plants" },
      { label: "GST registrations", path: "gst", icon: "gst" },
    ],
  },
  {
    label: "Compliance",
    items: [
      { label: "Targets", path: "targets", icon: "targets" },
      { label: "Certificates", path: "certificates", icon: "certificates" },
      { label: "Recyclers", path: "recyclers", icon: "recyclers" },
      { label: "AI extraction", path: "extractions", icon: "extraction" },
    ],
  },
  {
    label: "Reporting",
    items: [
      { label: "Reports", path: "reports", icon: "reports" },
      { label: "Calendar", path: "calendar", icon: "calendar" },
      { label: "Audit log", path: "audit-log", icon: "audit" },
    ],
  },
  {
    label: "Settings",
    items: [
      { label: "Organization", path: "settings", icon: "settings" },
      { label: "Members", path: "settings/members", icon: "members" },
      { label: "Budgets", path: "settings/budgets", icon: "budgets" },
      { label: "Plan & usage", path: "settings/plan", icon: "plan" },
    ],
  },
];

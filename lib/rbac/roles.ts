export const ROLES = {
  SUPER_ADMIN: "super_admin",
  ADMIN: "admin",
  EMPLOYEE: "employee",
  STAFF: "staff",
  CUSTOMER: "customer",
  VENDOR: "vendor",
  DESIGNER: "designer",
  REFERRAL: "referral",
  RESELLER: "reseller",
  PRODUCTION_MANAGER: "production_manager",
  INSTALLER: "installer",
  CUSTOMER_SUPPORT: "customer_support",
} as const;

export type AppRole = (typeof ROLES)[keyof typeof ROLES];

export const CANONICAL_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.CUSTOMER,
  ROLES.VENDOR,
  ROLES.DESIGNER,
  ROLES.REFERRAL,
  ROLES.RESELLER,
  ROLES.EMPLOYEE,
] as const;

export const LEGACY_INTERNAL_ROLES = [
  ROLES.ADMIN,
  ROLES.STAFF,
  ROLES.PRODUCTION_MANAGER,
  ROLES.INSTALLER,
  ROLES.CUSTOMER_SUPPORT,
] as const;

export const ADMIN_CONSOLE_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.ADMIN,
  ROLES.EMPLOYEE,
  ROLES.STAFF,
  ROLES.PRODUCTION_MANAGER,
  ROLES.INSTALLER,
  ROLES.CUSTOMER_SUPPORT,
] as const satisfies readonly AppRole[];

export const INTERNAL_ROLES = [
  ...ADMIN_CONSOLE_ROLES,
  ROLES.DESIGNER,
] as const satisfies readonly AppRole[];

// Role tiers. ADMIN_CONSOLE_ROLES only says who may open /admin; what each
// person may then read or change is one of these. API routes pass a tier to
// verifyAdminRequest, and the database mirrors them (supabase/migrations/
// 20261231000007_role_scopes.sql): is_staff_or_admin() = OFFICE_STAFF_ROLES,
// is_production_staff() = PRODUCTION_ROLES.

/** Money: refunds, card charges, payment links, invoices, coupons, prices and markup, payouts, financial reports. */
export const FINANCE_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN] as const satisfies readonly AppRole[];

/** Accounts: users and roles, store settings, integrations, broadcasts. */
export const ACCOUNT_ADMIN_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN] as const satisfies readonly AppRole[];

/** Front office: customers, orders, messages, pipeline, documents. Never installers or production managers. */
export const OFFICE_STAFF_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.ADMIN,
  ROLES.EMPLOYEE,
  ROLES.STAFF,
  ROLES.CUSTOMER_SUPPORT,
] as const satisfies readonly AppRole[];

/** Shop floor: production jobs, the production schedule, shipments, artwork and proofs for jobs. */
export const PRODUCTION_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.ADMIN,
  ROLES.EMPLOYEE,
  ROLES.STAFF,
  ROLES.PRODUCTION_MANAGER,
  ROLES.INSTALLER,
] as const satisfies readonly AppRole[];

/** Product catalog content (not prices or markup, which are FINANCE_ROLES). */
export const CATALOG_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.ADMIN,
  ROLES.EMPLOYEE,
  ROLES.STAFF,
  ROLES.PRODUCTION_MANAGER,
] as const satisfies readonly AppRole[];

/** True when `role` is one of `roles` (any string in, so it works on raw profile rows). */
export function roleIn(role: string | null | undefined, roles: readonly string[]) {
  return typeof role === "string" && roles.includes(role);
}

export function isAppRole(role: string | null | undefined): role is AppRole {
  return Object.values(ROLES).includes(role as AppRole);
}

export function isAdminConsoleRole(role: string | null | undefined) {
  return isAppRole(role) && (ADMIN_CONSOLE_ROLES as readonly AppRole[]).includes(role);
}

export function isInternalRole(role: string | null | undefined) {
  return isAppRole(role) && (INTERNAL_ROLES as readonly AppRole[]).includes(role);
}

export function defaultDashboardPathForRole(role: string | null | undefined) {
  switch (role) {
    case ROLES.SUPER_ADMIN:
    case ROLES.ADMIN:
      return "/admin";
    case ROLES.EMPLOYEE:
    case ROLES.STAFF:
    case ROLES.PRODUCTION_MANAGER:
    case ROLES.INSTALLER:
    case ROLES.CUSTOMER_SUPPORT:
      return "/admin";
    case ROLES.VENDOR:
      return "/dashboard/vendor";
    case ROLES.DESIGNER:
      return "/dashboard/designer";
    case ROLES.REFERRAL:
      return "/dashboard/referral";
    case ROLES.RESELLER:
      return "/dashboard/reseller";
    case ROLES.CUSTOMER:
    default:
      return "/dashboard/customer";
  }
}

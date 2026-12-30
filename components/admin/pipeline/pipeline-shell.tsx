"use client";

/**
 * Backward-compatible entry point for the shared admin console frame.
 * The implementation lives in components/admin/shell/admin-shell.tsx; every admin page renders inside it.
 */
export { AdminShell as PipelineShell, AdminShell, adminSignOut, useAdminSidebar, useAdminSidebar as usePipelineSidebar } from "@/components/admin/shell/admin-shell";
export type { AdminShellProps } from "@/components/admin/shell/admin-shell";

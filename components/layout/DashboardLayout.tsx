/**
 * Dashboard Layout Component
 *
 * Main layout for full-width dashboard with navigation
 */

import { ReactNode } from "react";
import { getTokenFromSearchParams } from "@/lib/utils/preserve-token";
import { MainNavigation } from "../ui/MainNavigation";

interface DashboardLayoutProps {
  children: ReactNode;
  searchParams?: { [key: string]: string | string[] | undefined };
}

export function DashboardLayout({
  children,
  searchParams,
}: DashboardLayoutProps) {
  const token = searchParams ? getTokenFromSearchParams(searchParams) : null;

  // No padding and no minimum height. The back office already pads the card
  // the widget sits in — 24 px, from "Apply standard widget padding" — so
  // padding here would be added inside that. And a page held at the height of
  // the window could only ever grow, because it reports its own height.
  return (
    <div>
      <MainNavigation token={token} />
      <div className="mt-4">{children}</div>
    </div>
  );
}

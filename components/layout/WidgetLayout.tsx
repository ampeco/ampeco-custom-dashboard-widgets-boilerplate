/**
 * Widget Layout Component
 *
 * Minimal layout for single widget card (1/3 width)
 */

import { ReactNode } from "react";

interface WidgetLayoutProps {
  children: ReactNode;
  className?: string;
}

export function WidgetLayout({ children, className = "" }: WidgetLayoutProps) {
  // No padding of its own: the back office pads the card the widget sits in,
  // 24 px from "Apply standard widget padding", and padding here would be
  // added inside that.
  return <div className={className}>{children}</div>;
}

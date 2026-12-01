"use client";

import * as React from "react";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { WelcomeHeading } from "@/components/dashboard/welcome-heading";
import { AuthSessionProvider } from "@/components/providers/auth-session-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ClientAuthSession, CurrentUser } from "@/lib/user";

/** The frame of the shop admin area: sidebar, top bar and content. Separate from the Super Admin shell. */
export function AdminShell({
  children,
  session,
  defaultOpen = true,
}: {
  children: React.ReactNode;
  session: ClientAuthSession;
  defaultOpen?: boolean;
}) {
  const user: CurrentUser = {
    name: session.user.name,
    role: session.user.role,
    permissions: session.permissions,
  };

  return (
    <AuthSessionProvider session={session}>
      <TooltipProvider>
        <SidebarProvider defaultOpen={defaultOpen}>
          <AdminSidebar user={user} />
          <SidebarInset className="min-w-0">
            <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <SidebarTrigger className="-ml-1 shrink-0" />
                <WelcomeHeading name={user.name} />
              </div>
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <ThemeToggle />
              </div>
            </header>
            <main className="flex-1 p-3 sm:p-4 lg:p-4">
              {children}
            </main>
          </SidebarInset>
        </SidebarProvider>
      </TooltipProvider>
    </AuthSessionProvider>
  );
}

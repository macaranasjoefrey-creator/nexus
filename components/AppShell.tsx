"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Radio,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { PublicUser } from "@/lib/types";
import { PWAInstallButton } from "./PWAInstallButton";
import { OfflineIndicator } from "./OfflineIndicator";

export type NavTab = "devices" | "connect" | "host" | "activity";

interface AppShellProps {
  user: PublicUser;
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  onOpenRegisterModal: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function AppShell({
  user,
  activeTab,
  onTabChange,
  onOpenRegisterModal,
  onLogout,
  children,
}: AppShellProps) {
  const [dark, setDark] = useState(true);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [dark]);

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "devices", label: "Devices", icon: Monitor },
    { id: "connect", label: "Quick Connect", icon: ShieldCheck },
    { id: "host", label: "Host Agent", icon: Radio },
    { id: "activity", label: "Audit Log", icon: Activity },
  ];

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-card">
        <div className="h-16 px-5 flex items-center border-b border-border">
          <span className="font-display font-bold text-lg tracking-tight whitespace-nowrap shrink-0">
            NexusDesk
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`w-full h-10 flex items-center gap-3 px-3.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border space-y-2.5">
          <button
            type="button"
            onClick={onOpenRegisterModal}
            className="w-full h-10 px-4 rounded-xl bg-primary text-primary-foreground font-medium text-sm flex items-center justify-center gap-2 hover:opacity-95 transition whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Host Device</span>
          </button>

          <PWAInstallButton />

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">{user.display_name}</div>
              <div className="text-xs text-muted-foreground truncate">{user.email}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="Toggle color theme"
                onClick={() => setDark((d) => !d)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                aria-label="Sign out"
                onClick={onLogout}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-destructive transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 border-b border-border bg-card/95 backdrop-blur flex items-center justify-between gap-4">
        <span className="font-display font-bold text-base tracking-tight whitespace-nowrap shrink-0">
          NexusDesk
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="Add host device"
            onClick={onOpenRegisterModal}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-primary hover:bg-muted"
          >
            <Plus className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Toggle color theme"
            onClick={() => setDark((d) => !d)}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-muted-foreground hover:bg-muted"
          >
            {dark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            type="button"
            aria-label="Sign out"
            onClick={onLogout}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-muted-foreground hover:bg-muted"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10 min-w-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">{children}</div>
      </main>

      {/* Mobile Bottom Tab Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border bg-card/95 backdrop-blur safe-pb">
        <div className="grid grid-cols-4 h-14">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] whitespace-nowrap ${
                  active ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}

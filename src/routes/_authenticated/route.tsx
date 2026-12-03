import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  CalendarClock,
  CheckSquare,
  Crosshair,
  Leaf,
  LineChart,
  LogOut,
  Settings as SettingsIcon,
  ShieldAlert,
  Swords,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/guard/Logo";
import { useGuardLive } from "@/hooks/use-guard-live";
import { supabase } from "@/integrations/supabase/client";
import { pendingCountQuery } from "@/lib/guard/queries";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: data.user.id, _role: "admin" });
    return { user: { id: data.user.id, email: data.user.email ?? "" }, isAdmin: isAdmin === true };
  },
  component: ConsoleLayout,
});

type NavItem = {
  to:
    | "/dashboard"
    | "/demo"
    | "/simulator"
    | "/incidents"
    | "/approvals"
    | "/metrics"
    | "/settings"
    | "/pipeline-jobs"
    | "/carbon-forecast"
    | "/schedule"
    | "/savings";
  label: string;
  short: string;
  icon: LucideIcon;
};

const NAV_GROUPS: { name: string; items: NavItem[] }[] = [
  {
    name: "SafeGuard",
    items: [
      { to: "/dashboard", label: "Live Dashboard", short: "Live", icon: Activity },
      { to: "/demo", label: "Demo Target", short: "Demo", icon: Crosshair },
      { to: "/simulator", label: "Attack Simulator", short: "Simulate", icon: Swords },
      { to: "/incidents", label: "Incidents", short: "Incidents", icon: ShieldAlert },
      { to: "/approvals", label: "Approvals", short: "Approvals", icon: CheckSquare },
      { to: "/metrics", label: "Metrics", short: "Metrics", icon: BarChart3 },
      { to: "/settings", label: "Settings", short: "Settings", icon: SettingsIcon },
    ],
  },
  {
    name: "GreenOps",
    items: [
      { to: "/pipeline-jobs", label: "Pipeline Jobs", short: "Jobs", icon: Workflow },
      { to: "/carbon-forecast", label: "Carbon Forecast", short: "Forecast", icon: LineChart },
      { to: "/schedule", label: "Schedule", short: "Schedule", icon: CalendarClock },
      { to: "/savings", label: "Savings", short: "Savings", icon: Leaf },
    ],
  },
];

function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  };
}

function ConsoleLayout() {
  const { user, isAdmin } = Route.useRouteContext();
  const signOut = useSignOut();

  if (!isAdmin) {
    return (
      <main className="console-grid flex min-h-screen items-center justify-center px-4">
        <div className="glass max-w-md rounded-3xl p-8 text-center">
          <Logo className="justify-center" />
          <h1 className="mt-6 text-xl font-semibold">No access to this console</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            You are signed in as {user.email}, which is not the admin account. Security data is only shown to the admin.
          </p>
          <Button className="mt-6" variant="outline" onClick={signOut}>
            <LogOut /> Sign out
          </Button>
        </div>
      </main>
    );
  }
  return <AdminShell email={user.email} onSignOut={signOut} />;
}

function AdminShell({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  useGuardLive();
  const { data: pending = 0 } = useQuery(pendingCountQuery);

  return (
    <div className="console-grid min-h-screen lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-sidebar-border bg-sidebar/80 p-4 backdrop-blur-xl lg:flex">
        <Link to="/" className="px-2 py-1">
          <Logo />
        </Link>
        <nav className="mt-8 grid min-h-0 gap-5 overflow-y-auto" aria-label="Console">
          {NAV_GROUPS.map((group) => (
            <div key={group.name} role="group" aria-label={group.name} className="grid gap-1">
              <p className="px-3 pb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{group.name}</p>
              {group.items.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
                  activeProps={{ className: "bg-sidebar-accent text-foreground shadow-[inset_2px_0_0_var(--primary)]" }}
                >
                  <item.icon className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.to === "/approvals" && pending > 0 ? (
                    <span className="rounded-full bg-warning px-1.5 font-mono text-[10px] font-semibold text-primary-foreground">{pending}</span>
                  ) : null}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-auto shrink-0 rounded-xl border border-border p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Admin</p>
          <p className="mt-1 truncate text-sm" title={email}>{email}</p>
          <Button variant="ghost" size="sm" className="mt-2 w-full justify-start px-2" onClick={onSignOut}>
            <LogOut /> Sign out
          </Button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-background/80 px-4 py-3 backdrop-blur-xl lg:hidden">
          <Link to="/">
            <Logo />
          </Link>
          <Button variant="ghost" size="sm" onClick={onSignOut} aria-label="Sign out">
            <LogOut /> Sign out
          </Button>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
          <Outlet />
        </main>
      </div>

      <nav
        aria-label="Console"
        className="glass fixed inset-x-3 bottom-3 z-40 flex gap-1 overflow-x-auto rounded-full p-1.5 lg:hidden"
      >
        {NAV_GROUPS.map((group, index) => (
          <div key={group.name} role="group" aria-label={group.name} className={"flex flex-1 gap-1" + (index > 0 ? " border-l border-border pl-1" : "")}>
            {group.items.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="relative flex min-w-[4.25rem] flex-1 flex-col items-center gap-0.5 rounded-full px-2 py-1.5 text-[10px] text-muted-foreground transition-colors"
                activeProps={{ className: "bg-foreground/10 text-foreground shadow-[inset_0_1px_0_oklch(1_0_0/18%)]" }}
              >
                <item.icon className="size-4" />
                {item.short}
                {item.to === "/approvals" && pending > 0 ? (
                  <span className="absolute right-3 top-1 size-2 rounded-full bg-warning" aria-label={`${pending} waiting`} />
                ) : null}
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}

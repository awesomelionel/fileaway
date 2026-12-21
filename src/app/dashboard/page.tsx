import { isAuthenticatedNextjs } from "@convex-dev/auth/nextjs/server";
import { redirect } from "next/navigation";
import { DashboardView } from "@/components/dashboard/DashboardView";
import { Logo } from "@/components/Logo";
import { loginHref } from "@/lib/returnUrl";

export default async function DashboardPage() {
  const isAuth = await isAuthenticatedNextjs();
  if (!isAuth) redirect(loginHref("/dashboard"));

  return (
    <div className="min-h-dvh bg-fa-canvas text-fa-primary">
      <header className="sticky top-0 z-30 border-b border-fa-border bg-[var(--fa-header)]">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <Logo size="md" className="flex-shrink-0" />
          <span className="text-fa-divider text-sm">/</span>
          <span className="text-sm text-fa-muted">Stats</span>
        </div>
      </header>
      <DashboardView />
    </div>
  );
}

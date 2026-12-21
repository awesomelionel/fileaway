import { isAuthenticatedNextjs } from "@convex-dev/auth/nextjs/server";
import { redirect } from "next/navigation";
import { AddPageContent } from "@/components/AddPageContent";
import { loginHref } from "@/lib/returnUrl";

export default async function AddPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const isAuth = await isAuthenticatedNextjs();
  if (!isAuth) {
    const params = await searchParams;
    const next = params.url ? `/add?url=${encodeURIComponent(params.url)}` : "/add";
    redirect(loginHref(next));
  }

  return <AddPageContent />;
}

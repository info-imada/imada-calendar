import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { canAccessUserAdministration } from "@/lib/permissions";

export default async function TeamPage({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect("/login?callbackUrl=/team");
  if (!await canAccessUserAdministration(currentUser.id)) redirect("/");
  const params = await searchParams;
  const destination = new URLSearchParams({ tab: "users" });
  for (const key of ["q", "page", "order", "status"]) {
    const value = params?.[key];
    if (typeof value === "string") destination.set(key, value);
  }
  redirect(`/settings?${destination}`);
}

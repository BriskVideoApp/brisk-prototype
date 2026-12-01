import { briskAdminConfig } from "@/backend/brisk-admin-api";
import { AdminSession } from "@/components/brisk-admin/AdminSession";
import "@/components/brisk-admin/admin.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Brisk Admin" };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const config = briskAdminConfig();
  const auth = config ? { origin: config.origin, url: config.url, publishableKey: config.publishableKey,
    passwordSignIn: config.passwordSignIn } : null;
  return <AdminSession config={auth}>{children}</AdminSession>;
}

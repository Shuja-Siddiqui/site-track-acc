import { useAuth } from "@/contexts/auth-context";
import SiteOpsModule from "@/site-ops/SiteOpsModule";

/** Mounts the Site Tracking island inside Procure layout. */
export default function SiteOpsPage() {
  const { user } = useAuth();
  return <SiteOpsModule user={user} />;
}

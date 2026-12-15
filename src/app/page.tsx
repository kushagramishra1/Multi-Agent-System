import { providers } from "@/lib/providers.mts";
import { Dashboard } from "@/components/dashboard";

export default function Home() {
  return <Dashboard providers={providers()} />;
}

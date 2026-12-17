import { availableProviders, providers } from "@/lib/providers.mts";
import { Dashboard } from "@/components/dashboard";

export default function Home() {
  return <Dashboard providers={{...providers(),available:availableProviders(),version:process.env.QUALIFICATION_VERSION==="v1"?"v1":"v2"}} />;
}

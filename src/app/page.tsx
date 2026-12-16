import { providers } from "@/lib/providers.mts";
import { Dashboard } from "@/components/dashboard";

export default function Home() {
  return <Dashboard providers={{...providers(),version:process.env.QUALIFICATION_VERSION==="v2"?"v2":"v1"}} />;
}

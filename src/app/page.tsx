import { availableProviders, providers } from "@/lib/providers.mts";
import {flags} from "@/lib/v3/config.mts";
import { Dashboard } from "@/components/dashboard";

export default function Home() {
  return <Dashboard providers={{...providers(),v3:flags(),available:availableProviders(),version:process.env.QUALIFICATION_VERSION==="v1"?"v1":"v2"}} />;
}

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Expose only a boolean. Preview must opt in with a distinct test project.
  env: {
    NEXT_PUBLIC_PREVIEW_BLOCKED: String(process.env.VERCEL_ENV==="preview" &&
      (!/^[a-z0-9]{20}$/.test(process.env.PREVIEW_SUPABASE_REF??"") ||
       process.env.PREVIEW_SUPABASE_REF==="vthfydpqudfrmampwqae" ||
       process.env.NEXT_PUBLIC_SUPABASE_URL!=="https://"+process.env.PREVIEW_SUPABASE_REF+".supabase.co")),
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

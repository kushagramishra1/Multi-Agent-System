import { verifyBearerUser } from "@/lib/server-auth";
import { mailboxAction } from "@/lib/v3/mailbox";
export async function GET() {
  return new Response(
    `<!doctype html><title>Gmail authorization</title><script>
 const params=new URLSearchParams(location.search);
 history.replaceState(null,"",location.pathname);
 window.opener?.postMessage({code:params.get("code"),state:params.get("state")},location.origin);
 window.close()</script>Return to Kryntel.`,
    {
      headers: {
        "Content-Type": "text/html",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    },
  );
}
export async function POST(request: Request) {
  const auth = await verifyBearerUser(request);
  if (!("db" in auth)) return Response.json({ message: auth.error }, { status: auth.status });
  return mailboxAction(auth, request.url, (await request.json().catch(() => null)) ?? {});
}

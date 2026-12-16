// Operator-only utility. Run locally with a temporary Supabase management token.
import { readFileSync } from "node:fs";

const project = process.env.NEXT_PUBLIC_SUPABASE_URL?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/)?.[1];
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!project || !token) {
  console.error("Set a valid Supabase project URL and a local SUPABASE_ACCESS_TOKEN.");
  process.exit(1);
}
const endpoint = "https://api.supabase.com/v1/projects/" + project + "/config/auth";
async function config(changes) {
  const response = await fetch(endpoint, {
    method: changes ? "PATCH" : "GET",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: changes && JSON.stringify(changes),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Auth configuration request failed (HTTP " + response.status + ").");
  return response.json();
}
const templates = {};
const subjects = {
  confirmation: "Your Kryntel.ai signup code",
  recovery: "Your Kryntel.ai password reset code",
  magic_link: "Your Kryntel.ai sign-in code",
  reauthentication: "Your Kryntel.ai password change code",
};
for (const [kind, subject] of Object.entries(subjects)) {
  templates["mailer_subjects_" + kind] = subject;
  const path = new URL("../supabase/templates/" + kind + ".html", import.meta.url);
  templates["mailer_templates_" + kind + "_content"] = readFileSync(path, "utf8");
}
const origin = "https://multi-agent-system-olive.vercel.app";
const otpOnly = process.argv.includes("--otp-only");
const useResend = process.argv.includes("--resend");
if (useResend && (otpOnly || !process.argv.includes("--apply"))) {
  throw new Error("Use --apply --resend to set SMTP and templates together.");
}
let settings = await config();
const smtp = c => [c.smtp_host, c.smtp_port, c.smtp_admin_email, c.smtp_sender_name, c.smtp_user];
const originalSMTP = smtp(settings);
if (process.argv.includes("--apply")) {
  if (project !== "vthfydpqudfrmampwqae") throw new Error("Unexpected Supabase project.");
  const urls = new Set((settings.uri_allow_list || "").split(",").map(s => s.trim()).filter(Boolean));
  urls.add(origin);
  const changes = { ...templates, mailer_otp_length: 6, ...(!otpOnly && { uri_allow_list: [...urls].join(",") }) };
  if (useResend) {
    const key = process.env.SUPABASE_OTP?.trim();
    const sender = process.env.RESEND_FROM_EMAIL?.trim() ||
      (settings.smtp_host === "smtp.resend.com" && settings.smtp_admin_email);
    if (!key || !/^re_[A-Za-z0-9_-]+$/.test(key)) throw new Error("Missing Resend SMTP key in SUPABASE_OTP.");
    if (!sender || !/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(sender)) {
      throw new Error("Set RESEND_FROM_EMAIL to an address on your verified sending domain.");
    }
    Object.assign(changes, {
      smtp_host: "smtp.resend.com",
      smtp_port: "465",
      smtp_user: "resend",
      smtp_pass: key,
      smtp_admin_email: sender,
      smtp_sender_name: "Kryntel AI",
    });
  }
  await config(changes);
  settings = await config();
}
const result = {
  sixDigits: settings.mailer_otp_length === 6,
  customSMTP: Boolean(settings.smtp_host && settings.smtp_admin_email && settings.smtp_user),
  ...(useResend && { resend: settings.smtp_host === "smtp.resend.com" &&
    settings.smtp_user === "resend" && Number(settings.smtp_port) === 465 }),
  confirmationRequired: settings.mailer_autoconfirm === false,
  ...(!useResend && { smtpPreserved: smtp(settings).every((v, i) => v === originalSMTP[i]) }),
  ...(!otpOnly && { productionRedirect: settings.site_url?.replace(/\/$/, "") === origin ||
    settings.uri_allow_list?.split(",").some(s => s.trim().replace(/\/$/, "") === origin) }),
  ...Object.fromEntries(Object.entries(templates).map(([k, value]) =>
    [k, settings[k]?.replaceAll("\r\n", "\n").trim() === value.replaceAll("\r\n", "\n").trim()])),
};
console.log(result);
if (!Object.values(result).every(Boolean)) process.exitCode = 1;

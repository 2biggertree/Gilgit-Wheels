// Supabase Auth "Send SMS" hook: delivers sign-up/login codes through a
// Pakistani SMS gateway instead of Twilio.
// Deploy: supabase functions deploy send-sms --no-verify-jwt
// Then in Dashboard > Auth > Hooks, enable "Send SMS" pointing at this function
// and copy the hook secret into SEND_SMS_HOOK_SECRET.
//
// Secrets (supabase secrets set ...):
//   SEND_SMS_HOOK_SECRET   v1,whsec_...   (from the hook settings page)
//   SMS_API_URL            gateway endpoint
//   SMS_API_KEY            gateway key
//   SMS_SENDER             sender id / mask, e.g. GWHEELS
//
// The request body sent to the gateway below is a generic JSON shape; adjust
// buildGatewayRequest() to match the provider you sign up with.
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

type HookPayload = { user: { phone: string }; sms: { otp: string } };

function buildGatewayRequest(phone: string, message: string): RequestInit {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${Deno.env.get("SMS_API_KEY")}`,
    },
    body: JSON.stringify({
      to: phone.replace(/^\+/, ""),
      from: Deno.env.get("SMS_SENDER") ?? "GWHEELS",
      text: message,
    }),
  };
}

Deno.serve(async (req) => {
  const body = await req.text();
  const secret = (Deno.env.get("SEND_SMS_HOOK_SECRET") ?? "").replace("v1,whsec_", "");

  let payload: HookPayload;
  try {
    payload = new Webhook(secret).verify(body, Object.fromEntries(req.headers)) as HookPayload;
  } catch {
    return Response.json({ error: { http_code: 401, message: "Invalid hook signature" } }, { status: 401 });
  }

  const { phone } = payload.user;
  const { otp } = payload.sms;
  // Short, bilingual, no link: cheapest single-segment-friendly message.
  const message = `GilgitWheels code: ${otp}\nکوڈ: ${otp}\nDo not share this code.`;

  const res = await fetch(Deno.env.get("SMS_API_URL")!, buildGatewayRequest(phone, message));
  if (!res.ok) {
    console.error("SMS gateway error", res.status, await res.text());
    return Response.json({ error: { http_code: 502, message: "SMS could not be sent" } }, { status: 502 });
  }
  return Response.json({});
});

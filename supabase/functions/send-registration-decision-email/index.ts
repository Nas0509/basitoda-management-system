import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[char] || char);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !supabaseUrl || !serviceKey) return json({ error: "Unauthorized or server configuration is missing" }, 401);

  const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: userResult, error: authError } = await adminClient.auth.getUser(token);
  if (authError || !userResult.user) return json({ error: "Sign in as an approved Admin to send this notification" }, 401);

  let requestId = "";
  let claimed = false;
  try {
    const body = await request.json();
    requestId = String(body.request_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return json({ error: "A valid registration request ID is required" }, 400);

    const { data: claimedRows, error: claimError } = await adminClient.rpc("claim_registration_decision_email", {
      p_request_id: requestId,
      p_admin_user_id: userResult.user.id,
    });
    if (claimError) return json({ error: claimError.message }, 403);
    const decisionRow = claimedRows?.[0];
    if (!decisionRow) {
      const { data: existing } = await adminClient.from("access_requests")
        .select("status,decision_email_status")
        .eq("id", requestId).maybeSingle();
      if (existing?.decision_email_status === "sent") return json({ ok: true, already_sent: true });
      return json({ error: "The email is already being sent, or the request is not ready" }, 409);
    }
    claimed = true;

    const apiKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("EMAIL_FROM");
    if (!apiKey || !from) throw new Error("Email service is not configured. Add RESEND_API_KEY and EMAIL_FROM to Supabase Function secrets.");

    const isApproved = decisionRow.decision === "approved";
    const roleNames: Record<string, string> = { member: "Member", task_force: "Task Force", admin: "Admin" };
    const roleName = roleNames[decisionRow.assigned_role] || "BASITODA";
    const name = String(decisionRow.full_name || "BASITODA applicant");
    const appBaseUrl = Deno.env.get("APP_BASE_URL") || "";
    let signInLink = "";
    if (appBaseUrl) {
      try {
        const url = new URL(appBaseUrl);
        if (url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1") {
          signInLink = `<p><a href="${escapeHtml(url.toString())}">Open BASITODA sign in</a></p>`;
        }
      } catch { /* Optional link omitted if APP_BASE_URL is invalid. */ }
    }

    const subject = isApproved ? "Your BASITODA registration was approved" : "Update on your BASITODA registration";
    const decisionCopy = isApproved
      ? `Your registration has been approved as ${roleName}. You may now sign in to BASITODA.`
      : "Your registration request was not approved. Please contact the BASITODA Admin if you need clarification.";
    const html = `<div style="font-family:Arial,sans-serif;color:#17202c;line-height:1.6"><h2>${isApproved ? "Registration approved" : "Registration update"}</h2><p>Hello ${escapeHtml(name)},</p><p>${escapeHtml(decisionCopy)}</p>${signInLink}<p style="color:#78818d;font-size:13px">This is an automated BASITODA notification. Please do not reply to this email.</p></div>`;

    const mailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [decisionRow.email],
        subject,
        html,
        text: `Hello ${name},\n\n${decisionCopy}${appBaseUrl && isApproved ? `\n\nSign in: ${appBaseUrl}` : ""}\n\nAutomated BASITODA notification.`,
      }),
    });
    if (!mailResponse.ok) {
      const details = (await mailResponse.text()).slice(0, 1000);
      throw new Error(`Email provider rejected the message (${mailResponse.status}): ${details}`);
    }

    await adminClient.from("access_requests").update({
      decision_email_status: "sent",
      decision_email_sent_at: new Date().toISOString(),
      decision_email_started_at: null,
      decision_email_error: null,
    }).eq("id", requestId);
    return json({ ok: true, decision: decisionRow.decision });
  } catch (error) {
    const errorText = error instanceof Error ? error.message : "Could not send the email notification";
    if (claimed && requestId) {
      await adminClient.from("access_requests").update({
        decision_email_status: "failed",
        decision_email_started_at: null,
        decision_email_error: errorText.slice(0, 1000),
      }).eq("id", requestId);
    }
    return json({ error: errorText }, 502);
  }
});
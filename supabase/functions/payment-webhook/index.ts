// Supabase Edge Function: POST /webhooks/payment (PDF p. 16 & p. 18)
// Verifies HMAC signature from raw body, dedupes provider_event_id,
// records payment_events, and never trusts client-side redirects.
import { createClient } from 'jsr:@supabase/supabase-js@2';

async function verifySignature(rawBody: string, signature: string, secret: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody));
  const hex = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex === signature;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret || !supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'Server webhook env not configured' }), { status: 500 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';
  const valid = await verifySignature(rawBody, signature, secret);
  if (!valid) {
    return new Response(JSON.stringify({ error: 'Invalid signature' }), { status: 401 });
  }

  const event = JSON.parse(rawBody);
  const eventId = req.headers.get('x-razorpay-event-id') ?? event?.id ?? crypto.randomUUID();
  const supabase = createClient(supabaseUrl, serviceKey);

  const { error } = await supabase.from('payment_events').upsert(
    {
      provider: 'razorpay',
      provider_event_id: eventId,
      event_type: event?.event ?? 'unknown',
      signature_valid: true,
      payload: event,
      processed_at: new Date().toISOString(),
    },
    { onConflict: 'provider_event_id', ignoreDuplicates: true }
  );

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  return new Response(JSON.stringify({ ok: true, event_id: eventId }), {
    headers: { 'content-type': 'application/json' },
  });
});

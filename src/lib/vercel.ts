/**
 * Optional: connects a seller's domain to this Vercel project automatically.
 * Needs VERCEL_TOKEN and VERCEL_PROJECT_ID (and VERCEL_TEAM_ID for a team project).
 * Without them, the admin adds the domain by hand in Vercel → Project → Settings → Domains.
 */
export function vercelConfigured() {
  return Boolean(process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID);
}

export async function addDomainToVercel(domain: string): Promise<{ ok: true } | { error: string }> {
  if (!vercelConfigured()) return { error: 'VERCEL_TOKEN / VERCEL_PROJECT_ID are not set.' };
  const team = process.env.VERCEL_TEAM_ID ? `?teamId=${process.env.VERCEL_TEAM_ID}` : '';
  try {
    const res = await fetch(`https://api.vercel.com/v10/projects/${process.env.VERCEL_PROJECT_ID}/domains${team}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: domain }),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
    if (body.error?.code === 'domain_already_in_use' || body.error?.code === 'domain_already_exists') return { ok: true };
    return { error: body.error?.message ?? `Vercel said ${res.status}.` };
  } catch {
    return { error: 'Could not reach Vercel.' };
  }
}

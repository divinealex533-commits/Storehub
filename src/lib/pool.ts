import { encryptSecret } from './crypto';

/** Accepts only real http(s) links; returns null otherwise. */
export function cleanUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

/** Preview can be a web link or plain text such as a number or ID. */
export function cleanPreview(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const looksLikeLink = /^https?:\/\//i.test(v) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(v);
  return looksLikeLink ? cleanUrl(v) ?? v.slice(0, 300) : v.slice(0, 300);
}

const URL_IN_LINE = /https?:\/\/\S+/i;

type Row = { login: string; previewUrl: string | null; secretEnc: string };

/** Logins typed one by one in the "Add single" form (repeated login/password/notes/previewUrl fields). */
export function singleRows(fd: FormData): { rows: Row[] } | { error: string } {
  const all = (k: string) => fd.getAll(k).map((v) => String(v));
  const logins = all('login'), passwords = all('password'), notes = all('notes'), previews = all('previewUrl');
  const rows: Row[] = [];
  for (let i = 0; i < logins.length; i++) {
    const login = (logins[i] ?? '').trim().slice(0, 300);
    const password = passwords[i] ?? '';
    if (!login && !password) continue;
    if (!login || !password) return { error: `Log ${i + 1}: enter both the login and the password.` };
    rows.push({ login, previewUrl: cleanPreview(previews[i] ?? ''), secretEnc: encryptSecret({ password, notes: (notes[i] ?? '').trim().slice(0, 2000) }) });
  }
  if (!rows.length) return { error: 'Enter the login and password.' };
  return { rows };
}

/**
 * "Add multiple": one per line, login:password or login:password:details (| or tab also work).
 * A link anywhere on the line becomes the preview. The form also sends the already-split rows as JSON.
 */
export function bulkRows(fd: FormData): { rows: Row[]; bad: number } | { error: string } {
  const rows: Row[] = [];
  let bad = 0;
  let split: { login?: unknown; password?: unknown; notes?: unknown; preview?: unknown }[] | null = null;
  try {
    const raw = String(fd.get('rows') ?? '');
    if (raw) split = JSON.parse(raw);
  } catch {
    split = null;
  }
  if (Array.isArray(split) && split.length) {
    if (split.length > 5000) return { error: 'Add at most 5,000 at a time.' };
    for (const r of split) {
      const login = String(r.login ?? '').trim().slice(0, 300);
      const password = String(r.password ?? '');
      if (!login || !password) {
        bad++;
        continue;
      }
      rows.push({ login, previewUrl: cleanPreview(String(r.preview ?? '')), secretEnc: encryptSecret({ password, notes: String(r.notes ?? '').trim().slice(0, 2000) }) });
    }
    return { rows, bad };
  }
  const lines = String(fd.get('text') ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { error: 'Paste at least one line.' };
  if (lines.length > 5000) return { error: 'Add at most 5,000 lines at a time.' };
  for (const rawLine of lines) {
    const found = rawLine.match(URL_IN_LINE)?.[0] ?? '';
    const line = found ? rawLine.replace(found, '').replace(/[|:\t\s]+$/, '').trim() : rawLine;
    const sep = line.includes('|') ? '|' : line.includes('\t') ? '\t' : ':';
    const [login, password, ...rest] = line.split(sep).map((p) => p.trim());
    if (!login || !password) {
      bad++;
      continue;
    }
    rows.push({ login: login.slice(0, 300), previewUrl: found ? cleanUrl(found) : null, secretEnc: encryptSecret({ password, notes: rest.join(sep).trim() }) });
  }
  return { rows, bad };
}

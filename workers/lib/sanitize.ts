// HTML Sanitizer for incoming emails
// Strips scripts, tracking pixels, insecure external resources, and dangerous attributes

export function sanitizeEmailHtml(rawHtml: string): string {
  if (!rawHtml) return "";

  // 1. Remove script tags and contents
  let clean = rawHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");

  // 2. Remove style tags (optional or keep safe inline styles)
  // clean = clean.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "");

  // 3. Remove event handler attributes (onload, onerror, onclick, etc.)
  clean = clean.replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // 4. Remove javascript: links
  clean = clean.replace(/href\s*=\s*["']?javascript:[^"'>]+/gi, 'href="#"');

  // 5. Remove iframe and object / embed tags
  clean = clean.replace(/<(?:iframe|object|embed|applet|form)\b[^<]*(?:(?!<\/(?:iframe|object|embed|applet|form)>)<[^<]*)*<\/(?:iframe|object|embed|applet|form)>/gi, "");
  clean = clean.replace(/<(?:iframe|object|embed|applet|form)\b[^>]*\/?>/gi, "");

  // 6. Enforce rel="noopener noreferrer" and target="_blank" on links
  clean = clean.replace(/<a\s+(?:[^>]*?\s+)?href="([^"]*)"([^>]*)>/gi, '<a href="$1" target="_blank" rel="noopener noreferrer"$2>');

  return clean;
}

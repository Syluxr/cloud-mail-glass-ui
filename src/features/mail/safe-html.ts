import DOMPurify from 'dompurify';

const FRAME_POLICY = "default-src 'none'; script-src 'none'; img-src data: blob: cid:; style-src 'unsafe-inline'; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'";

export function safeMessageDocument(content?: string, text?: string): string {
  if (content) return safeEmailDocument(content);
  if (!text) return safeEmailDocument('<p>这封邮件没有可显示的正文。</p>');
  const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return safeEmailDocument(`<pre>${escaped}</pre>`);
}

export function safeEmailDocument(raw: string): string {
  const clean = DOMPurify.sanitize(raw || '<p>No message content.</p>', {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['iframe', 'form', 'object', 'embed', 'video', 'audio'],
    FORBID_ATTR: ['srcset'],
  });
  const document = new DOMParser().parseFromString(clean, 'text/html');
  for (const image of document.querySelectorAll('img')) {
    const source = image.getAttribute('src') ?? '';
    if (!/^(data:image\/(?:png|gif|jpeg|webp);base64,|cid:)/i.test(source)) {
      image.remove();
    }
    image.removeAttribute('srcset');
  }
  for (const element of document.querySelectorAll('[style]')) {
    element.removeAttribute('style');
  }
  for (const link of document.querySelectorAll('a')) {
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer nofollow');
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${FRAME_POLICY}"><style>body{font:16px/1.75 Inter,"PingFang SC","Microsoft YaHei",system-ui,sans-serif;color:#263548;margin:0;padding:8px}h1,h2,h3{color:#172638;line-height:1.3}a{color:#315eeb}img{max-width:100%;height:auto}blockquote{border-left:3px solid #dbe5f0;margin:1em 0;padding:.2em 1em;color:#536477}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f7fa;padding:12px;border-radius:8px}</style></head><body>${document.body.innerHTML}</body></html>`;
}

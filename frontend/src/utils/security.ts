import axios from 'axios';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"'`]/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

export function toSafeHref(url: unknown, options: { allowMailto?: boolean } = {}): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (trimmed.startsWith('#')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed, 'https://astu-ams.local');
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'http:' || protocol === 'https:') {
      return trimmed;
    }
    if (options.allowMailto && (protocol === 'mailto:' || protocol === 'tel:')) {
      return trimmed;
    }
  } catch {
    return undefined;
  }

  return undefined;
}

export function toSafeAssetSrc(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('blob:')) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return toSafeHref(trimmed);
}

const BLOCKED_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'style',
]);

export function sanitizeRichHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return escapeHtml(html);
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const sanitizeNode = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        const tag = el.tagName.toLowerCase();
        if (BLOCKED_TAGS.has(tag)) {
          el.remove();
          continue;
        }

        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') {
            el.removeAttribute(attr.name);
            continue;
          }
          if (name === 'href' || name === 'xlink:href') {
            const safe = toSafeHref(attr.value, { allowMailto: true });
            if (!safe) el.removeAttribute(attr.name);
            else el.setAttribute(attr.name, safe);
          } else if (name === 'src' || name === 'poster') {
            const safe = toSafeAssetSrc(attr.value);
            if (!safe) el.removeAttribute(attr.name);
            else el.setAttribute(attr.name, safe);
          } else if (name === 'style') {
            const lowerVal = attr.value.toLowerCase();
            if (lowerVal.includes('expression(') || lowerVal.includes('javascript:') || lowerVal.includes('url(')) {
              el.removeAttribute(attr.name);
            }
          }
        }

        if (tag === 'a' && el.getAttribute('target') === '_blank') {
          el.setAttribute('rel', 'noopener noreferrer');
        }
        sanitizeNode(el);
      } else if (child.nodeType === Node.COMMENT_NODE) {
        child.parentNode?.removeChild(child);
      }
    }
  };

  sanitizeNode(doc.body);
  return doc.body.innerHTML;
}

export function resolveBackendOrigin(): string {
  const configured =
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    'http://localhost:5000/api';
  return configured.replace(/\/api\/?$/, '');
}

export function buildSafeUploadUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const origin = resolveBackendOrigin();
  return `${origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

export async function openAuthenticatedUpload(pathOrUrl: string, downloadFilename?: string): Promise<void> {
  const safeHref = toSafeHref(pathOrUrl);
  if (!safeHref) {
    throw new Error('Blocked unsafe file URL');
  }

  const origin = resolveBackendOrigin();
  const targetUrl = buildSafeUploadUrl(safeHref);
  const isBackendFile = targetUrl.startsWith(origin);

  if (!isBackendFile) {
    window.open(safeHref, '_blank', 'noopener,noreferrer');
    return;
  }

  const token = localStorage.getItem('authToken');
  const response = await axios.get<Blob>(targetUrl, {
    responseType: 'blob',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  const blobUrl = URL.createObjectURL(response.data);
  if (downloadFilename) {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } else {
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  }
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

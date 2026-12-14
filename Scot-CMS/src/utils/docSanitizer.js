// src/utils/docSanitizer.js
// Safe HTML sanitizer & automatic heading/TOC extractor for /doc and /doc/edit.

const BLOCKED_TAGS = new Set(['script', 'iframe', 'object', 'embed', 'form', 'style', 'link', 'meta', 'base']);

const slugify = (text, index) => {
  const base = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return base || `section-${index + 1}`;
};

/**
 * Strips dangerous tags (script, iframe, object, etc.), inline on* handlers, and javascript: URIs
 * while preserving semantic documentation markup, classes, tables, figures, images, and details/summary.
 */
export const sanitizeDocHtml = (rawHtml) => {
  const input = String(rawHtml || '');
  if (!input.trim()) return '';

  if (typeof DOMParser === 'undefined') {
    return input
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${input}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node) => {
    const children = Array.from(node.children || []);
    for (const child of children) {
      const tag = child.tagName.toLowerCase();
      if (BLOCKED_TAGS.has(tag)) {
        child.remove();
        continue;
      }

      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        const val = String(attr.value || '').trim();
        if (name.startsWith('on')) {
          child.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(val)) {
          child.removeAttribute(attr.name);
        }
      }

      walk(child);
    }
  };

  walk(root);
  return root.innerHTML;
};

/**
 * Ensures every <h2> (or its parent <section>) has a unique id and returns
 * { html, headings: [{ id, text }], images: [{ src, alt, caption }] }.
 */
export const processDocHtml = (rawHtml) => {
  const safe = sanitizeDocHtml(rawHtml);
  if (!safe) return { html: '', headings: [], images: [] };

  if (typeof DOMParser === 'undefined') {
    return { html: safe, headings: [], images: [] };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${safe}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return { html: safe, headings: [], images: [] };

  const usedIds = new Set();
  const headings = [];
  const h2s = Array.from(root.querySelectorAll('h2'));

  h2s.forEach((h2, idx) => {
    const text = (h2.textContent || '').trim();
    if (!text) return;
    const parentSection = h2.closest('section');
    let id = parentSection?.getAttribute('id') || h2.getAttribute('id') || slugify(text, idx);
    let candidate = id;
    let counter = 2;
    while (usedIds.has(candidate)) {
      candidate = `${id}-${counter++}`;
    }
    usedIds.add(candidate);

    if (parentSection) {
      parentSection.setAttribute('id', candidate);
    } else {
      h2.setAttribute('id', candidate);
    }
    headings.push({ id: candidate, text });
  });

  const images = Array.from(root.querySelectorAll('img')).map((img, idx) => {
    const figure = img.closest('figure');
    const caption = figure?.querySelector('figcaption')?.textContent?.trim() || img.getAttribute('alt') || `Screenshot ${idx + 1}`;
    img.setAttribute('data-doc-img-idx', String(idx));
    return {
      idx,
      src: img.getAttribute('src') || '',
      alt: img.getAttribute('alt') || caption,
      caption,
    };
  });

  return {
    html: root.innerHTML,
    headings,
    images,
  };
};

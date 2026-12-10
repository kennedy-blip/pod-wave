/**
 * Lightweight, dependency-free, namespace-agnostic XML parser for RSS, Atom, and OPML.
 * Works identically in Browser, Web Worker, and Node.js.
 */

const BARE_AMP_RE = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g;

export function lenientXml(xmlText) {
  return String(xmlText).replace(BARE_AMP_RE, '&amp;');
}

export function decodeEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function localName(name) {
  if (!name) return '';
  const colon = name.indexOf(':');
  return colon >= 0 ? name.slice(colon + 1) : name;
}

export function parseXml(xmlText) {
  const s = lenientXml(xmlText).trim();
  const len = s.length;
  let i = 0;

  const root = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];

  while (i < len) {
    const lt = s.indexOf('<', i);
    if (lt < 0) {
      stack[stack.length - 1].text += decodeEntities(s.slice(i));
      break;
    }
    if (lt > i) {
      stack[stack.length - 1].text += decodeEntities(s.slice(i, lt));
      i = lt;
    }

    if (s.startsWith('<!--', i)) {
      const end = s.indexOf('-->', i + 4);
      i = end < 0 ? len : end + 3;
      continue;
    }
    if (s.startsWith('<![CDATA[', i)) {
      const end = s.indexOf(']]>', i + 9);
      if (end < 0) {
        stack[stack.length - 1].text += s.slice(i + 9);
        i = len;
      } else {
        stack[stack.length - 1].text += s.slice(i + 9, end);
        i = end + 3;
      }
      continue;
    }
    if (s.startsWith('<?', i)) {
      const end = s.indexOf('?>', i + 2);
      i = end < 0 ? len : end + 2;
      continue;
    }
    if (s.startsWith('<!', i)) {
      const end = s.indexOf('>', i + 2);
      i = end < 0 ? len : end + 1;
      continue;
    }
    if (s.startsWith('</', i)) {
      const end = s.indexOf('>', i + 2);
      if (end < 0) break;
      if (stack.length > 1) stack.pop();
      i = end + 1;
      continue;
    }

    // Opening tag
    let j = i + 1;
    while (j < len && !/[\s/>]/.test(s[j])) j++;
    const rawTag = s.slice(i + 1, j);
    const attrs = {};
    let selfClosing = false;

    while (j < len) {
      while (j < len && /\s/.test(s[j])) j++;
      if (j >= len) break;
      if (s[j] === '/') {
        selfClosing = true;
        j++;
        if (s[j] === '>') j++;
        break;
      }
      if (s[j] === '>') {
        j++;
        break;
      }
      const attrStart = j;
      while (j < len && !/[\s=/>]/.test(s[j])) j++;
      const attrName = s.slice(attrStart, j);
      while (j < len && /\s/.test(s[j])) j++;
      let attrVal = '';
      if (s[j] === '=') {
        j++;
        while (j < len && /\s/.test(s[j])) j++;
        const quote = s[j];
        if (quote === '"' || quote === "'") {
          j++;
          const valStart = j;
          while (j < len && s[j] !== quote) j++;
          attrVal = decodeEntities(s.slice(valStart, j));
          if (s[j] === quote) j++;
        } else {
          const valStart = j;
          while (j < len && !/[\s/>]/.test(s[j])) j++;
          attrVal = decodeEntities(s.slice(valStart, j));
        }
      }
      if (attrName) {
        attrs[attrName] = attrVal;
      }
    }

    const node = { tag: rawTag, local: localName(rawTag), attrs, children: [], text: '' };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
    i = j;
  }

  if (root.children.length === 0) {
    throw new Error('invalid XML: no root element');
  }
  return root.children[0];
}

export function child(el, name) {
  if (!el) return null;
  for (const c of el.children) {
    if (c.local === name) return c;
  }
  return null;
}

export function children(el, name) {
  if (!el) return [];
  return el.children.filter((c) => c.local === name);
}

export function text(el) {
  if (!el) return '';
  return (el.text || '').trim();
}

export function attr(el, name) {
  if (!el) return null;
  if (name in el.attrs) return el.attrs[name];
  for (const [k, v] of Object.entries(el.attrs)) {
    if (localName(k) === name) return v;
  }
  return null;
}

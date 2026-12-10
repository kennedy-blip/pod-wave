import { parseXml, attr, escapeXml } from './xml.js';
import { fnv1a32 } from './feedParse.js';

export const PODWAVE_NS = 'https://pod-wave.app/opml';

export function canonicalizeFeedUrl(rawUrl) {
  const s = String(rawUrl ?? '').trim();
  if (!s) return '';
  let u;
  try {
    u = new URL(s);
  } catch {
    return s;
  }
  const scheme = u.protocol.toLowerCase();
  const host = u.hostname.toLowerCase();
  const port = u.port ? ':' + u.port : '';
  let path = u.pathname || '';
  if (path !== '/' && path.endsWith('/')) {
    path = path.replace(/\/+$/, '');
  }
  const keptParams = [];
  for (const [k, v] of u.searchParams.entries()) {
    if (!k.toLowerCase().startsWith('utm_')) {
      keptParams.push([k, v]);
    }
  }
  keptParams.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const qs = keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${scheme}//${host}${port}${path}${qs ? '?' + qs : ''}`;
}

export function parseOpml(xmlText) {
  if (xmlText == null) throw new Error('empty OPML');
  const root = parseXml(String(xmlText));
  if (root.local !== 'opml') throw new Error('not an OPML document');

  let body = null;
  for (const c of root.children) {
    if (c.local === 'body') {
      body = c;
      break;
    }
  }
  if (!body) return [];

  const byUrl = new Map();
  const order = [];

  function walk(node, folder) {
    for (const child of node.children) {
      if (child.local !== 'outline') continue;
      const xmlUrl = attr(child, 'xmlUrl');
      if (xmlUrl) {
        const canon = canonicalizeFeedUrl(xmlUrl);
        if (!canon) continue;
        const title = (attr(child, 'title') || attr(child, 'text') || canon).trim();
        const subId = attr(child, 'subId') || 'pw-' + fnv1a32(canon);
        const artworkUrl = attr(child, 'artworkUrl') || null;
        const rec = {
          xmlUrl: canon,
          title,
          folder: folder || null,
          subId,
          artworkUrl,
        };
        if (byUrl.has(canon)) {
          const existing = byUrl.get(canon);
          if ((!existing.folder && rec.folder) || (rec.title.length > existing.title.length)) {
            existing.folder = existing.folder || rec.folder;
            if (rec.title.length > existing.title.length) existing.title = rec.title;
          }
          if (!existing.artworkUrl && rec.artworkUrl) existing.artworkUrl = rec.artworkUrl;
        } else {
          byUrl.set(canon, rec);
          order.push(canon);
        }
      } else {
        const subFolder = (attr(child, 'title') || attr(child, 'text') || '').trim() || folder;
        walk(child, subFolder);
      }
    }
  }

  walk(body, null);
  return order.map((u) => byUrl.get(u));
}

export function exportOpml(feeds, title = 'POD-WAVE Subscriptions') {
  const folderFeeds = new Map();
  for (const f of feeds) {
    if (f.folder) {
      if (!folderFeeds.has(f.folder)) folderFeeds.set(f.folder, []);
      folderFeeds.get(f.folder).push(f);
    }
  }

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<opml version="2.0" xmlns:podwave="${PODWAVE_NS}">`,
    `  <head><title>${escapeXml(title)}</title></head>`,
    '  <body>',
  ];

  const feedLine = (f, indent) => {
    let attrs = `xmlUrl="${escapeXml(f.xmlUrl)}" type="rss" title="${escapeXml(f.title)}"`;
    if (f.artworkUrl) attrs += ` podwave:artworkUrl="${escapeXml(f.artworkUrl)}"`;
    attrs += ` podwave:subId="${escapeXml(f.subId)}"`;
    return `${indent}<outline ${attrs}/>`;
  };

  const emittedFolders = new Set();
  for (const f of feeds) {
    if (f.folder) {
      if (emittedFolders.has(f.folder)) continue;
      emittedFolders.add(f.folder);
      lines.push(`    <outline title="${escapeXml(f.folder)}" text="${escapeXml(f.folder)}">`);
      for (const ff of folderFeeds.get(f.folder)) {
        lines.push(feedLine(ff, '      '));
      }
      lines.push('    </outline>');
    } else {
      lines.push(feedLine(f, '    '));
    }
  }

  lines.push('  </body>');
  lines.push('</opml>');
  return lines.join('\n') + '\n';
}

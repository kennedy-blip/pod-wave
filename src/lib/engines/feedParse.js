import { parseXml, child, children, text, attr } from './xml.js';

export function fnv1a32(value) {
  const bytes = new TextEncoder().encode(String(value ?? ''));
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function roundHalfUp(x) {
  return Math.floor(x + 0.5);
}

const ISO_DUR_RE = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i;

export function parseDuration(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;

  const iso = ISO_DUR_RE.exec(s);
  if (iso && (iso[1] || iso[2] || iso[3] || iso[4])) {
    const days = Number(iso[1] || 0);
    const hours = Number(iso[2] || 0);
    const mins = Number(iso[3] || 0);
    const secs = Number(iso[4] || 0);
    return roundHalfUp(days * 86400 + hours * 3600 + mins * 60 + secs);
  }

  if (s.includes(':')) {
    const parts = s.split(':');
    if (parts.length === 2 || parts.length === 3) {
      const nums = parts.map((p) => Number(p));
      if (nums.some((n) => Number.isNaN(n) || n < 0)) return null;
      if (parts.length === 2) {
        return roundHalfUp(nums[0] * 60 + nums[1]);
      }
      return roundHalfUp(nums[0] * 3600 + nums[1] * 60 + nums[2]);
    }
    return null;
  }

  const v = Number(s);
  if (Number.isNaN(v) || v < 0) return null;
  return roundHalfUp(v);
}

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const TZ_OFFSETS = {
  UTC: 0, GMT: 0, UT: 0, Z: 0,
  EST: -5 * 3600, EDT: -4 * 3600,
  CST: -6 * 3600, CDT: -5 * 3600,
  MST: -7 * 3600, MDT: -6 * 3600,
  PST: -8 * 3600, PDT: -7 * 3600,
};

const RFC822_RE = /^(?:[A-Za-z]{3}\s*,\s*)?(\d{1,2})\s+([A-Za-z]{3})\s+(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s+([+-]\d{4}|[A-Za-z]{1,5}))?$/;
const ISO8601_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?)?$/i;

export function parseDateToMs(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;

  const rfc = RFC822_RE.exec(s);
  if (rfc) {
    const day = parseInt(rfc[1], 10);
    const mon = MONTHS[rfc[2].toLowerCase()];
    if (mon === undefined) return null;
    let year = parseInt(rfc[3], 10);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const hour = parseInt(rfc[4], 10);
    const minute = parseInt(rfc[5], 10);
    const second = rfc[6] ? parseInt(rfc[6], 10) : 0;
    const tz = rfc[7] || 'GMT';
    let offsetSec = 0;
    if (/^[+-]\d{4}$/.test(tz)) {
      const sign = tz[0] === '-' ? -1 : 1;
      const hh = parseInt(tz.slice(1, 3), 10);
      const mm = parseInt(tz.slice(3, 5), 10);
      offsetSec = sign * (hh * 3600 + mm * 60);
    } else if (tz.toUpperCase() in TZ_OFFSETS) {
      offsetSec = TZ_OFFSETS[tz.toUpperCase()];
    }
    const ms = Date.UTC(year, mon, day, hour, minute, second) - offsetSec * 1000;
    return Number.isNaN(ms) ? null : ms;
  }

  const iso = ISO8601_RE.exec(s);
  if (iso) {
    const year = parseInt(iso[1], 10);
    const mon = parseInt(iso[2], 10) - 1;
    const day = parseInt(iso[3], 10);
    const hour = iso[4] ? parseInt(iso[4], 10) : 0;
    const minute = iso[5] ? parseInt(iso[5], 10) : 0;
    const second = iso[6] ? parseInt(iso[6], 10) : 0;
    const msPart = iso[7] ? Math.round(Number('0.' + iso[7]) * 1000) : 0;
    const tz = iso[8] || 'Z';
    let offsetSec = 0;
    if (tz.toUpperCase() !== 'Z') {
      const cleanTz = tz.replace(':', '');
      const sign = cleanTz[0] === '-' ? -1 : 1;
      const hh = parseInt(cleanTz.slice(1, 3), 10);
      const mm = parseInt(cleanTz.slice(3, 5), 10);
      offsetSec = sign * (hh * 3600 + mm * 60);
    }
    const ms = Date.UTC(year, mon, day, hour, minute, second, msPart) - offsetSec * 1000;
    return Number.isNaN(ms) ? null : ms;
  }

  return null;
}

const OPEN_LICENSE_RE = /(creative\s*commons|creativecommons\.org|\bcc[\s-]?(?:by|zero|0)\b|\bcc0\b|public[\s-]?domain)/i;

export function detectLicense(...texts) {
  for (const t of texts) {
    if (t && OPEN_LICENSE_RE.test(t)) return 'open';
  }
  return 'unknown';
}

function intOrNone(raw) {
  if (raw == null || raw === '') return null;
  const n = parseInt(String(raw).trim(), 10);
  return Number.isNaN(n) ? null : n;
}

function parseExplicit(raw) {
  if (!raw) return null;
  const v = String(raw).trim().toLowerCase();
  if (v === 'yes' || v === 'true' || v === '1') return true;
  if (v === 'no' || v === 'false' || v === '0' || v === 'clean') return false;
  return null;
}

function sortEpisodes(episodes) {
  const indexed = episodes.map((ep, idx) => ({ ep, idx }));
  indexed.sort((a, b) => {
    const ap = a.ep.pubDateMs;
    const bp = b.ep.pubDateMs;
    const aHas = ap !== null ? 0 : 1;
    const bHas = bp !== null ? 0 : 1;
    if (aHas !== bHas) return aHas - bHas;
    if (ap !== null && bp !== null && ap !== bp) return bp - ap;
    return a.idx - b.idx;
  });
  return indexed.map((x) => x.ep);
}

function parseRss(rss) {
  const channel = child(rss, 'channel');
  if (!channel) throw new Error('RSS without channel');

  const image = child(channel, 'image');
  const imageUrl = image ? text(child(image, 'url')) : '';
  const itunesImage = attr(child(channel, 'image'), 'href') || '';
  const artwork = itunesImage || imageUrl || null;

  const categories = [];
  for (const c of children(channel, 'category')) {
    const cat = text(c) || attr(c, 'text') || '';
    if (cat) categories.push(cat);
  }

  const license = detectLicense(
    text(child(channel, 'license')),
    text(child(channel, 'copyright')),
  );

  const episodes = [];
  for (const item of children(channel, 'item')) {
    const enclosure = child(item, 'enclosure');
    const encUrl = enclosure ? attr(enclosure, 'url') : null;
    const guidText = text(child(item, 'guid'));
    let guid = guidText || (encUrl ? 'fnv1a:' + fnv1a32(encUrl) : null);
    if (!guid) guid = 'fnv1a:' + fnv1a32(text(child(item, 'title')));

    const desc = text(child(item, 'encoded')) || text(child(item, 'description'));
    episodes.push({
      guid,
      title: text(child(item, 'title')),
      pubDateMs: parseDateToMs(text(child(item, 'pubDate')) || null),
      enclosureUrl: encUrl,
      enclosureType: enclosure ? attr(enclosure, 'type') : null,
      enclosureLength: enclosure ? intOrNone(attr(enclosure, 'length')) : null,
      durationSec: parseDuration(text(child(item, 'duration')) || null),
      episodeNumber: intOrNone(text(child(item, 'episode')) || null),
      explicit: parseExplicit(text(child(item, 'explicit')) || null),
      description: desc,
      transcriptUrl: attr(child(item, 'transcript'), 'url') || null,
      transcriptType: attr(child(item, 'transcript'), 'type') || null,
      chaptersUrl: attr(child(item, 'chapters'), 'url') || null,
    });
  }

  return {
    title: text(child(channel, 'title')),
    link: text(child(channel, 'link')) || null,
    description: text(child(channel, 'description')),
    artworkUrl: artwork,
    author: text(child(channel, 'author')) || null,
    categories,
    language: text(child(channel, 'language')) || null,
    license,
    episodes: sortEpisodes(episodes),
  };
}

function parseAtom(feed) {
  let altLink = null;
  for (const ln of children(feed, 'link')) {
    const rel = (attr(ln, 'rel') || 'alternate').toLowerCase();
    if (rel === 'alternate') {
      altLink = attr(ln, 'href');
      break;
    }
  }

  const categories = [];
  for (const c of children(feed, 'category')) {
    const cat = text(c) || attr(c, 'term') || '';
    if (cat) categories.push(cat);
  }

  const license = detectLicense(
    text(child(feed, 'rights')),
    text(child(feed, 'license')),
  );

  const authorEl = child(feed, 'author');
  const authorName = authorEl ? text(child(authorEl, 'name')) || text(authorEl) : null;

  const episodes = [];
  for (const entry of children(feed, 'entry')) {
    let encUrl = null;
    let encType = null;
    let encLen = null;
    for (const ln of children(entry, 'link')) {
      if ((attr(ln, 'rel') || '').toLowerCase() === 'enclosure') {
        encUrl = attr(ln, 'href');
        encType = attr(ln, 'type');
        encLen = intOrNone(attr(ln, 'length'));
        break;
      }
    }
    const idText = text(child(entry, 'id'));
    const guid = idText || (encUrl ? 'fnv1a:' + fnv1a32(encUrl) : 'fnv1a:' + fnv1a32(text(child(entry, 'title'))));
    const pubRaw = text(child(entry, 'published')) || text(child(entry, 'updated')) || null;
    const desc = text(child(entry, 'content')) || text(child(entry, 'summary'));

    episodes.push({
      guid,
      title: text(child(entry, 'title')),
      pubDateMs: parseDateToMs(pubRaw),
      enclosureUrl: encUrl,
      enclosureType: encType,
      enclosureLength: encLen,
      durationSec: parseDuration(text(child(entry, 'duration')) || null),
      episodeNumber: intOrNone(text(child(entry, 'episode')) || null),
      explicit: parseExplicit(text(child(entry, 'explicit')) || null),
      description: desc,
      transcriptUrl: attr(child(entry, 'transcript'), 'url') || null,
      transcriptType: attr(child(entry, 'transcript'), 'type') || null,
      chaptersUrl: attr(child(entry, 'chapters'), 'url') || null,
    });
  }

  return {
    title: text(child(feed, 'title')),
    link: altLink,
    description: text(child(feed, 'subtitle')),
    artworkUrl: text(child(feed, 'icon')) || text(child(feed, 'logo')) || null,
    author: authorName || null,
    categories,
    language: attr(feed, 'lang') || null,
    license,
    episodes: sortEpisodes(episodes),
  };
}

export function parseFeed(xmlText) {
  if (xmlText == null) throw new Error('empty feed');
  const root = parseXml(String(xmlText));
  if (root.local === 'rss') return parseRss(root);
  if (root.local === 'feed') return parseAtom(root);
  throw new Error(`unsupported feed root: ${root.local}`);
}

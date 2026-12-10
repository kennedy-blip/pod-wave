"""feedparse.py — Section 2.1 RSS 2.0 / Atom 1.0 / iTunes-namespace parser.

Python original. Bit-identical JS mirror: src/lib/engines/feedParse.js.
Parity is verified against python_pod/tests/golden_vectors.json.

Canonical output shape (identical JSON from both engines):

    {
      "title": str, "link": str, "description": str,
      "artworkUrl": str | None, "author": str | None,
      "categories": [str], "language": str | None,
      "license": "open" | "unknown",
      "episodes": [
        { "guid": str, "title": str, "pubDateMs": int | None,
          "enclosureUrl": str | None, "enclosureType": str | None,
          "enclosureLength": int | None, "durationSec": int | None,
          "episodeNumber": int | None, "explicit": bool | None,
          "description": str }
      ]
    }

Episodes are sorted by pubDate descending (stable); undated episodes keep
document order after dated ones.
"""

from __future__ import annotations

import calendar
import re
import xml.etree.ElementTree as ET

# ---------------------------------------------------------------------------
# Deterministic helpers (mirrored exactly in JS)
# ---------------------------------------------------------------------------

def fnv1a32(text: str) -> str:
    """FNV-1a 32-bit hash -> 8-char lowercase hex. Used for guid fallback."""
    h = 0x811C9DC5
    for ch in text:
        h ^= ord(ch) & 0xFF
        h = (h * 0x01000193) & 0xFFFFFFFF
    return "%08x" % h


def round_half_up(x: float) -> int:
    """Round half up (NOT Python's banker's rounding) — matches JS Math.round
    for non-negative values, which is all durations are."""
    import math

    return int(math.floor(x + 0.5))


_MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}

_NAMED_ZONES = {
    "UT": 0, "UTC": 0, "GMT": 0, "Z": 0,
    "EST": -5 * 60, "EDT": -4 * 60,
    "CST": -6 * 60, "CDT": -5 * 60,
    "MST": -7 * 60, "MDT": -6 * 60,
    "PST": -8 * 60, "PDT": -7 * 60,
}

_RFC822_RE = re.compile(
    r"^\s*(?:[A-Za-z]{3,9}\s*,\s*)?"
    r"(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{2,4})\s+"
    r"(\d{1,2}):(\d{2})(?::(\d{2}))?\s+"
    r"([+-]\d{2}:?\d{2}|[A-Za-z]{1,5})\s*$"
)

_ISO_RE = re.compile(
    r"^\s*(\d{4})-(\d{2})-(\d{2})"
    r"(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?"
    r"\s*(Z|z|[+-]\d{2}:?\d{2})?)?\s*$"
)

_ISO_DURATION_RE = re.compile(
    r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$"
)


def _zone_offset_minutes(zone: str) -> int | None:
    if zone is None:
        return 0
    z = zone.strip()
    if not z:
        return 0
    if z[0] in "+-":
        sign = 1 if z[0] == "+" else -1
        digits = z[1:].replace(":", "")
        if len(digits) != 4 or not digits.isdigit():
            return None
        return sign * (int(digits[:2]) * 60 + int(digits[2:]))
    named = _NAMED_ZONES.get(z.upper())
    if named is not None:
        return named
    # Military single-letter zones: A=+1 .. I=+9, K=+10..M=+12, N=-1..Y=-12, Z=0
    if len(z) == 1 and z.isalpha():
        u = z.upper()
        if u == "Z":
            return 0
        if "A" <= u <= "I":
            return (ord(u) - ord("A") + 1) * 60
        if "K" <= u <= "M":
            return (ord(u) - ord("A")) * 60
        if "N" <= u <= "Y":
            return -(ord(u) - ord("N") + 1) * 60
    return None


def parse_date_to_ms(value: str | None) -> int | None:
    """RFC 822 / RFC 3339 / ISO 8601 -> epoch milliseconds (UTC). None if unparseable."""
    if value is None:
        return None
    s = str(value).strip()
    if not s:
        return None

    m = _RFC822_RE.match(s)
    if m:
        day = int(m.group(1))
        month = _MONTHS.get(m.group(2)[:3].lower())
        if month is None:
            return None
        year_s = m.group(3)
        year = int(year_s)
        if len(year_s) == 2:
            year += 2000 if year < 50 else 1900
        elif len(year_s) == 3:
            year += 1900
        hh = int(m.group(4))
        mm = int(m.group(5))
        ss = int(m.group(6)) if m.group(6) else 0
        off = _zone_offset_minutes(m.group(7))
        if off is None:
            return None
        try:
            base = calendar.timegm((year, month, day, hh, mm, ss, 0, 0, 0))
        except (ValueError, OverflowError):
            return None
        return (base - off * 60) * 1000

    m = _ISO_RE.match(s)
    if m:
        year = int(m.group(1))
        month = int(m.group(2))
        day = int(m.group(3))
        hh = int(m.group(4)) if m.group(4) else 0
        mm = int(m.group(5)) if m.group(5) else 0
        ss = int(m.group(6)) if m.group(6) else 0
        frac = m.group(7) or ""
        frac_ms = int((frac + "000")[:3]) if frac else 0
        off = _zone_offset_minutes(m.group(8)) if m.group(8) else 0
        if off is None:
            return None
        try:
            base = calendar.timegm((year, month, day, hh, mm, ss, 0, 0, 0))
        except (ValueError, OverflowError):
            return None
        return (base - off * 60) * 1000 + frac_ms

    return None


def parse_duration_to_sec(value: str | None) -> int | None:
    """Duration grammar: HH:MM:SS | MM:SS | bare seconds (float -> round) | ISO-8601 PT1H2M30S."""
    if value is None:
        return None
    s = str(value).strip()
    if not s:
        return None

    if s[0] in "Pp":
        m = _ISO_DURATION_RE.match(s)
        if not m:
            return None
        days = int(m.group(1)) if m.group(1) else 0
        hours = int(m.group(2)) if m.group(2) else 0
        mins = int(m.group(3)) if m.group(3) else 0
        secs = float(m.group(4)) if m.group(4) else 0.0
        return round_half_up(days * 86400 + hours * 3600 + mins * 60 + secs)

    if ":" in s:
        parts = s.split(":")
        if len(parts) not in (2, 3):
            return None
        try:
            nums = [float(p) for p in parts]
        except ValueError:
            return None
        if any(n < 0 for n in nums):
            return None
        if len(nums) == 3:
            total = nums[0] * 3600 + nums[1] * 60 + nums[2]
        else:
            total = nums[0] * 60 + nums[1]
        return round_half_up(total)

    try:
        v = float(s)
    except ValueError:
        return None
    if v < 0:
        return None
    return round_half_up(v)


# ---------------------------------------------------------------------------
# XML helpers (namespace-agnostic local-name matching)
# ---------------------------------------------------------------------------

_BARE_AMP_RE = re.compile(r"&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)")


def _lenient_xml(xml_text: str) -> str:
    """Escape bare ampersands so lenient feeds (unescaped & in titles) still parse.
    Mirrored in JS."""
    return _BARE_AMP_RE.sub("&amp;", xml_text)


def _local(tag: str) -> str:
    if "}" in tag:
        tag = tag.rsplit("}", 1)[-1]
    if ":" in tag:
        tag = tag.rsplit(":", 1)[-1]
    return tag


def _children(elem, name: str):
    return [c for c in list(elem) if _local(c.tag) == name]


def _child(elem, name: str):
    for c in list(elem):
        if _local(c.tag) == name:
            return c
    return None


def _text(elem) -> str:
    if elem is None:
        return ""
    return (elem.text or "").strip()


def _attr(elem, name: str):
    if elem is None:
        return None
    for k, v in elem.attrib.items():
        if _local(k) == name:
            return v
    return None


def _int_or_none(s: str | None) -> int | None:
    if s is None:
        return None
    try:
        return int(str(s).strip())
    except ValueError:
        try:
            return int(float(str(s).strip()))
        except ValueError:
            return None


_LICENSE_MARKERS = (
    "creativecommons", "cc0", "cc-by", "cc by", "public domain", "public-domain",
)


def detect_license(*candidates: str | None) -> str:
    """Scan license-ish fields for CC / public-domain markers -> "open" | "unknown"."""
    for c in candidates:
        if not c:
            continue
        low = str(c).lower()
        for marker in _LICENSE_MARKERS:
            if marker in low:
                return "open"
    return "unknown"


def _parse_explicit(s: str | None) -> bool | None:
    if s is None:
        return None
    v = str(s).strip().lower()
    if v in ("yes", "true", "1"):
        return True
    if v in ("no", "false", "0", "clean"):
        return False
    return None


def _sort_episodes(episodes: list[dict]) -> list[dict]:
    """pubDate desc, stable; undated keep document order after dated ones."""
    indexed = list(enumerate(episodes))

    def key(pair):
        idx, ep = pair
        pub = ep["pubDateMs"]
        # dated first (0), undated last (1); dated by pub desc; ties by doc index
        return (0 if pub is not None else 1, -(pub if pub is not None else 0), idx)

    indexed.sort(key=key)
    return [ep for _, ep in indexed]


def parse_feed(xml_text: str) -> dict:
    """Parse RSS 2.0 or Atom 1.0 XML into the canonical feed shape."""
    if xml_text is None:
        raise ValueError("empty feed")
    cleaned = _lenient_xml(str(xml_text))
    try:
        root = ET.fromstring(cleaned)
    except ET.ParseError as e:
        raise ValueError(f"invalid feed XML: {e}") from e

    root_name = _local(root.tag)
    if root_name == "rss":
        return _parse_rss(root)
    if root_name == "feed":
        return _parse_atom(root)
    raise ValueError(f"unsupported feed root: {root_name}")


def _parse_rss(rss) -> dict:
    channel = _child(rss, "channel")
    if channel is None:
        raise ValueError("RSS without channel")

    image = _child(channel, "image")
    image_url = _text(_child(image, "url")) if image is not None else ""
    itunes_image = _attr(_child(channel, "image"), "href") or ""
    artwork = itunes_image or image_url or None

    categories = []
    for c in _children(channel, "category"):
        cat = _text(c) or _attr(c, "text") or ""
        if cat:
            categories.append(cat)

    license_value = detect_license(
        _text(_child(channel, "license")),
        _text(_child(channel, "copyright")),
    )

    episodes = []
    for item in _children(channel, "item"):
        enclosure = _child(item, "enclosure")
        enc_url = _attr(enclosure, "url") if enclosure is not None else None
        guid_text = _text(_child(item, "guid"))
        guid = guid_text or (("fnv1a:" + fnv1a32(enc_url)) if enc_url else None)
        if guid is None:
            guid = "fnv1a:" + fnv1a32(_text(_child(item, "title")))

        desc = _text(_child(item, "encoded")) or _text(_child(item, "description"))

        episodes.append(
            {
                "guid": guid,
                "title": _text(_child(item, "title")),
                "pubDateMs": parse_date_to_ms(_text(_child(item, "pubDate")) or None),
                "enclosureUrl": enc_url,
                "enclosureType": _attr(enclosure, "type") if enclosure is not None else None,
                "enclosureLength": _int_or_none(_attr(enclosure, "length")) if enclosure is not None else None,
                "durationSec": parse_duration_to_sec(_text(_child(item, "duration")) or None),
                "episodeNumber": _int_or_none(_text(_child(item, "episode")) or None),
                "explicit": _parse_explicit(_text(_child(item, "explicit")) or None),
                "description": desc,
            }
        )

    return {
        "title": _text(_child(channel, "title")),
        "link": _text(_child(channel, "link")),
        "description": _text(_child(channel, "description")),
        "artworkUrl": artwork,
        "author": _text(_child(channel, "author")) or None,
        "categories": categories,
        "language": _text(_child(channel, "language")) or None,
        "license": license_value,
        "episodes": _sort_episodes(episodes),
    }


def _parse_atom(feed) -> dict:
    alternate = None
    for link in _children(feed, "link"):
        rel = _attr(link, "rel")
        if rel in (None, "alternate"):
            alternate = _attr(link, "href")
            break

    categories = []
    for c in _children(feed, "category"):
        # Atom puts the category in the term="" attribute.
        cat = _text(c) or _attr(c, "term") or ""
        if cat:
            categories.append(cat)
    license_value = detect_license(
        _text(_child(feed, "rights")),
        _text(_child(feed, "license")),
    )

    episodes = []
    for entry in _children(feed, "entry"):
        enc_url = None
        enc_type = None
        for link in _children(entry, "link"):
            rel = _attr(link, "rel")
            typ = _attr(link, "type") or ""
            if rel == "enclosure" or (rel in (None, "alternate") and typ.startswith("audio/")):
                enc_url = _attr(link, "href")
                enc_type = typ or None
                if rel == "enclosure":
                    break
        guid_text = _text(_child(entry, "id"))
        guid = guid_text or (("fnv1a:" + fnv1a32(enc_url)) if enc_url else None)
        if guid is None:
            guid = "fnv1a:" + fnv1a32(_text(_child(entry, "title")))

        pub = _text(_child(entry, "published")) or _text(_child(entry, "updated"))
        desc = _text(_child(entry, "content")) or _text(_child(entry, "summary"))

        episodes.append(
            {
                "guid": guid,
                "title": _text(_child(entry, "title")),
                "pubDateMs": parse_date_to_ms(pub or None),
                "enclosureUrl": enc_url,
                "enclosureType": enc_type,
                "enclosureLength": None,
                "durationSec": None,
                "episodeNumber": None,
                "explicit": None,
                "description": desc,
            }
        )

    return {
        "title": _text(_child(feed, "title")),
        "link": alternate or "",
        "description": _text(_child(feed, "subtitle")),
        "artworkUrl": _text(_child(feed, "icon")) or None,
        "author": None,
        "categories": categories,
        "language": _text(_child(feed, "lang")) or None,
        "license": license_value,
        "episodes": _sort_episodes(episodes),
    }

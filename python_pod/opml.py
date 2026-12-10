"""opml.py — Section 2.4 OPML round-trip (OPML 1.0/2.0).

Python original. Bit-identical JS mirror: src/lib/engines/opml.js.
Parity is verified against python_pod/tests/golden_vectors.json.

Parse: nested <outline> folders flattened with a folder tag carried onto each
feed; feeds keyed by canonicalized xmlUrl (lowercase scheme+host, strip
trailing /, strip ?utm_* params); duplicates merged keeping the richest record.

Export: OPML 2.0, feeds grouped back under folder outlines; text/title
XML-escaped. Round-trip rule: export -> import produces an identical canonical
feed set (subscription guids preserved via <outline podwave:subId="...">).

Canonical record:
    { "xmlUrl": str, "title": str, "folder": str | None,
      "subId": str, "artworkUrl": str | None }
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET

from .feedparse import fnv1a32, _lenient_xml, _local

PODWAVE_NS = "https://pod-wave.app/opml"
PODWAVE_SUBID_ATTR = "subId"  # podwave:subId (local-name matched)


def canonicalize_url(url: str) -> str:
    """Canonicalize a feed URL: lowercase scheme+host, strip trailing /,
    strip ?utm_* params, drop fragment and default ports."""
    s = str(url or "").strip()
    if not s:
        return s
    m = re.match(r"^([A-Za-z][A-Za-z0-9+.-]*)://([^/?#]*)(.*)$", s, re.DOTALL)
    if not m:
        return s.rstrip("/")
    scheme = m.group(1).lower()
    authority = m.group(2)
    rest = m.group(3)

    # Split authority into userinfo / host / port.
    userinfo = ""
    hostport = authority
    if "@" in authority:
        userinfo, hostport = authority.rsplit("@", 1)
        userinfo += "@"
    host = hostport
    port = ""
    if hostport.startswith("["):
        end = hostport.find("]")
        if end != -1:
            host = hostport[: end + 1]
            if len(hostport) > end + 1 and hostport[end + 1] == ":":
                port = hostport[end + 2 :]
    elif ":" in hostport:
        host, port = hostport.rsplit(":", 1)
    host = host.lower()
    if (scheme == "http" and port == "80") or (scheme == "https" and port == "443"):
        port = ""
    authority_out = userinfo + host + ((":" + port) if port else "")

    # Split rest into path / query / fragment.
    fragment = ""
    if "#" in rest:
        rest, fragment = rest.split("#", 1)
    query = ""
    if "?" in rest:
        path, query = rest.split("?", 1)
    else:
        path = rest

    if query:
        pairs = []
        for part in query.split("&"):
            if not part:
                continue
            key = part.split("=", 1)[0]
            if key.lower().startswith("utm_"):
                continue
            pairs.append(part)
        query = "&".join(pairs)

    out = scheme + "://" + authority_out + path
    if query:
        out += "?" + query
    out = out.rstrip("/")
    return out


def _richness(rec: dict) -> int:
    score = 0
    for k in ("title", "artworkUrl", "folder"):
        if rec.get(k):
            score += 1
    if rec.get("subId") and rec["subId"].startswith("pw-") is False:
        score += 1  # explicit subId counts as richness
    return score


def _merge_records(a: dict, b: dict) -> dict:
    """Merge duplicates keeping the richest record (fill empties from the other)."""
    if _richness(b) > _richness(a):
        base, other = b, a
    else:
        base, other = a, b
    out = dict(base)
    for k in ("title", "artworkUrl", "folder"):
        if not out.get(k) and other.get(k):
            out[k] = other[k]
    # Prefer an explicit (non-generated) subId.
    if out.get("subId", "").startswith("pw-") and not other.get("subId", "").startswith("pw-"):
        out["subId"] = other["subId"]
    return out


def parse_opml(xml_text: str) -> list:
    """Parse OPML -> canonical feed list (document order, duplicates merged)."""
    if xml_text is None:
        raise ValueError("empty OPML")
    cleaned = _lenient_xml(str(xml_text))
    try:
        root = ET.fromstring(cleaned)
    except ET.ParseError as e:
        raise ValueError(f"invalid OPML: {e}") from e

    body = None
    for elem in root.iter():
        if _local(elem.tag) == "body":
            body = elem
            break
    if body is None:
        body = root

    records = []

    def walk(elem, folder):
        for child in list(elem):
            if _local(child.tag) != "outline":
                continue
            xml_url = None
            for k, v in child.attrib.items():
                if _local(k) == "xmlUrl":
                    xml_url = v
                    break
            if xml_url:
                title = ""
                artwork = None
                sub_id = None
                for k, v in child.attrib.items():
                    lk = _local(k)
                    if lk == "title" and not title:
                        title = v
                    elif lk == "text" and not title:
                        title = v
                    elif lk == "artworkUrl":
                        artwork = v
                    elif lk == PODWAVE_SUBID_ATTR:
                        sub_id = v
                canon = canonicalize_url(xml_url)
                records.append(
                    {
                        "xmlUrl": canon,
                        "title": title or canon,
                        "folder": folder,
                        "subId": sub_id or ("pw-" + fnv1a32(canon)),
                        "artworkUrl": artwork,
                    }
                )
            else:
                # Folder outline: recurse with its title/text as the folder tag.
                folder_name = None
                for k, v in child.attrib.items():
                    if _local(k) in ("title", "text"):
                        folder_name = v
                        break
                walk(child, folder_name if folder_name else folder)

    walk(body, None)

    # Merge duplicates by canonical xmlUrl, keeping richest; preserve first-seen order.
    order = []
    by_url = {}
    for rec in records:
        if rec["xmlUrl"] in by_url:
            by_url[rec["xmlUrl"]] = _merge_records(by_url[rec["xmlUrl"]], rec)
        else:
            by_url[rec["xmlUrl"]] = rec
            order.append(rec["xmlUrl"])
    return [by_url[u] for u in order]


def _esc(s: str) -> str:
    return (
        str(s)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )


def export_opml(feeds: list, title: str = "POD-WAVE subscriptions") -> str:
    """Export canonical feeds -> OPML 2.0 string (deterministic).

    Feeds grouped under folder outlines (first-appearance order); root feeds
    (folder=None) emitted at top level. podwave:subId preserved.
    """
    folder_feeds = {}
    for f in feeds:
        folder = f.get("folder")
        if folder:
            folder_feeds.setdefault(folder, []).append(f)

    lines = []
    lines.append('<?xml version="1.0" encoding="UTF-8"?>')
    lines.append(
        f'<opml version="2.0" xmlns:podwave="{PODWAVE_NS}">'
    )
    lines.append(f"  <head><title>{_esc(title)}</title></head>")
    lines.append("  <body>")

    def feed_line(f, indent):
        attrs = f'xmlUrl="{_esc(f["xmlUrl"])}" type="rss" title="{_esc(f["title"])}"'
        if f.get("artworkUrl"):
            attrs += f' podwave:artworkUrl="{_esc(f["artworkUrl"])}"'
        attrs += f' podwave:subId="{_esc(f["subId"])}"'
        return f"{indent}<outline {attrs}/>"

    # Emit in first-appearance order so export -> import is order-identical.
    emitted_folders = set()
    for f in feeds:
        folder = f.get("folder")
        if folder:
            if folder in emitted_folders:
                continue
            emitted_folders.add(folder)
            lines.append(f'    <outline title="{_esc(folder)}" text="{_esc(folder)}">')
            for ff in folder_feeds[folder]:
                lines.append(feed_line(ff, "      "))
            lines.append("    </outline>")
        else:
            lines.append(feed_line(f, "    "))
    lines.append("  </body>")
    lines.append("</opml>")
    return "\n".join(lines) + "\n"

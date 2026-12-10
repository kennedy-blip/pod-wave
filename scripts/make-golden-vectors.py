#!/usr/bin/env python3
"""Generate python_pod/tests/golden_vectors.json (Section 2 golden vectors).

Expected values below are hand-computed from the Section-2 spec text, NOT by
running the engines (no circularity). Only the deterministic FNV-1a guid/subId
hashes are computed here (they are pure functions of the input strings).

Re-run: python3 scripts/make-golden-vectors.py
"""

import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from python_pod.feedparse import fnv1a32  # noqa: E402


def silence_envelope():
    """280 frames @ 25 ms hop over 7000 ms. Silent frames 42-77 and 202-249.

    Raw sub-threshold runs: [1050, 1950] and [5050, 6250] (900 ms, 1200 ms).
    Post 150 ms keep-edges: [1200, 1800] and [5200, 6100] (600 ms, 900 ms).
    Time saved 1500 ms; rho = 1 - 1500/7000 = 0.785714... (~0.78);
    real 7000 ms -> effective 5500 ms.
    """
    frames = []
    for i in range(280):
        if (42 <= i <= 77) or (202 <= i <= 249):
            frames.append(-60 - (i % 7))
        else:
            frames.append(-18 - (i % 5))
    return frames


RSS_FIXTURE = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:creativeCommons="http://backend.userland.com/creativeCommons">
  <channel>
    <title>Golden Vector Podcast</title>
    <link>https://example.com/podcast</link>
    <description>A fixture feed for parity vectors.</description>
    <language>en-us</language>
    <itunes:author>Vector Author</itunes:author>
    <itunes:image href="https://example.com/cover.png"/>
    <itunes:category text="Technology"/>
    <itunes:category text="Education"/>
    <creativeCommons:license>https://creativecommons.org/publicdomain/zero/1.0/</creativeCommons:license>
    <item>
      <title>Old Episode</title>
      <guid>ep-old</guid>
      <pubDate>Mon, 06 Jan 2025 10:00:00 GMT</pubDate>
      <itunes:duration>47:05</itunes:duration>
      <itunes:episode>1</itunes:episode>
      <itunes:explicit>no</itunes:explicit>
      <description>Old episode.</description>
      <enclosure url="https://example.com/old.mp3" type="audio/mpeg" length="12345"/>
    </item>
    <item>
      <title>New Episode</title>
      <guid>ep-new</guid>
      <pubDate>Wed, 15 Jan 2025 18:30:00 +0000</pubDate>
      <itunes:duration>1:02:30</itunes:duration>
      <itunes:episode>3</itunes:episode>
      <itunes:explicit>yes</itunes:explicit>
      <description>New plain.</description>
      <content:encoded>New rich description.</content:encoded>
      <enclosure url="https://example.com/new.mp3" type="audio/mpeg" length="67890"/>
    </item>
    <item>
      <title>Mid Episode</title>
      <guid>ep-mid</guid>
      <pubDate>2025-01-10T09:15:30Z</pubDate>
      <itunes:duration>PT47M5S</itunes:duration>
      <itunes:episode>2</itunes:episode>
      <description>Mid episode.</description>
      <enclosure url="https://example.com/mid.mp3" type="audio/mpeg" length="23456"/>
    </item>
    <item>
      <title>No Guid Episode</title>
      <pubDate>Sat, 11 Jan 25 12:00:00 GMT</pubDate>
      <itunes:duration>90</itunes:duration>
      <description>No guid.</description>
      <enclosure url="https://example.com/noguid.mp3" type="audio/mpeg" length="34567"/>
    </item>
    <item>
      <title>Undated Episode</title>
      <guid>ep-undated</guid>
      <itunes:duration>3750</itunes:duration>
      <description>Undated.</description>
      <enclosure url="https://example.com/undated.mp3" type="audio/mpeg" length="45678"/>
    </item>
  </channel>
</rss>
"""

ATOM_FIXTURE = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom Vector</title>
  <subtitle>Atom fixture.</subtitle>
  <icon>https://example.com/atom-icon.png</icon>
  <link rel="alternate" href="https://example.com/atom"/>
  <rights>CC BY 4.0</rights>
  <entry>
    <id>urn:atom:1</id>
    <title>Atom One</title>
    <published>2025-01-12T08:00:00Z</published>
    <summary>First.</summary>
    <link rel="enclosure" href="https://example.com/a1.mp3" type="audio/mpeg"/>
  </entry>
  <entry>
    <id>urn:atom:2</id>
    <title>Atom Two</title>
    <updated>2025-01-14T08:00:00Z</updated>
    <content>Second rich.</content>
    <link rel="enclosure" href="https://example.com/a2.mp3" type="audio/mpeg"/>
  </entry>
</feed>
"""

LICENSE_OPEN_FIXTURE = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Open Licensed</title>
    <link>https://example.com/open</link>
    <description>Open.</description>
    <itunes:copyright>Public Domain Dedication</itunes:copyright>
    <item><title>E1</title><guid>e1</guid><enclosure url="https://example.com/e1.mp3" type="audio/mpeg" length="1"/></item>
  </channel>
</rss>
"""

LICENSE_UNKNOWN_FIXTURE = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Unknown License</title>
    <link>https://example.com/unknown</link>
    <description>Unknown.</description>
    <itunes:copyright>All rights reserved</itunes:copyright>
    <item><title>E1</title><guid>e1</guid><enclosure url="https://example.com/e1.mp3" type="audio/mpeg" length="1"/></item>
  </channel>
</rss>
"""

OPML_FIXTURE = """<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0" xmlns:podwave="https://pod-wave.app/opml">
  <head><title>Vector OPML</title></head>
  <body>
    <outline title="Tech" text="Tech">
      <outline title="Daily Tech & News" text="Daily Tech & News" xmlUrl="https://feeds.example.com/daily-tech" type="rss"/>
      <outline title="Gadget Weekly" xmlUrl="HTTPS://Feeds.Example.COM/gadget-weekly/" type="rss"/>
      <outline title="Daily Tech & News" xmlUrl="https://feeds.example.com/daily-tech?utm_source=newsletter&amp;utm_medium=email" type="rss" podwave:artworkUrl="https://example.com/daily-tech.png"/>
    </outline>
    <outline title="News" text="News">
      <outline title="World Report" xmlUrl="https://feeds.example.com/world-report" type="rss"/>
    </outline>
    <outline title="Loose Feed" xmlUrl="https://feeds.example.com/loose" type="rss"/>
  </body>
</opml>
"""

# Hand-computed epochs (verified: 2025-01-01T00:00:00Z = 1735689600).
EPOCH = {
    "old": 1736157600000,      # Mon, 06 Jan 2025 10:00:00 GMT
    "new": 1736965800000,      # Wed, 15 Jan 2025 18:30:00 +0000
    "mid": 1736500530000,      # 2025-01-10T09:15:30Z
    "noguid": 1736596800000,   # Sat, 11 Jan 25 12:00:00 GMT (2-digit year)
    "atom1": 1736668800000,    # 2025-01-12T08:00:00Z
    "atom2": 1736841600000,    # 2025-01-14T08:00:00Z
    "est": 1736175600000,      # Mon, 06 Jan 2025 10:00:00 EST (= 15:00 UTC)
    "frac": 1736157600500,     # 2025-01-06T10:00:00.500Z
}


def main():
    noguid_guid = "fnv1a:" + fnv1a32("https://example.com/noguid.mp3")

    def sub(url):
        return "pw-" + fnv1a32(url)

    vectors = {
        "meta": {
            "spec": "POD-WAVE Section 2 golden vectors",
            "note": "Expected values hand-computed from the spec. Both engines "
                    "(python_pod/*.py and src/lib/engines/*.js) must match exactly "
                    "(floats within stated tolerances).",
        },
        "feedparse": {
            "duration_vector": {
                "input": ["1:02:30", "47:05", "3750", "PT47M5S", "PT1H2M30S",
                          "1:30", "2:00:00", "45.6", "abc", ""],
                "expected": [3750, 2825, 3750, 2825, 3750, 90, 7200, 46, None, None],
            },
            "date_vector": {
                "input": [
                    "Mon, 06 Jan 2025 10:00:00 GMT",
                    "Mon, 06 Jan 25 10:00:00 GMT",
                    "Mon, 06 Jan 2025 10:00:00 EST",
                    "Mon, 06 Jan 2025 15:30:00 +0530",
                    "2025-01-06T10:00:00Z",
                    "2025-01-06T10:00:00.500Z",
                    "2025-01-06T12:00:00+02:00",
                    "garbage",
                ],
                "expected": [
                    EPOCH["old"], EPOCH["old"], EPOCH["est"], EPOCH["old"],
                    EPOCH["old"], EPOCH["frac"], EPOCH["old"], None,
                ],
            },
            "rss_fixture": {
                "xml": RSS_FIXTURE,
                "expected": {
                    "title": "Golden Vector Podcast",
                    "link": "https://example.com/podcast",
                    "description": "A fixture feed for parity vectors.",
                    "artworkUrl": "https://example.com/cover.png",
                    "author": "Vector Author",
                    "categories": ["Technology", "Education"],
                    "language": "en-us",
                    "license": "open",
                    "episodes": [
                        {"guid": "ep-new", "title": "New Episode", "pubDateMs": EPOCH["new"],
                         "enclosureUrl": "https://example.com/new.mp3", "enclosureType": "audio/mpeg",
                         "enclosureLength": 67890, "durationSec": 3750, "episodeNumber": 3,
                         "explicit": True, "description": "New rich description."},
                        {"guid": noguid_guid, "title": "No Guid Episode", "pubDateMs": EPOCH["noguid"],
                         "enclosureUrl": "https://example.com/noguid.mp3", "enclosureType": "audio/mpeg",
                         "enclosureLength": 34567, "durationSec": 90, "episodeNumber": None,
                         "explicit": None, "description": "No guid."},
                        {"guid": "ep-mid", "title": "Mid Episode", "pubDateMs": EPOCH["mid"],
                         "enclosureUrl": "https://example.com/mid.mp3", "enclosureType": "audio/mpeg",
                         "enclosureLength": 23456, "durationSec": 2825, "episodeNumber": 2,
                         "explicit": None, "description": "Mid episode."},
                        {"guid": "ep-old", "title": "Old Episode", "pubDateMs": EPOCH["old"],
                         "enclosureUrl": "https://example.com/old.mp3", "enclosureType": "audio/mpeg",
                         "enclosureLength": 12345, "durationSec": 2825, "episodeNumber": 1,
                         "explicit": False, "description": "Old episode."},
                        {"guid": "ep-undated", "title": "Undated Episode", "pubDateMs": None,
                         "enclosureUrl": "https://example.com/undated.mp3", "enclosureType": "audio/mpeg",
                         "enclosureLength": 45678, "durationSec": 3750, "episodeNumber": None,
                         "explicit": None, "description": "Undated."},
                    ],
                },
            },
            "atom_fixture": {
                "xml": ATOM_FIXTURE,
                "expected": {
                    "title": "Atom Vector",
                    "link": "https://example.com/atom",
                    "description": "Atom fixture.",
                    "artworkUrl": "https://example.com/atom-icon.png",
                    "author": None,
                    "categories": [],
                    "language": None,
                    "license": "open",
                    "episodes": [
                        {"guid": "urn:atom:2", "title": "Atom Two", "pubDateMs": EPOCH["atom2"],
                         "enclosureUrl": "https://example.com/a2.mp3", "enclosureType": "audio/mpeg",
                         "enclosureLength": None, "durationSec": None, "episodeNumber": None,
                         "explicit": None, "description": "Second rich."},
                        {"guid": "urn:atom:1", "title": "Atom One", "pubDateMs": EPOCH["atom1"],
                         "enclosureUrl": "https://example.com/a1.mp3", "enclosureType": "audio/mpeg",
                         "enclosureLength": None, "durationSec": None, "episodeNumber": None,
                         "explicit": None, "description": "First."},
                    ],
                },
            },
            "license_fixtures": {
                "open_xml": LICENSE_OPEN_FIXTURE,
                "unknown_xml": LICENSE_UNKNOWN_FIXTURE,
                "expected_open": "open",
                "expected_unknown": "unknown",
            },
        },
        "silence": {
            "envelope_db": silence_envelope(),
            "duration_ms": 7000,
            "expected": {
                "regions": [[1200, 1800], [5200, 6100]],
                "rho": 0.7857142857142857,
                "rho_spec": 0.78,
                "rho_tolerance": 0.01,
                "timeSavedMs": 1500,
                "thresholdDb": -45,
                "real_points": [0, 1000, 1200, 1500, 1800, 3000, 5200, 5500, 6100, 7000],
                "effective_points": [0, 1000, 1200, 1200, 1200, 2400, 4600, 4600, 4600, 5500],
                "effective_to_real_points": [[0, 0], [1000, 1000], [2400, 3000], [4600, 6100], [5500, 7000]],
            },
        },
        "smartspeed": {
            "target_vector": {
                "pref": 1.30, "rho_base": 0.85, "rho_ep": 0.91,
                "expected_target_raw": 1.339, "tolerance": 0.000001,
            },
            "trajectory_vector": {
                "pref": 1.30, "rho_base": 0.85, "start_rate": 1.30,
                "rho_ep_sequence": [0.91, 0.94, 0.97],
                "decide_times_s": [60, 120, 180],
                "expected_rates": [1.35, 1.35, 1.40],
                "expected_max_rate": 1.40,
            },
            "step_cap_vector": {
                "pref": 2.50, "rho_base": 0.85, "rho_ep": 0.99, "start_rate": 2.50,
                "decide_times_s": [60, 120],
                "expected_rates": [2.60, 2.70],
            },
            "inaction_vector": {
                "pref": 1.30, "rho_base": 0.85, "rho_ep": 0.86, "start_rate": 1.30,
                "decide_times_s": [60, 120, 180],
                "expected_rates": [1.30, 1.30, 1.30],
                "expected_changed": [False, False, False],
            },
            "manual_override_vector": {
                "pref": 1.30, "rho_base": 0.85, "rho_ep": 0.91, "start_rate": 1.30,
                "first_decide_s": 60,
                "expected_first_rate": 1.35,
                "manual_change_s": 120,
                "manual_rate": 1.00,
                "frozen_decide_times_s": [150, 180, 300],
                "expected_frozen_rate": 1.00,
            },
            "pref_learning_vector": {
                "start_pref": 1.0, "alpha": 0.3,
                "manual_choices": [1.5, 1.5, 1.5],
                "expected_prefs": [1.15, 1.255, 1.3285],
                "tolerance": 0.000000001,
            },
            "rho_base_vector": {
                "ratios": [0.80, 0.90, 0.85],
                "expected": 0.85,
                "empty_expected": 0.85,
                "window_ratios": [0.5, 0.5] + [0.9] * 10,
                "window_expected": 0.9,
            },
            "explanation_vector": {
                "rate": 1.35, "pref": 1.30, "rho_ep": 0.91, "rho_base": 0.85,
                "expected": "1.35\u00d7 \u2014 your show pref 1.3\u00d7 \u00b7 this episode is denser than usual (\u03c1 0.91 vs 0.85)",
            },
        },
        "opml": {
            "fixture_xml": OPML_FIXTURE,
            "expected_canonical": [
                {"xmlUrl": "https://feeds.example.com/daily-tech", "title": "Daily Tech & News",
                 "folder": "Tech", "subId": sub("https://feeds.example.com/daily-tech"),
                 "artworkUrl": "https://example.com/daily-tech.png"},
                {"xmlUrl": "https://feeds.example.com/gadget-weekly", "title": "Gadget Weekly",
                 "folder": "Tech", "subId": sub("https://feeds.example.com/gadget-weekly"),
                 "artworkUrl": None},
                {"xmlUrl": "https://feeds.example.com/world-report", "title": "World Report",
                 "folder": "News", "subId": sub("https://feeds.example.com/world-report"),
                 "artworkUrl": None},
                {"xmlUrl": "https://feeds.example.com/loose", "title": "Loose Feed",
                 "folder": None, "subId": sub("https://feeds.example.com/loose"),
                 "artworkUrl": None},
            ],
        },
    }

    out = os.path.join(os.path.dirname(__file__), "..", "python_pod", "tests", "golden_vectors.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(vectors, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()

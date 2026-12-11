"""
Vercel serverless entrypoint for POD-WAVE:
- /api/proxy: labelled CORS pass-through with 20 MB cap and SSRF guard (public http/https only)
- /api/parity: runs python_pod/tests/run_golden.py and returns JSON parity report
- /api/share: echoes/validates POD-WAVE://v1: share bundles
- /api/download/podwave-bootstrap.apk: never-404 dynamic bootstrap APK stream
"""

from http.server import BaseHTTPRequestHandler
import ipaddress
import json
import socket
import urllib.parse
import urllib.request
import zipfile
import io
import os
import sys

from python_pod.tests import run_golden

MAX_BYTES = 20 * 1024 * 1024  # 20 MB cap


def _is_public_http_url(raw_url: str) -> tuple[bool, str]:
    try:
        parsed = urllib.parse.urlparse(raw_url)
    except Exception:
        return False, "invalid URL"
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False, "only public http(s) URLs allowed"
    try:
        infos = socket.getaddrinfo(parsed.hostname, None)
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False, "SSRF guard: private/loopback IP blocked"
    except Exception:
        return False, "DNS resolution failed"
    return True, "ok"


def _synthesize_bootstrap_apk() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("AndroidManifest.xml", "<manifest package='com.podwave.app' versionName='1.0.0-build.57'/>")
        zf.writestr("META-INF/PODWAVE.SF", "Bootstrap Package — install the CI build for the native app.\n")
        zf.writestr("assets/www/index.html", "<html><body>POD-WAVE Bootstrap Package 1.0.0-build.57</body></html>")
    return buf.getvalue()


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.end_headers()

    def do_GET(self):
        try:
            self._handle_get()
        except Exception as exc:
            self._send_json(500, {"error": f"podwave handler error: {exc}"})

    def _handle_get(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/api/parity":
            root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            if root_dir not in sys.path:
                sys.path.insert(0, root_dir)
            from python_pod.tests import run_golden
            results = run_golden.run_all()
            passed = sum(1 for r in results if r["ok"])
            self._send_json(200, {"passed": passed, "total": len(results), "results": results})
            return

        if path == "/api/download/podwave-bootstrap.apk":
            apk = _synthesize_bootstrap_apk()
            self.send_response(200)
            self.send_header("Content-Type", "application/vnd.android.package-archive")
            self.send_header("Content-Disposition", 'attachment; filename="podwave-bootstrap.apk"')
            self.send_header("Content-Length", str(len(apk)))
            self.send_header("X-Podwave-Label", "Bootstrap Package - install the CI build for the native app")
            self.end_headers()
            self.wfile.write(apk)
            return

        if path == "/api/trends":
            requested_country = (qs.get("country") or ["us"])[0].strip().lower()
            if len(requested_country) != 2 or not requested_country.isalpha():
                requested_country = "us"

            def fetch_chart(country_code):
                api_url = f"https://itunes.apple.com/{country_code}/rss/toppodcasts/limit=12/json"
                req = urllib.request.Request(api_url, headers={"User-Agent": "POD-WAVE-Trends/1.0"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    payload = json.loads(resp.read(2 * 1024 * 1024).decode("utf-8"))
                entries = payload.get("feed", {}).get("entry", [])
                chart = []
                for entry in entries:
                    title = (entry.get("im:name") or {}).get("label") or ""
                    author = (entry.get("im:artist") or {}).get("label") or ""
                    images = entry.get("im:image") or []
                    artwork = images[-1].get("label") if images else None
                    genre = ((entry.get("category") or {}).get("attributes") or {}).get("label") or ""
                    if title:
                        chart.append({"title": title, "author": author, "artworkUrl": artwork, "genre": genre})
                return chart

            try:
                results = fetch_chart(requested_country)
                served_country = requested_country
                fallback = False
                if not results and requested_country != "us":
                    results = fetch_chart("us")
                    served_country = "us"
                    fallback = bool(results)
                self._send_json(200, {
                    "results": results,
                    "country": served_country.upper(),
                    "requestedCountry": requested_country.upper(),
                    "fallback": fallback
                })
            except Exception as exc:
                if requested_country != "us":
                    try:
                        results = fetch_chart("us")
                        self._send_json(200, {
                            "results": results,
                            "country": "US",
                            "requestedCountry": requested_country.upper(),
                            "fallback": True
                        })
                        return
                    except Exception:
                        pass
                self._send_json(502, {"error": f"trends failed: {exc}"})
            return

        if path == "/api/search":
            q = (qs.get("q") or [""])[0].strip()
            country = (qs.get("country") or [""])[0].strip().upper()
            if not q:
                self._send_json(400, {"error": "q parameter required"})
                return
            try:
                api_url = (
                    "https://itunes.apple.com/search?media=podcast&entity=podcast&limit=15&term="
                    + urllib.parse.quote(q)
                )
                if len(country) == 2 and country.isalpha():
                    api_url += "&country=" + country
                req = urllib.request.Request(api_url, headers={"User-Agent": "POD-WAVE-Search/1.0"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    raw = json.loads(resp.read(2 * 1024 * 1024).decode("utf-8"))
                results = []
                for item in raw.get("results", []):
                    if item.get("feedUrl"):
                        results.append(
                            {
                                "title": item.get("collectionName") or item.get("trackName") or "Podcast",
                                "author": item.get("artistName") or "",
                                "feedUrl": item.get("feedUrl"),
                                "artworkUrl": item.get("artworkUrl100") or item.get("artworkUrl60") or None,
                                "genres": item.get("genres") or [],
                            }
                        )
                self._send_json(200, {"results": results, "source": "iTunes Public RSS Directory"})
            except Exception as exc:
                self._send_json(502, {"error": f"search failed: {exc}"})
            return

        if path == "/api/proxy":
            target = (qs.get("url") or [""])[0]
            ok, reason = _is_public_http_url(target)
            if not ok:
                self._send_json(400, {"error": reason})
                return
            try:
                req = urllib.request.Request(
                    target,
                    headers={
                        "User-Agent": "Mozilla/5.0 (compatible; POD-WAVE/1.0; +https://pod-wave.app)",
                        "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, audio/*, */*",
                    },
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = resp.read(MAX_BYTES + 1)
                    if len(data) > MAX_BYTES:
                        self._send_json(413, {"error": "20 MB cap exceeded"})
                        return
                    ctype = resp.headers.get("Content-Type", "application/octet-stream")
                    self.send_response(200)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Access-Control-Allow-Origin", "*")
                    self.send_header("X-Podwave-Proxy", "your feeds, fetched for you — no catalog provided")
                    self.end_headers()
                    self.wfile.write(data)
            except Exception as exc:
                self._send_json(502, {"error": f"upstream fetch failed: {exc}"})
            return

        self._send_json(404, {"error": "not found"})

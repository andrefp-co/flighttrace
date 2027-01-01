#!/usr/bin/env python3
"""Check the public SWORT deployment against a locally built FlightTrace site.

    python release114/test-production.py /path/to/live
    python release114/test-production.py /path/to/live --group data

Requires Python 3.9+ and curl. Six or fewer public HTTPS GETs per invocation. No credentials, redirects, cache
busting, local writes or project mutations. Asset queries are read verbatim
from the selected build's HTML. JSON goes to stdout. A zero exit code means
each response matched its exact local bytes and www returned a permanent
redirect to the apex host. A mismatch alone does not identify its cause.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urljoin, urlsplit

APEX = "https://swort.org/"
WWW = "https://www.swort.org/"
# (URL route, local file, local HTML controlling any asset query string)
GROUPS = {
    "survey": [
        ("/survey", "survey.html", None),
        ("/survey-ui-928.js","survey-ui-928.js","survey.html"),
        ("/height-sensors.js","height-sensors.js","survey.html"),
        ("/sensor-mask.js","sensor-mask.js","survey.html"),
    ],
    "workshop": [
        ("/studio", "studio.html", None),
        ("/mason", "mason.html", None),
        ("/mason.js", "mason.js", "mason.html"),
        ("/workshop114.js", "workshop114.js", "hub.html"),
    ],
    "data": [
        ("/static/v86/validate.js", "static/v86/validate.js", "validate.html"),
        ("/static/v86/analyzer.js", "static/v86/analyzer.js", "analyzer.html"),
        ("/static/v86/validation.js", "static/v86/validation.js", "validation.html"),
        ("/engine.js", "engine.js", None),
    ],
    "engineering": [
        ("/ui114.js", "ui114.js", "studio.html"),
        ("/checks114.js", "checks114.js", "studio.html"),
        ("/drag-area.js", "drag-area.js", "studio.html"),
        ("/xr/r23/physics114.js", "xr/r23/physics114.js", None),
    ],
}


class AssetParser(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.url = None

    def handle_starttag(self, name, attrs):
        if name != "script":
            return
        asset = urljoin(APEX, dict(attrs).get("src") or "")
        parts = urlsplit(asset)
        if (asset.startswith(APEX) and parts.path == self.path and not parts.fragment
                and (not parts.query or re.fullmatch(r"v=[0-9.]+", parts.query))):
            self.url = asset


def manifest(root, group):
    entries = [{"url": WWW, "expected_location": APEX, "allowed_status": [301, 308]}]
    for route, rel, owner in [("/", "hub.html", None), *GROUPS[group]]:
        path = root / rel
        if not path.is_file():
            raise ValueError(f"The build lacks {rel}")
        target = urljoin(APEX, route)
        if owner:
            parser = AssetParser(route)
            parser.feed((root / owner).read_text(encoding="utf-8"))
            if not parser.url:
                raise ValueError(f"Expected {route} in {owner}")
            target = parser.url
        data = path.read_bytes()
        entries.append({"url": target, "local_path": rel, "expected_sha256": sha256(data).hexdigest(),
                        "expected_bytes": len(data)})
    return entries


def check(item):
    found = {**item, "pass": False}
    try:
        # Disable user curl config and keep redirects visible. No -k, cookies, or auth.
        response = subprocess.run([
            "curl", "--disable", "--silent", "--show-error", "--max-time", "25",
            "--proto", "=https", "--max-filesize", str(8 * 1024 * 1024),
            "--write-out", "\n%{http_code}\n%{content_type}\n%{redirect_url}", item["url"]
        ], capture_output=True, timeout=30)
        if response.returncode:
            found.update(outcome="transport_error",
                         error=response.stderr.decode("utf-8", "replace").strip()[:180])
            return found
        data, status, content_type, redirect = response.stdout.rsplit(b"\n", 3)
        code = int(status)
        found["status"] = code
        if redirect:
            found["location"] = redirect.decode("utf-8", "replace")
        if item["url"] == WWW:
            found["pass"] = (code in item["allowed_status"]
                             and found.get("location") in {APEX, APEX.rstrip("/")})
            found["outcome"] = "canonical_redirect" if found["pass"] else "redirect_unverified"
            return found
        if code != 200:
            found["outcome"] = "http_error" if code >= 400 else "unexpected_response"
            return found
        found.update(observed_bytes=len(data), observed_sha256=sha256(data).hexdigest(),
                     mime=content_type.decode("utf-8", "replace").split(";")[0])
        if found["mime"] == "text/html":
            title = re.search(rb"(?is)<title>([^<]{1,160})</title>", data)
            if title:
                found["observed_title"] = title[1].decode("utf-8", "replace")
        found["pass"] = found["observed_sha256"] == item["expected_sha256"]
        found["outcome"] = "exact_match" if found["pass"] else "different_bytes"
    except (OSError, subprocess.TimeoutExpired, ValueError) as exc:
        found.update(outcome="transport_error", error=str(exc)[:180])
    return found


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("site", type=Path)
    args.add_argument("--group", choices=GROUPS, default="workshop")
    options = args.parse_args()
    try:
        entries = manifest(options.site, options.group)
    except (ValueError, OSError) as exc:
        args.error(str(exc))
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(check, entries))
    count = sum(item["pass"] for item in results)
    report = {
        "schema": "swort-production-smoke/1", "group": options.group,
        "observed_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "method": "Public HTTPS GET, no redirects followed. SHA-256 covers unmodified response bytes.",
        "total": len(results), "passed": count, "all_passed": count == len(results),
        "checks": results,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["all_passed"] else 1


if __name__ == "__main__":
    sys.exit(main())

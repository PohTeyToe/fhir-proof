"""Independent R4 search doubles. Only serve synthetic GETs on loopback."""
import hashlib
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).parent
BLUEPRINTS = json.loads((ROOT / "blueprints.json").read_text())
KEY = json.loads((ROOT / "key.json").read_text())


def records(kind, planted):
    cases = KEY[kind] + [None, None]
    rows = []
    for i, case in enumerate(cases):
        identifier = hashlib.sha256(f"{kind}/{i}".encode()).hexdigest()[:10]
        row = {"resourceType": kind, "id": identifier, **BLUEPRINTS[kind]}
        if planted and case:
            for field, value in case[2].items():
                if value is None:
                    del row[field]
                else:
                    row[field] = value
        rows.append((row, case))
    return sorted(rows, key=lambda item: item[0]["id"])


def metadata(base):
    return {
        "resourceType": "CapabilityStatement", "status": "active", "kind": "instance",
        "date": "2025-03-01", "fhirVersion": "4.0.1", "format": ["json"],
        "implementation": {"description": "Synthetic search service", "url": base},
        "rest": [{"mode": "server", "resource": [
            {"type": name, "interaction": [{"code": "search-type"}]}
            for name in BLUEPRINTS
        ]}]
    }


class Search(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        base = "http://127.0.0.1:" + str(self.server.server_port)
        kind = url.path.removeprefix("/")
        if kind == "metadata":
            response = metadata(base)
        elif kind in BLUEPRINTS:
            rows = records(kind, self.server.planted)
            limit = int(parse_qs(url.query).get("_count", ["10"])[0])
            response = {
                "resourceType": "Bundle", "type": "searchset", "total": len(rows),
                "link": [{"relation": "self", "url": base + self.path}],
                "entry": [{"fullUrl": f"{base}/{kind}/{row['id']}", "resource": row,
                           "search": {"mode": "match"}} for row, _ in rows[:limit]]
            }
        else:
            return self.send_error(404)
        data = json.dumps(response, separators=(",", ":")).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/fhir+json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def server(planted):
    instance = ThreadingHTTPServer(("127.0.0.1", 0), Search)
    instance.planted = planted
    return instance

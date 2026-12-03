"""Localhost-only receiver: saves a POST body captured in the browser pane (DevPermit CSV export) to raw/devpermit-app."""
import hashlib, http.server, json, os, sys
from datetime import datetime, timezone
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "raw", "devpermit-app")
class H(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "https://apps.dentoncounty.gov")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "content-type, x-name")
        self.send_header("Access-Control-Allow-Private-Network", "true")
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0)); b = self.rfile.read(n)
        name = os.path.basename(self.headers.get("x-name") or "export.bin")
        p = os.path.join(OUT, name); open(p, "wb").write(b)
        m = {"file": name, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(),
             "receivedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
        open(os.path.join(OUT, "received.jsonl"), "a").write(json.dumps(m) + "\n")
        self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(json.dumps(m).encode())
os.makedirs(OUT, exist_ok=True)
http.server.HTTPServer(("127.0.0.1", 8765), H).serve_forever()

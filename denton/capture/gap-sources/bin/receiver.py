# Local-only sink: browser-pane harvest pages POST JSON pages here; each is saved as one file.
import http.server, json, os, re, sys
ROOT = os.path.expanduser("~/oracle-jobs/tx-denton/permit-portals/gap-sources")
ALLOWED = {"https://www.mgoconnect.org", "https://trakit.plano.gov"}
RELAY = b"""<!doctype html><title>harvest relay</title><pre id=l>relay ready</pre><script>
const OK=new Set(["https://www.mgoconnect.org","https://trakit.plano.gov"]);let n=0;
addEventListener("message",async e=>{if(!OK.has(e.origin))return;const {id,dir,name,body}=e.data||{};
 try{const r=await fetch("/save/"+dir+"/"+name,{method:"POST",headers:{"Content-Type":"application/json","X-Relay":"1"},body});
  e.source.postMessage({id,ok:r.ok,st:r.status},e.origin);n++;document.getElementById("l").textContent="saved "+n+" last "+name}
 catch(err){e.source.postMessage({id,ok:false,err:String(err)},e.origin)}});
if(opener)opener.postMessage({relayReady:true},"*");</script>"""
class H(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        o = self.headers.get("Origin", "")
        if o in ALLOWED:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_GET(self):
        if self.path != "/relay":
            self.send_response(404); self.end_headers(); return
        self.send_response(200); self.send_header("Content-Type","text/html"); self.end_headers(); self.wfile.write(RELAY)
    def do_POST(self):
        m = re.fullmatch(r"/save/(mgo-connect|plano-etrakit)/([A-Za-z0-9._-]{1,120})", self.path)
        if not m or (self.headers.get("Origin", "") not in ALLOWED and self.headers.get("X-Relay") != "1"):
            self.send_response(403); self.end_headers(); return
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        p = os.path.join(ROOT, m.group(1), "raw", m.group(2))
        with open(p + ".tmp", "wb") as f: f.write(body)
        os.replace(p + ".tmp", p)
        self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(b"ok")
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 8765), H).serve_forever()

"""Minimal, polite anonymous client for the MyGov public portal (public.mygov.us).

Endpoints (observed 2026-11-28, all anonymous, PHPSESSID cookie only):
  GET  /<slug>/lookup                         -> bootstraps the session to the tenant
  POST /<slug>/getLookupResults               address_search=<text>  (>2 chars)
       -> [{"address": "...", "location_id": N}]
  POST /oac/home/getLocationModules           location_id=N
       -> [{"name": "Permits", "module": "pi", "total_projects": k}, ...]
  POST /oac/home/getLocationModuleProjects    location_id=N&module=pi
       -> {"projects": [{id, code_id, title, status, description, date_completed, ...}]}
  POST /oac/home/getModuleProjectDetails      id=<project id>&module=pi&location_id=N
       -> project + audits[] (+ jobs[]/project_details[] when the tenant exposes them)
  GET  /<slug>/templates?module=reports       -> public pre-generated report list
  GET  /<slug>/downloadReport?moduleName=pi&id=<template id> -> xlsx/pdf snapshot

The /oac/home/* endpoints are tenant-scoped by the session cookie set by /<slug>/lookup,
so one session must be used per tenant.

Stdlib only. Run with python3 -I. No credentials, no CAPTCHA handling.
"""
import http.cookiejar
import json
import time
import urllib.parse
import urllib.request

BASE = "https://public.mygov.us"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"


class MyGov:
    def __init__(self, slug, min_interval=1.1, timeout=30):
        self.slug = slug
        self.min_interval = min_interval
        self.timeout = timeout
        self._last = 0.0
        self.calls = []  # (endpoint, seconds, bytes, status)
        cj = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
        self.bootstrap()

    def _wait(self):
        d = time.time() - self._last
        if d < self.min_interval:
            time.sleep(self.min_interval - d)

    def _req(self, path, data=None, label=None, retries=3):
        url = BASE + path
        body = urllib.parse.urlencode(data).encode() if data is not None else None
        hdr = {"User-Agent": UA}
        if data is not None:
            hdr["X-Requested-With"] = "XMLHttpRequest"
            hdr["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
        for attempt in range(retries):
            self._wait()
            t0 = time.time()
            try:
                with self.opener.open(urllib.request.Request(url, body, hdr), timeout=self.timeout) as r:
                    raw = r.read()
                    status = r.status
            except Exception as e:  # transient: back off and retry
                self._last = time.time()
                self.calls.append((label or path, time.time() - t0, 0, "ERR:" + type(e).__name__))
                time.sleep(2 * (attempt + 1))
                continue
            self._last = time.time()
            self.calls.append((label or path, self._last - t0, len(raw), status))
            return raw
        raise RuntimeError("failed after retries: " + path)

    def bootstrap(self):
        self._req(f"/{self.slug}/lookup", label="bootstrap")

    def search(self, text):
        raw = self._req(f"/{self.slug}/getLookupResults", {"address_search": text}, "search")
        try:
            return json.loads(raw or b"[]")
        except ValueError:
            return []

    def modules(self, location_id):
        return json.loads(self._req("/oac/home/getLocationModules", {"location_id": location_id}, "modules") or b"[]")

    def projects(self, location_id, module="pi"):
        raw = self._req("/oac/home/getLocationModuleProjects",
                        {"location_id": location_id, "module": module}, "projects")
        return (json.loads(raw or b"{}") or {}).get("projects", [])

    def details(self, project_id, location_id, module="pi"):
        raw = self._req("/oac/home/getModuleProjectDetails",
                        {"id": project_id, "module": module, "location_id": location_id}, "details")
        return json.loads(raw or b"{}")

    def page(self, path):
        return self._req(f"/{self.slug}/{path}", label="page").decode("utf-8", "replace")

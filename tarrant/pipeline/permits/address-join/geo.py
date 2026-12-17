"""Small geometry helpers for the permit joins (no third-party packages).

lcc_inverse(x, y, zone): projected feet -> (lon, lat) for a Lambert Conformal Conic state-plane zone
on GRS80 (NAD83), Snyder (1987) eq. 15-xx. Zones: 'TX_SC' = NAD83 Texas South Central, US survey feet
(EPSG:2278); 'TX_NC' = NAD83 Texas North Central, US survey feet (EPSG:2276). NAD83 is taken as
WGS84 (differences around 1 m, far below a parcel).

ParcelIndex: grid index of polygons (lists of rings of [lon, lat]); contains(lon, lat) -> ids.
"""
import math

A = 6378137.0; F = 1 / 298.257222101; E = math.sqrt(2 * F - F * F); FT = 1200 / 3937
ZONES = {
    'TX_SC': dict(lat1=30 + 17 / 60, lat2=28 + 23 / 60, lat0=27 + 50 / 60, lon0=-99.0, fe=600000.0, fn=4000000.0),
    'TX_NC': dict(lat1=33 + 58 / 60, lat2=32 + 8 / 60, lat0=31 + 40 / 60, lon0=-98.5, fe=600000.0, fn=2000000.0),
}

def _m(phi): return math.cos(phi) / math.sqrt(1 - (E * math.sin(phi)) ** 2)
def _t(phi): return math.tan(math.pi / 4 - phi / 2) / ((1 - E * math.sin(phi)) / (1 + E * math.sin(phi))) ** (E / 2)

def lcc_inverse(x_ft, y_ft, zone):
    z = ZONES[zone]
    p1, p2, p0 = map(math.radians, (z['lat1'], z['lat2'], z['lat0']))
    n = (math.log(_m(p1)) - math.log(_m(p2))) / (math.log(_t(p1)) - math.log(_t(p2)))
    Fc = _m(p1) / (n * _t(p1) ** n)
    rho0 = A * Fc * _t(p0) ** n
    x = x_ft * FT - z['fe']; y = rho0 - (y_ft * FT - z['fn'])
    rho = math.copysign(math.hypot(x, y), n)
    theta = math.atan2(x, y)
    t = (rho / (A * Fc)) ** (1 / n)
    phi = math.pi / 2 - 2 * math.atan(t)
    for _ in range(15):
        es = E * math.sin(phi)
        phi = math.pi / 2 - 2 * math.atan(t * ((1 - es) / (1 + es)) ** (E / 2))
    return math.degrees(theta / n) + z['lon0'], math.degrees(phi)

def _inside(px, py, ring):
    c = False; j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]; xj, yj = ring[j]
        if (yi > py) != (yj > py) and px < (xj - xi) * (py - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c

class ParcelIndex:
    CELL = 0.002
    def __init__(self):
        self.grid = {}; self.polys = []
    def add(self, pid, rings):
        if not rings: return
        xs = [p[0] for r in rings for p in r]; ys = [p[1] for r in rings for p in r]
        i = len(self.polys); self.polys.append((pid, rings))
        for gx in range(int(min(xs) / self.CELL) - 1, int(max(xs) / self.CELL) + 1):
            for gy in range(int(min(ys) / self.CELL) - 1, int(max(ys) / self.CELL) + 1):
                self.grid.setdefault((gx, gy), []).append(i)
    def contains(self, lon, lat):
        out = set()
        for i in self.grid.get((int(lon / self.CELL), int(lat / self.CELL)), ()):
            pid, rings = self.polys[i]
            # even-odd over all rings (outer rings and holes)
            if sum(_inside(lon, lat, r) for r in rings) % 2 == 1: out.add(pid)
        return out

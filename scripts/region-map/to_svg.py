"""mapshaper 결과(투영 좌표, 미터)를 SVG 경로로 바꿔 regions.json에 넣는다. 권역 이름·의석 같은 값은 그대로 둔다.

먼 섬은 본토 지도에서 떼어 작은 상자(인셋)에 따로 그린다 — 지도가 쓸데없이 넓어지지 않게.
- 동쪽 상자: 울릉도(대구·경북) · 독도(점)
- 서쪽 상자: 백령도(수도권)
상자 안의 섬 사이 거리는 실제 비율이 아니다(상자 안에 나란히).
"""
import json, re, sys

work, target = sys.argv[1], sys.argv[2]
out = json.load(open(f'{work}/out.json'))
labels = json.load(open(f'{work}/labels.json'))
dok = json.load(open(f'{work}/dokdo_p.json'))['features'][0]['geometry']['coordinates']
polys_of = lambda g: g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]

# 먼 섬 가려내기 (투영 x, 미터): 백령도 x < -180km, 울릉도 x > 230km
# 먼 섬은 상자 안에서 크게 키우므로 단순화하지 않은 윤곽(raw.json)에서 가져온다 — 단순화하면 백령도가 삼각형이 된다
is_far = lambda reg, xs: (reg == 'capital' and max(xs) < -180_000) or (reg == 'daegyeong' and min(xs) > 230_000)
mainland, far = {}, {}
for f in out['features']:
    reg = f['properties']['region']
    for p in polys_of(f['geometry']):
        if not is_far(reg, [c[0] for c in p[0]]): mainland.setdefault(reg, []).append(p)
area = lambda r: abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(r, r[1:]))) / 2
for f in json.load(open(f'{work}/raw.json'))['features']:
    reg = f['properties']['region']
    for p in polys_of(f['geometry']):
        if not is_far(reg, [c[0] for c in p[0]]): continue
        key = 'baengnyeong' if reg == 'capital' else 'ulleung'
        if key not in far or area(p[0]) > area(far[key][0]): far[key] = p  # 가장 큰 섬 (백령도 옆 대청도는 뺀다)

KM = 1000
# 상자 (미터 좌표: x0, yTop, w, h) — 동해(경북 앞바다)와 서해(수도권·충청 앞바다)
BOX = {
    'east': (196 * KM, -52 * KM, 80 * KM, 66 * KM),
    'west': (-214 * KM, -38 * KM, 72 * KM, 62 * KM),
}

def bbox(rings):
    xs = [c[0] for r in rings for c in r]; ys = [c[1] for r in rings for c in r]
    return min(xs), min(ys), max(xs), max(ys)

def place(poly, cx, cy, k):
    """섬을 (cx, cy) 가운데에 k배로"""
    x0, y0, x1, y1 = bbox(poly)
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    return [[[cx + (x - mx) * k, cy + (y - my) * k] for x, y in r] for r in poly]

def smooth(poly, rounds=2):
    """Chaikin 다듬기 — 상자 안에서 크게 키운 섬의 각진 윤곽을 부드럽게 (원본 점이 18개뿐이라)"""
    out_rings = []
    for r in poly:
        pts = r[:-1] if r[0] == r[-1] else r
        for _ in range(rounds):
            nxt = []
            for i, (x0, y0) in enumerate(pts):
                x1, y1 = pts[(i + 1) % len(pts)]
                nxt += [[0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1], [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]]
            pts = nxt
        out_rings.append(pts + [pts[0]])
    return out_rings

far = {k: smooth(v) for k, v in far.items()}

ex, ey, ew, eh = BOX['east']
wx, wy, ww, wh = BOX['west']
ulleung = place(far['ulleung'], ex + ew * 0.3, ey - eh * 0.42, 2.8)
dokdo = [ex + ew * 0.78, ey - eh * 0.42]
baeng = place(far['baengnyeong'], wx + ww * 0.5, wy - wh * 0.42, 3.6)

def frame(full):
    pts = [c for reg, ps in mainland.items() if full or reg != 'north' for p in ps for r in p for c in r]
    for (x, y, w, h) in BOX.values(): pts += [[x, y], [x + w, y - h]]
    return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)

minx, miny, maxx, maxy = frame(True)
M, W = 8, 300
s = (W - 2 * M) / (maxx - minx); H = round((maxy - miny) * s + 2 * M)
tx = lambda x: round((x - minx) * s + M, 1); ty = lambda y: round((maxy - y) * s + M, 1)
path = lambda polys: ''.join('M' + ' L'.join(f'{tx(x)},{ty(y)}' for x, y in r[:-1]) + 'Z' for p in polys for r in p)
lab = {f['properties']['region']: [tx(f['geometry']['coordinates'][0]), ty(f['geometry']['coordinates'][1])] for f in labels['features']}

d = json.load(open(target))
d['viewBox'] = [0, 0, W, H]
d['north'] = {'name': '북한', 'path': path(mainland['north']), 'label': lab['north']}
d.pop('dokdo', None)
nudge = {'bugyeong': (3, 6)}  # 이웃 권역 이름과 겹치지 않게
for r in d['regions']:
    r['path'] = path(mainland[r['id']])
    dx, dy = nudge.get(r['id'], (0, 0))
    r['label'] = [round(lab[r['id']][0] + dx, 1), round(lab[r['id']][1] + dy, 1)]

box = lambda b: [tx(b[0]), ty(b[1]), round(b[2] * s, 1), round(b[3] * s, 1)]
d['insets'] = [
    {'id': 'east', 'title': '울릉도·독도', 'box': box(BOX['east']),
     'islands': [{'name': '울릉도', 'region': 'daegyeong', 'path': path([ulleung]), 'label': [tx(ex + ew * 0.3), ty(ey - eh * 0.42 - 26 * KM)]}],
     'dots': [{'name': '독도', 'region': 'daegyeong', 'at': [tx(dokdo[0]), ty(dokdo[1])], 'label': [tx(dokdo[0]), ty(dokdo[1] - 26 * KM)]}]},
    {'id': 'west', 'title': '백령도', 'box': box(BOX['west']),
     'islands': [{'name': '백령도', 'region': 'capital', 'path': path([baeng]), 'label': [tx(wx + ww * 0.5), ty(wy - wh * 0.42 - 26 * KM)]}],
     'dots': []},
]

sx0, sy0, sx1, sy1 = frame(False)
d['viewBoxSouth'] = [round(tx(sx0) - 6), round(ty(sy1) - 6), round((sx1 - sx0) * s + 12), round((sy1 - sy0) * s + 12)]
json.dump(d, open(target, 'w'), ensure_ascii=False, indent=2)
print('regions.json 갱신', d['viewBox'], d['viewBoxSouth'], [i['box'] for i in d['insets']])

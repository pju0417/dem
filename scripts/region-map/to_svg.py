"""mapshaper 결과(투영 좌표)를 SVG 경로로 바꿔 regions.json에 넣는다. 권역 이름·의석 같은 값은 그대로 둔다."""
import json, re, sys
work, target = sys.argv[1], sys.argv[2]
out = json.load(open(f'{work}/out.json'))
labels = json.load(open(f'{work}/labels.json'))
dok = json.load(open(f'{work}/dokdo_p.json'))['features'][0]['geometry']['coordinates']
polys_of = lambda g: g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
pts = [c for f in out['features'] for p in polys_of(f['geometry']) for r in p for c in r] + [dok]
minx = min(p[0] for p in pts); maxx = max(p[0] for p in pts); miny = min(p[1] for p in pts); maxy = max(p[1] for p in pts)
M, W = 10, 300
s = (W - 2 * M) / (maxx - minx); H = round((maxy - miny) * s + 2 * M)
tx = lambda x: round((x - minx) * s + M, 1); ty = lambda y: round((maxy - y) * s + M, 1)
path = lambda g: ''.join('M' + ' L'.join(f'{tx(x)},{ty(y)}' for x, y in r[:-1]) + 'Z' for p in polys_of(g) for r in p)
paths = {f['properties']['region']: path(f['geometry']) for f in out['features']}
lab = {f['properties']['region']: [tx(f['geometry']['coordinates'][0]), ty(f['geometry']['coordinates'][1])] for f in labels['features']}
d = json.load(open(target))
d['viewBox'] = [0, 0, W, H]
d['north'] = {'name': '북한', 'path': paths['north'], 'label': lab['north']}
d['dokdo'] = [tx(dok[0]), ty(dok[1])]
nudge = {'bugyeong': (3, 6)}  # 이웃 권역 이름과 겹치지 않게
for r in d['regions']:
    r['path'] = paths[r['id']]
    dx, dy = nudge.get(r['id'], (0, 0))
    r['label'] = [round(lab[r['id']][0] + dx, 1), round(lab[r['id']][1] + dy, 1)]
# 남쪽만 보기: 백령도 같은 먼 서해 섬(x<50)은 빼고 남쪽 권역 + 독도를 감싸는 상자
xs, ys = [], []
for r in d['regions']:
    for x, y in re.findall(r'([\d.]+),([\d.]+)', r['path']):
        if float(x) > 50: xs.append(float(x)); ys.append(float(y))
xs.append(d['dokdo'][0] + 8); ys.append(d['dokdo'][1] - 10)
d['viewBoxSouth'] = [round(min(xs) - 8), round(min(ys) - 8), round(max(xs) - min(xs) + 16), round(max(ys) - min(ys) + 16)]
json.dump(d, open(target, 'w'), ensure_ascii=False, indent=2)
print('regions.json 갱신', d['viewBox'], d['viewBoxSouth'])

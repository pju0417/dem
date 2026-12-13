#!/usr/bin/env bash
# 권역 지도(src/data/regions.json의 path·label·viewBox)를 다시 만든다.
# 원본: Natural Earth 1:10m Admin 1 (퍼블릭 도메인). 필요: curl, npx(mapshaper), python3.
# 사용: bash scripts/region-map/build.sh  (작업 폴더는 임시 폴더)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
cd "$WORK"
curl -sSL -o adm1.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
python3 -I -c "
import json; d=json.load(open('adm1.geojson'))
json.dump({'type':'FeatureCollection','features':[f for f in d['features'] if f['properties'].get('adm0_a3') in ('KOR','PRK')]}, open('korea.geojson','w'))"
P='+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=0 +y_0=0 +ellps=GRS80 +units=m'
REGION='region = adm0_a3=="PRK" ? "north" : ({"KR-11":"capital","KR-28":"capital","KR-41":"capital","KR-42":"gangwon","KR-30":"chungcheong","KR-50":"chungcheong","KR-43":"chungcheong","KR-44":"chungcheong","KR-27":"daegyeong","KR-47":"daegyeong","KR-29":"honam","KR-45":"honam","KR-46":"honam","KR-26":"bugyeong","KR-31":"bugyeong","KR-48":"bugyeong","KR-49":"jeju"})[iso_3166_2]'
npx -y mapshaper@0.8.22 korea.geojson -each "$REGION" -dissolve region -proj "$P" -filter-islands min-area=12km2 -simplify 18% keep-shapes -o out.json format=geojson
npx -y mapshaper@0.8.22 korea.geojson -each "$REGION" -dissolve region -proj "$P" -o raw.json format=geojson
npx -y mapshaper@0.8.22 korea.geojson -each "$REGION" -dissolve region -proj "$P" -filter-islands min-area=200km2 -points inner -o labels.json format=geojson
echo '{"type":"FeatureCollection","features":[{"type":"Feature","properties":{},"geometry":{"type":"Point","coordinates":[131.8696,37.2417]}}]}' > dokdo.geojson
npx -y mapshaper@0.8.22 dokdo.geojson -proj "$P" -o dokdo_p.json format=geojson
python3 -I "$HERE/to_svg.py" "$WORK" "$HERE/../../src/data/regions.json"

import { describe, expect, it } from 'vitest';
import { getScenario, scenarioModes, scenarios } from '../src/data/scenarios';
import regions from '../src/data/regions.json';

/**
 * 가상의 정당·인물이 실제 의원을 떠올리게 하지 않도록 — 게임 글에서 지역은 「권역」(수도권·충청 등)과
 * 광역 지명까지만. 시·군·구와 선거구 이름은 실제 기록 카드에서만 쓴다.
 */
const DISTRICTS = [
  '강남', '서초', '송파', '강동구', '마포', '종로', '은평구', '노원구', '도봉구', '관악구', '동작구', '영등포구', '양천구', '구로구', '금천구', '성북구', '광진구',
  '분당', '판교', '일산', '동탄', '수원', '성남', '용인', '부천', '안양시', '안산시', '평택시', '화성시', '파주', '김포', '의정부', '남양주', '하남시',
  '해운대', '수영구', '기장군', '수성구', '달서구', '창원', '김해', '진주시', '양산시', '포항', '구미시', '안동시', '경산시',
  '광산구', '목포', '여수', '순천', '익산', '군산', '청주', '충주', '천안', '아산시', '공주시', '논산시', '춘천', '원주', '강릉', '서귀포',
  '경기 남부', '경기 북부', '서울 강북', '서울 강남',
];
const DISTRICT_SEAT = /[가-힣]{1,4}[시군구]\s?[갑을병정](?![가-힣])/;

const variants = scenarios.flatMap((s) => scenarioModes(s.id).map((m) => getScenario(s.id, m)));

describe('지명 — 권역까지만', () => {
  for (const sc of variants) {
    it(`${sc.id}[${sc.mode ?? 'standard'}] 게임 글에 시·군·구·선거구 이름이 없다 (실제 기록 카드 제외)`, () => {
      const text = JSON.stringify({ ...sc, realityCards: [] });
      for (const w of DISTRICTS) expect(text.includes(w), w).toBe(false);
      expect(text.match(DISTRICT_SEAT)?.[0]).toBeUndefined();
    });
  }

  it('권역 지도 — 지역구 합계가 맞고, 권역 이름에도 시·군·구가 없다', () => {
    expect(regions.regions.reduce((n, r) => n + r.districtSeats, 0)).toBe(regions.totalDistrictSeats);
    const ids = new Set(regions.regions.map((r) => r.id));
    expect(ids.size).toBe(regions.regions.length);
    for (const r of regions.regions) for (const w of DISTRICTS) expect(r.name.includes(w), r.name).toBe(false);
    // 지도 — 권역마다 윤곽과 이름 자리가 있고, 이름 자리는 지도 안에
    const [, , w, h] = regions.viewBox;
    for (const r of regions.regions) {
      expect(r.path, r.id).toMatch(/^M[\d.]+,[\d.]+/);
      expect(r.label[0] > 0 && r.label[0] < w && r.label[1] > 0 && r.label[1] < h, r.id).toBe(true);
    }
  });
});

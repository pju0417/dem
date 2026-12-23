import { describe, expect, it } from 'vitest';
import { josa } from '../src/engine/josa';

describe('josa — 받침에 따른 조사', () => {
  it('받침 유무·ㄹ 받침', () => {
    expect(josa('법안', '이')).toBe('법안이');
    expect(josa('원내대표', '가')).toBe('원내대표가');
    expect(josa('다른 국무위원들', '는')).toBe('다른 국무위원들은');
    expect(josa('국회 본관', '로')).toBe('국회 본관으로');
    expect(josa('대통령실', '으로')).toBe('대통령실로');
    expect(josa('당사', '으로')).toBe('당사로');
  });
  it('닫는 괄호·따옴표는 건너뛴다', () => {
    expect(josa('「지도부에 필리버스터 요청」', '로')).toBe('「지도부에 필리버스터 요청」으로');
    expect(josa('「국회 증언·감정법 개정안」', '이')).toBe('「국회 증언·감정법 개정안」이');
  });
  it('숫자는 한자어 읽기로', () => {
    expect(josa('DAY 3', '로')).toBe('DAY 3으로');
    expect(josa('DAY 7', '로')).toBe('DAY 7로');
    expect(josa('DAY 2', '로')).toBe('DAY 2로');
    expect(josa('DAY 10', '로')).toBe('DAY 10으로');
    expect(josa('찬성 151', '로')).toBe('찬성 151로');
  });
});

import { signed } from '../src/engine/josa';
describe('부호 붙인 숫자', () => {
  it('마이너스는 「−」(U+2212), 플러스는 「+」, 0은 그대로', () => {
    expect(signed(3)).toBe('+3');
    expect(signed(-41)).toBe('−41');
    expect(signed(0)).toBe('0');
  });
});

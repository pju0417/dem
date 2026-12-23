/** 받침에 따라 조사 고르기 — 화면 문구와 기록에 「이(가)」 같은 원문이 보이지 않게 */

/** 숫자 끝자리의 한자어 읽기 받침: 0 영(ㅇ) 1 일(ㄹ) 2 이 3 삼(ㅁ) 4 사 5 오 6 육(ㄱ) 7 칠(ㄹ) 8 팔(ㄹ) 9 구 */
const DIGIT: Record<string, 'none' | 'rieul' | 'other'> = {
  '0': 'other', '1': 'rieul', '2': 'none', '3': 'other', '4': 'none', '5': 'none', '6': 'other', '7': 'rieul', '8': 'rieul', '9': 'none',
};

/** 낱말 끝소리 — 받침 없음·ㄹ 받침·그 밖의 받침. 닫는 괄호·따옴표·공백은 건너뛴다 */
export function finalSound(word: string): 'none' | 'rieul' | 'other' {
  const w = word.replace(/[\s」』"'”’)\]>》〉.…·]+$/u, '');
  const last = w.slice(-1);
  if (/\d/.test(last)) {
    // 10 십(ㅂ) · 100 백(ㄱ) · 1000 천(ㄴ) · 10000 만(ㄴ) — 끝의 0 개수로
    const zeros = (w.match(/0+$/) ?? [''])[0].length;
    if (zeros > 0 && /[1-9]/.test(w)) return 'other';
    return DIGIT[last];
  }
  const c = last.charCodeAt(0);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return 'none';
  const jong = (c - 0xac00) % 28;
  return jong === 0 ? 'none' : jong === 8 ? 'rieul' : 'other';
}

const PAIRS: Record<string, [string, string]> = {
  은: ['은', '는'], 는: ['은', '는'], 이: ['이', '가'], 가: ['이', '가'], 을: ['을', '를'], 를: ['을', '를'],
  과: ['과', '와'], 와: ['과', '와'], 으로: ['으로', '로'], 로: ['으로', '로'], 이다: ['이다', '다'], 이나: ['이나', '나'], 이라: ['이라', '라'],
};

/** word 뒤에 받침에 맞는 조사를 붙인다. j는 「은·이·을·과·으로·이다」 어느 쪽 형태로 적어도 된다 */
export function josa(word: string, j: string): string {
  const pair = PAIRS[j];
  if (!pair) return word + j;
  const f = finalSound(word);
  if (pair[0] === '으로') return word + (f === 'other' ? '으로' : '로');
  return word + (f === 'none' ? pair[1] : pair[0]);
}

/** 「」로 감싼 제목 — 안쪽 큰따옴표는 작은따옴표로 바꿔 「"…"」처럼 겹치지 않게 */
export function bracket(title: string): string {
  return `「${title.replace(/"([^"]*)"/g, '‘$1’')}」`;
}

/** 부호 붙인 숫자 — 플러스는 「+」, 마이너스는 「−」(U+2212). 0은 그대로 */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : `${n}`);

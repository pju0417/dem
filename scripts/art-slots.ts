/**
 * 이미지 슬롯 목록 생성 — docs/ART_SLOTS.md
 * 실행: npm run art:slots
 * 각 슬롯의 파일 경로·권장 크기·그림 브리프와 현재 채워졌는지(✅/⬜)를 표로 만든다.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getScenario, scenarioModes, scenarios, upcoming } from '../src/data/scenarios';
import { ART_RULES, GLOBAL_SLOTS, coverSlot, scenarioSlots, type ArtSlot } from '../src/ui/art/slots';

const ART_DIR = 'src/assets/art';
const EXTS = ['webp', 'png', 'jpg', 'jpeg', 'avif', 'svg'];
const filled = (id: string) => EXTS.some((e) => existsSync(join(ART_DIR, `${id}.${e}`)));

const groups: [string, ArtSlot[]][] = [
  ['공통 (배경·초상·엠블럼)', GLOBAL_SLOTS],
  ['연대기 표지 (준비 중 시나리오)', upcoming.map((u) => coverSlot(u.year, u.title))],
  // 모드(학생·심화)에만 있는 법안·사건·의원·돌발도 넣는다 — 같은 id는 한 번만
  ...scenarios.map((sc) => {
    const seen = new Set<string>();
    const slots = [...scenarioModes(sc.id)].sort((a, b) => (a === 'standard' ? -1 : b === 'standard' ? 1 : 0)).flatMap((m) => scenarioSlots(getScenario(sc.id, m))).filter((x) => !seen.has(x.id) && !!seen.add(x.id));
    return [`시나리오 — ${sc.title} (${sc.id})`, slots] as [string, ArtSlot[]];
  }),
];

const all = groups.flatMap(([, s]) => s);
const done = all.filter((s) => filled(s.id)).length;
const esc = (t: string) => t.replace(/\|/g, '\\|').replace(/\n/g, ' ');

let md = `# 이미지 슬롯 목록

> 자동 생성 파일 — \`npm run art:slots\`로 갱신. 직접 고치지 말 것 (브리프 수정은 \`src/ui/art/slots.ts\`).

**채움 현황: ${done} / ${all.length}**

## 넣는 방법

1. 아래 표의 **파일 경로**에 이미지를 저장한다. 확장자는 \`.webp\`(권장) · \`.png\` · \`.jpg\` · \`.avif\` · \`.svg\` 중 아무거나.
   예: \`src/assets/art/s01-majority/event-E1.webp\`
2. 코드 수정은 필요 없다. 파일이 있으면 그림이, 없으면 플레이스홀더가 나온다.
   (개발 서버에서는 플레이스홀더 왼쪽 위에 슬롯 id와 권장 크기가 표시된다. 배포 빌드에서는 숨김.)
3. 그림은 플레이스홀더 박스를 \`object-fit: cover\`로 채운다 — 가장자리가 잘릴 수 있으니 주요 피사체는 가운데에.
4. \`npm run art:slots\`로 이 문서의 채움 현황을 갱신한다.

## 공통 그림 규칙

${ART_RULES.map((r) => `- ${r}`).join('\n')}
`;

for (const [title, slots] of groups) {
  md += `\n## ${title}\n\n| | 파일 경로 | 크기 | 쓰이는 곳 | 브리프 |\n|---|---|---|---|---|\n`;
  for (const s of slots) {
    md += `| ${filled(s.id) ? '✅' : '⬜'} | \`${ART_DIR}/${s.id}.webp\` | ${s.w}×${s.h} | ${esc(s.where)} | ${esc(s.brief)} |\n`;
  }
}

writeFileSync('docs/ART_SLOTS.md', md);
console.log(`docs/ART_SLOTS.md — ${done}/${all.length} 슬롯 채움`);

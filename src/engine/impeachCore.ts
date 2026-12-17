/**
 * 탄핵 공통 — 청문회 뒤 공직자 탄핵(hearing.impeachment)과 탄핵 정국(impeachCase)이 함께 쓰는 표결·심판 계산.
 * 무기명 표결: 소추 측 의석 − 이탈 + 건너온 표 + 협력정당 + 무소속 + 설득 + 흔들림.
 * 헌재: 재판관 n명이 저마다 판단해 needed명 이상이면 인용.
 */
import type { Rng } from './rng';

export interface BallotParts {
  /** 소추 측 의석 */
  own: number;
  /** 소추 측에서 빠지는 표 */
  defect?: number;
  /** 상대 진영에서 건너오는 찬성 */
  cross?: number;
  ally?: number;
  independent?: number;
  /** 설득·명부 등으로 움직인 표 (±) */
  push?: number;
  noise?: number;
  /** 찬성이 될 수 있는 최대 (재석 범위) */
  max: number;
}

/** 무기명 표결 찬성표 */
export function ballotYes(p: BallotParts): number {
  const yes = p.own - (p.defect ?? 0) + (p.cross ?? 0) + (p.ally ?? 0) + (p.independent ?? 0) + (p.push ?? 0) + (p.noise ?? 0);
  return Math.max(0, Math.min(p.max, yes));
}

/** n명 중 k명 이상이 p로 찬성할 확률 */
export function atLeast(n: number, k: number, p: number): number {
  let sum = 0;
  let c = 1; // C(n, i)
  for (let i = 0; i <= n; i++) {
    if (i >= k) sum += c * p ** i * (1 - p) ** (n - i);
    c = (c * (n - i)) / (i + 1);
  }
  return sum;
}

/** 인용 확률(전원 합의 기준 한 수)을 재판관 한 명의 판단 확률로 — n명 중 needed명 이상이 target이 되게 */
export function perJudgeChance(target: number, judges: number, needed: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (atLeast(judges, needed, mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 재판관들이 저마다 p로 판단한 인용 의견 수 */
export function judgeVotes(rng: Rng, judges: number, p: number): number {
  let n = 0;
  for (let i = 0; i < judges; i++) if (rng.chance(p)) n++;
  return n;
}

/** 문턱이 정해진 재판관들 — 인정된 위반의 무게 합이 문턱 이하인 재판관이 인용 */
export const thresholdVotes = (thresholds: number[], weight: number) => thresholds.filter((t) => t <= weight).length;

export const courtResult = (votes: number, needed: number): 'upheld' | 'dismissed' => (votes >= needed ? 'upheld' : 'dismissed');

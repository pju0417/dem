/** 저장·불러오기 창 — 수동 3칸, 자동 저장, 하루 시작 기록 3칸, 장 시작 칸, 파일로 내보내기·불러오기 */
import { useRef, useState } from 'react';
import { useGame } from '../../store/gameStore';
import { CHAPTER_SLOTS, CHECKPOINTS, fileName, MANUAL, makeSave, parseSave, readSlot, clearSlot, type SaveFile, type SlotId } from '../../store/saves';
import { Button, Modal, SectionTitle } from './common';
import { MODE_LABEL } from './Modes';
import { josa } from '../../engine/josa';

const when = (t: number) =>
  t ? new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

/** 머리줄 버튼 (넓은 화면) — 좁은 화면에서는 도움말 창 안에 같은 버튼이 있다 */
export function SavesButton({ className = '' }: { className?: string }) {
  const openSaves = useGame((x) => x.openSaves);
  return (
    <button
      onClick={() => openSaves(true)}
      aria-label="저장·불러오기"
      data-testid="saves"
      className={`h-11 shrink-0 items-center justify-center gap-1 rounded-full border border-white/15 bg-black/40 px-3 text-sm font-black text-lamp transition hover:border-lamp/60 ${className}`}
    >
      💾<span className="hidden lg:inline">저장</span>
    </button>
  );
}

async function exportFile(f: SaveFile) {
  const name = fileName(f);
  const file = new File([JSON.stringify(f)], name, { type: 'application/json' });
  // 아이패드·폰: 공유 시트로 (파일 앱·메일·메신저에 보관)
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return '공유했어요.';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return '';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return `「${name}」 파일로 내려받았어요.`;
}

type Pending =
  | { kind: 'load'; file: SaveFile; label: string }
  | { kind: 'save'; slot: SlotId; label: string }
  | { kind: 'delete'; slot: SlotId; label: string };

export function SavesModal() {
  const { savesOpen, openSaves, game, saveTo, loadSave } = useGame();
  const inGame = !!game && game.phase !== 'ended';
  const [, bump] = useState(0);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean }>();
  const [pending, setPending] = useState<Pending>();
  const input = useRef<HTMLInputElement>(null);
  const refresh = () => bump((n) => n + 1);

  const close = () => {
    setPending(undefined);
    setMsg(undefined);
    openSaves(false);
  };

  const askLoad = (file: SaveFile, label: string) => (inGame ? setPending({ kind: 'load', file, label }) : loadSave(file));

  const confirm = () => {
    if (!pending) return;
    if (pending.kind === 'load') {
      loadSave(pending.file);
      setPending(undefined);
      setMsg(undefined);
      return;
    }
    if (pending.kind === 'save') setMsg(saveTo(pending.slot) ? { text: `${pending.label}에 저장했어요.` } : { text: '저장하지 못했어요 (저장 공간이 꽉 찼을 수 있어요).', bad: true });
    if (pending.kind === 'delete') {
      clearSlot(pending.slot);
      setMsg({ text: `${josa(pending.label, '을')} 비웠어요.` });
    }
    setPending(undefined);
    refresh();
  };

  const onFile = async (fl?: File) => {
    if (!fl) return;
    const f = parseSave(await fl.text());
    if (input.current) input.current.value = '';
    if ('error' in f) setMsg({ text: f.error, bad: true });
    else askLoad(f, `파일 「${fl.name}」`);
  };

  const chapters = savesOpen ? CHAPTER_SLOTS.filter((k) => readSlot(k)) : [];

  const row = (slot: SlotId, label: string, opts: { canSave?: boolean; canDelete?: boolean }) => {
    const f = readSlot(slot);
    return (
      <li key={slot} className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/30 p-3 sm:flex-row sm:items-center" data-testid={`slot-${slot}`}>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-black tracking-wider text-lamp-dim">{label}</div>
          {f ? (
            <>
              <div className="font-black leading-snug text-paper">
                {f.meta.scenarioTitle}
                {f.meta.mode && f.meta.mode !== 'standard' && <span className="ml-1 text-xs text-ink-300">{MODE_LABEL[f.meta.mode as keyof typeof MODE_LABEL]?.glyph}{MODE_LABEL[f.meta.mode as keyof typeof MODE_LABEL]?.label}</span>}
              </div>
              <div className="text-xs text-ink-300">{f.meta.who} · {f.meta.where} · <span className="text-ink-400">{when(f.meta.savedAt)}</span></div>
            </>
          ) : (
            <div className="text-sm text-ink-400">빈 칸</div>
          )}
        </div>
        <div className="flex gap-1.5 self-end sm:self-auto">
          {opts.canSave && inGame && (
            <button className="btn-ghost min-h-11 px-3 text-xs" onClick={() => (f ? setPending({ kind: 'save', slot, label }) : (saveTo(slot) ? setMsg({ text: `${label}에 저장했어요.` }) : setMsg({ text: '저장하지 못했어요.', bad: true }), refresh()))} data-testid={`save-${slot}`}>
              저장
            </button>
          )}
          {f && (
            <button className="btn-ghost min-h-11 px-3 text-xs" onClick={() => askLoad(f, label)} data-testid={`load-${slot}`}>
              불러오기
            </button>
          )}
          {f && opts.canDelete && (
            <button className="btn-ghost min-h-11 px-3 text-xs text-ink-400" aria-label={`${label} 비우기`} onClick={() => setPending({ kind: 'delete', slot, label })}>
              ✕
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <Modal open={savesOpen} wide>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-black tracking-[0.2em] text-lamp-dim">💾 저장 · 불러오기</p>
          <h2 className="mt-1 text-2xl font-black">{inGame ? '지금 판을 저장하거나, 다른 판을 열어요' : '저장한 판 열기'}</h2>
        </div>
        <button className="btn-ghost min-h-11 min-w-11 px-3" onClick={close} aria-label="닫기" data-testid="saves-close">✕</button>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-400">
        행동할 때마다 자동으로 저장돼요. 브라우저 저장소는 오래 쓰지 않으면 지워질 수 있으니, 긴 판은 <b className="text-ink-300">파일로 내보내 두면</b> 안전해요.
      </p>

      {pending && (
        <div className="mt-4 rounded-xl border border-lamp/50 bg-lamp/10 p-3" data-testid="saves-confirm">
          <div className="text-sm font-bold text-paper">
            {pending.kind === 'load' && <>{josa(pending.label, '을')} 열까요? 지금 판은 따로 저장하지 않았다면 사라져요.</>}
            {pending.kind === 'save' && <>{pending.label}에 이미 저장한 판이 있어요. 덮어쓸까요?</>}
            {pending.kind === 'delete' && <>{josa(pending.label, '을')} 비울까요?</>}
          </div>
          <div className="mt-2 flex gap-2">
            <Button className="min-h-11 flex-1" onClick={confirm} variant={pending.kind === 'delete' ? 'danger' : 'primary'} data-testid="saves-ok">
              {pending.kind === 'load' ? '열기' : pending.kind === 'save' ? '덮어쓰기' : '비우기'}
            </Button>
            <Button className="min-h-11 flex-1" variant="ghost" onClick={() => setPending(undefined)}>취소</Button>
          </div>
        </div>
      )}
      {msg && !pending && (
        <div role="status" className={`mt-4 rounded-xl border p-3 text-sm font-bold ${msg.bad ? 'border-bad/50 bg-bad/10 text-bad' : 'border-good/40 bg-good/10 text-good'}`} data-testid="saves-msg">
          {msg.text}
        </div>
      )}

      <SectionTitle className="mb-2 mt-5">내 저장</SectionTitle>
      <ul className="space-y-2">{MANUAL.map((s, i) => row(s, `저장 ${i + 1}`, { canSave: true, canDelete: true }))}</ul>

      {!inGame && (
        <>
          <SectionTitle className="mb-2 mt-5">자동 저장</SectionTitle>
          <ul className="space-y-2">{row('auto', '마지막으로 하던 판', {})}</ul>
        </>
      )}

      <SectionTitle className="mb-2 mt-5">되돌아가기 기록</SectionTitle>
      <p className="-mt-1 mb-2 text-xs text-ink-400">판을 시작할 때, 그리고 하루가 시작될 때마다 자동으로 남아요 (최근 3개). 그 시점으로 되돌아갈 수 있어요.</p>
      <ul className="space-y-2">{CHECKPOINTS.map((s, i) => row(s, ['가장 최근', '그 전', '그 전전'][i], {}))}</ul>

      {chapters.length > 0 && (
        <>
          <SectionTitle className="mb-2 mt-5">장 시작</SectionTitle>
          <p className="-mt-1 mb-2 text-xs text-ink-400">장이 나뉜 판에서는 장마다 첫날 아침이 따로 남아요. 다른 방향을 골라 그 장을 다시 해 볼 수 있어요.</p>
          <ul className="space-y-2">{chapters.map((s) => row(s, `${CHAPTER_SLOTS.indexOf(s) + 1}장 첫날 아침`, {}))}</ul>
        </>
      )}

      <SectionTitle className="mb-2 mt-5">파일</SectionTitle>
      <div className="grid gap-2 sm:grid-cols-2">
        {inGame && (
          <Button className="min-h-11" onClick={async () => setMsg({ text: (await exportFile(makeSave(game!))) || '취소했어요.' })} data-testid="export">
            📤 파일로 내보내기
          </Button>
        )}
        <Button className={`min-h-11 ${inGame ? '' : 'sm:col-span-2'}`} variant="ghost" onClick={() => input.current?.click()} data-testid="import">
          📥 파일에서 불러오기
        </Button>
        <input ref={input} type="file" accept=".json,application/json" className="hidden" data-testid="import-input" onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>
    </Modal>
  );
}

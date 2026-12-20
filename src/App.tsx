import { useEffect, useRef } from 'react';
import { useGame } from './store/gameStore';
import { Title } from './ui/screens/Title';
import { SideSelect } from './ui/screens/SideSelect';
import { Main } from './ui/screens/Main';
import { RoleSelect } from './ui/screens/RoleSelect';
import { Ending } from './ui/screens/Ending';
import { NightMain } from './ui/screens/NightMain';
import { getScenario } from './data/scenarios';
import { SavesModal } from './ui/components/Saves';
import { UpdateToast } from './ui/components/Pwa';
import { Bgm } from './ui/components/Bgm';

export default function App() {
  const screen = useGame((s) => s.screen);
  const night = useGame((s) => !!getScenario(s.scenarioId, s.mode).night);
  // 판을 하다가 결말로 넘어온 순간인가 — 그때만 결말에서 표결 장면을 튼다(불러온 결말에서는 안 튼다)
  const prev = useRef(screen);
  const live = prev.current === 'game' && screen === 'ending';
  useEffect(() => {
    prev.current = screen;
  }, [screen]);
  // 화면이 바뀌면 맨 위에서 시작 (진영 선택에서 내려간 스크롤이 남지 않게)
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);
  return (
    <div className="min-h-screen text-paper">
      {screen === 'title' && <Title />}
      {screen === 'side' && <SideSelect />}
      {screen === 'role' && <RoleSelect />}
      {screen === 'game' && (night ? <NightMain /> : <Main />)}
      {screen === 'ending' && <Ending live={live} />}
      <SavesModal />
      <UpdateToast />
      <Bgm />
    </div>
  );
}

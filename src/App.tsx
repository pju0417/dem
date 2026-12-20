import { useEffect } from 'react';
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
import { bgmPlayer, useMusic } from './ui/audio/bgm';

export default function App() {
  const screen = useGame((s) => s.screen);
  const night = useGame((s) => !!getScenario(s.scenarioId, s.mode).night);
  // 화면이 바뀌면 맨 위에서 시작 (진영 선택에서 내려간 스크롤이 남지 않게)
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);
  // 배경음악 — 시나리오를 고른 뒤(진영 선택)부터 엔딩까지. 처음 화면은 조용히
  const bgm = useGame((s) => (s.screen === 'title' ? undefined : getScenario(s.scenarioId, s.mode).bgm));
  const music = useMusic();
  useEffect(() => {
    bgmPlayer().set(bgm, music.on, music.volume);
  }, [bgm, music.on, music.volume]);
  return (
    <div className="min-h-screen text-paper">
      {screen === 'title' && <Title />}
      {screen === 'side' && <SideSelect />}
      {screen === 'role' && <RoleSelect />}
      {screen === 'game' && (night ? <NightMain /> : <Main />)}
      {screen === 'ending' && <Ending />}
      <SavesModal />
      <UpdateToast />
    </div>
  );
}

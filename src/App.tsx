import { useEffect } from 'react';
import { useGame } from './store/gameStore';
import { Title } from './ui/screens/Title';
import { SideSelect } from './ui/screens/SideSelect';
import { Main } from './ui/screens/Main';
import { RoleSelect } from './ui/screens/RoleSelect';
import { Ending } from './ui/screens/Ending';

export default function App() {
  const screen = useGame((s) => s.screen);
  // 화면이 바뀌면 맨 위에서 시작 (진영 선택에서 내려간 스크롤이 남지 않게)
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);
  return (
    <div className="min-h-screen text-paper">
      {screen === 'title' && <Title />}
      {screen === 'side' && <SideSelect />}
      {screen === 'role' && <RoleSelect />}
      {screen === 'game' && <Main />}
      {screen === 'ending' && <Ending />}
    </div>
  );
}

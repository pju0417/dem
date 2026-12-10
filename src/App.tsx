import { useGame } from './store/gameStore';
import { Title } from './ui/screens/Title';
import { SideSelect } from './ui/screens/SideSelect';
import { Main } from './ui/screens/Main';
import { Ending } from './ui/screens/Ending';

export default function App() {
  const screen = useGame((s) => s.screen);
  return (
    <div className="min-h-screen bg-[#F5F3EE] text-stone-900">
      {screen === 'title' && <Title />}
      {screen === 'side' && <SideSelect />}
      {screen === 'game' && <Main />}
      {screen === 'ending' && <Ending />}
    </div>
  );
}

import { createHashRouter, RouterProvider } from 'react-router-dom';
import { useSettings } from './settings-context';
import { AppShell } from './AppShell';
import { LanguageScreen } from '@/features/onboarding/LanguageScreen';
import { TeamsPage } from '@/features/teams/TeamsPage';
import { TeamDetailPage } from '@/features/teams/TeamDetailPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { MatchesPage } from '@/features/matches/MatchesPage';
import { MatchSetupPage } from '@/features/matches/MatchSetupPage';
import { LiveMatchPage } from '@/features/matches/LiveMatchPage';
import { MatchSummaryPage } from '@/features/matches/MatchSummaryPage';
import { StatsPage } from '@/features/stats/StatsPage';
import { PlayerStatsPage } from '@/features/stats/PlayerStatsPage';
import { AssistantPage } from '@/features/assistant/AssistantPage';
import { PlaybookPage } from '@/features/playbook/PlaybookPage';
import { PlayViewPage } from '@/features/playbook/PlayViewPage';
import { PlayEditorPage } from '@/features/playbook/PlayEditorPage';
import { UpdatePrompt } from '@/pwa/UpdatePrompt';

// Hash routing: works on GitHub Pages and any static host without server rewrites.
const router = createHashRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <TeamsPage /> },
      { path: 'teams/:teamId', element: <TeamDetailPage /> },
      { path: 'matches', element: <MatchesPage /> },
      { path: 'matches/new', element: <MatchSetupPage /> },
      { path: 'matches/:matchId/live', element: <LiveMatchPage /> },
      { path: 'matches/:matchId', element: <MatchSummaryPage /> },
      { path: 'stats', element: <StatsPage /> },
      { path: 'stats/:teamId/players/:playerId', element: <PlayerStatsPage /> },
      { path: 'playbook', element: <PlaybookPage /> },
      { path: 'playbook/:playId', element: <PlayViewPage /> },
      { path: 'playbook/:playId/edit', element: <PlayEditorPage /> },
      { path: 'assistant', element: <AssistantPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <TeamsPage /> },
    ],
  },
]);

export function App() {
  const { settings } = useSettings();
  return (
    <>
      <UpdatePrompt />
      {settings.language === null ? <LanguageScreen /> : <RouterProvider router={router} />}
    </>
  );
}

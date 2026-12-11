import { NavLink, Outlet, useMatch } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart3, BookOpen, Settings, Sparkles, Trophy, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { InstallBanner } from '@/pwa/InstallBanner';
import { BackupReminder } from '@/features/backup/BackupReminder';
import { Logo } from '@/ui/components/Logo';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

/**
 * Responsive layout: bottom tab bar on phones (thumb reach), sidebar on desktop.
 * Future sections (games, stats, playbook, assistant) plug into the same nav.
 */
export function AppShell() {
  const { t } = useTranslation();
  const items: NavItem[] = [
    { to: '/', label: t('nav.teams'), icon: <Users className="size-6" aria-hidden /> },
    { to: '/matches', label: t('nav.matches'), icon: <Trophy className="size-6" aria-hidden /> },
    { to: '/stats', label: t('nav.stats'), icon: <BarChart3 className="size-6" aria-hidden /> },
    {
      to: '/playbook',
      label: t('nav.playbook'),
      icon: <BookOpen className="size-6" aria-hidden />,
    },
    {
      to: '/assistant',
      label: t('nav.assistant'),
      icon: <Sparkles className="size-6" aria-hidden />,
    },
    {
      to: '/settings',
      label: t('nav.settings'),
      icon: <Settings className="size-6" aria-hidden />,
    },
  ];

  // Live entry is a focus screen on phones: no bottom bar, so the whole bench view fits
  // on one screen ("Games" at the top of the page leads back).
  const focus = useMatch('/matches/:matchId/live') !== null;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <a
        href="#main"
        className="bg-accent text-on-accent sr-only z-50 rounded-lg px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t('nav.skipToContent')}
      </a>

      <aside className="border-border bg-surface hidden border-r lg:flex lg:flex-col lg:gap-6 lg:px-4 lg:py-6">
        <div className="flex items-center gap-3 px-2">
          <Logo className="size-9" />
          <span className="text-lg font-bold tracking-tight">{t('app.name')}</span>
        </div>
        <nav aria-label={t('nav.main')} className="flex flex-col gap-1">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium transition-colors',
                  isActive
                    ? 'bg-accent/15 text-accent'
                    : 'text-muted hover:bg-surface-2 hover:text-text',
                )
              }
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <main
          id="main"
          className={cn(
            'safe-top mx-auto w-full max-w-5xl flex-1 px-4 pt-4 sm:px-6 lg:pt-8 lg:pb-10',
            focus ? 'safe-bottom pb-4' : 'pb-28',
          )}
        >
          <InstallBanner />
          <BackupReminder />
          <Outlet />
        </main>

        <nav
          aria-label={t('nav.main')}
          className={cn(
            'safe-bottom border-border bg-surface/95 fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur lg:hidden',
            focus && 'hidden',
          )}
        >
          <ul className="mx-auto grid max-w-md auto-cols-fr grid-flow-col">
            {items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium',
                      isActive ? 'text-accent' : 'text-muted',
                    )
                  }
                >
                  {item.icon}
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}

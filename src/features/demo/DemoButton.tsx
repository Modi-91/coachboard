import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { loadDemoData } from '@/db/demo';
import { Button, type ButtonProps } from '@/ui/components/Button';
import { useToast } from '@/ui/toast';

/** "Try with demo data": loads the fictional team, then opens it. */
export function DemoButton(props: Omit<ButtonProps, 'onClick' | 'icon'>) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      {...props}
      disabled={busy}
      icon={<Sparkles className="size-5" aria-hidden />}
      onClick={async () => {
        setBusy(true);
        try {
          const { teamId } = await loadDemoData(i18n.language.startsWith('fr') ? 'fr' : 'en');
          toast.show(t('demo.loaded'));
          void navigate(`/teams/${teamId}`);
        } catch {
          toast.show(t('demo.error'), { tone: 'error' });
        } finally {
          setBusy(false);
        }
      }}
    >
      {t('demo.try')}
    </Button>
  );
}

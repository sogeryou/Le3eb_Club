import { Info } from 'lucide-react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePresentation } from '../presentationModel';

export function OngoingOrderWarningModal() {
  const copy = useSourceCopy();
  const {
    showOngoingOrderWarning,
    setShowOngoingOrderWarning,
  } = usePresentation();
  const close = () => setShowOngoingOrderWarning(false);
  return (
    <ConfirmDialog open={showOngoingOrderWarning} single
      icon={<Info aria-hidden="true" className="h-6 w-6 text-gold" />}
      title={copy('Ongoing Order')}
      description={copy('You already have an ongoing order with this EPal. Please complete or cancel it before placing a new one.')}
      confirmLabel={copy('Got it')}
      onDismiss={close} onConfirm={close} />
  );
}

import { Trash2 } from 'lucide-react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePresentation } from '../presentationModel';

export function DeletePlaylinkModal() {
  const copy = useSourceCopy();
  const {
    personal,
    playlinkToDelete,
    setPlaylinkToDelete,
  } = usePresentation();
  return (
    <ConfirmDialog open={!!playlinkToDelete} danger stacked busy={personal.busy}
      icon={<Trash2 aria-hidden="true" className="h-6 w-6 text-bad" />}
      title={copy('Delete Playlink?')} description={copy('This game card will be removed from your profile.')}
      confirmLabel={copy('Delete')} cancelLabel={copy('Cancel', 'إلغاء')}
      onDismiss={() => setPlaylinkToDelete(null)}
      onConfirm={async () => {
        if (playlinkToDelete && await personal.removePlaylink(playlinkToDelete)) setPlaylinkToDelete(null);
      }} />
  );
}

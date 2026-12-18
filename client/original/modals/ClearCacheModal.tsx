import { useSourceCopy } from '../../i18n/sourceCopy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePresentation } from '../presentationModel';

export function ClearCacheModal() {
  const copy = useSourceCopy();
  const {
    unavailable,
    isClearCacheConfirmOpen,
    setIsClearCacheConfirmOpen,
  } = usePresentation();
  return (
    <ConfirmDialog open={isClearCacheConfirmOpen} danger
      title={copy('Clear Cache?')}
      description={copy('This will remove temporary files and free up space. This action cannot be undone.')}
      cancelLabel={copy('Cancel', 'إلغاء')}
      onDismiss={() => setIsClearCacheConfirmOpen(false)}
      onConfirm={unavailable} />
  );
}

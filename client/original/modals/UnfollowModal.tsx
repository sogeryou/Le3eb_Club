import { useSourceCopy } from '../../i18n/sourceCopy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePresentation } from '../presentationModel';

/** Second confirmation before unfollowing: a title and two actions, nothing else. */
export function UnfollowModal() {
  const copy = useSourceCopy();
  const {
    showUnfollowModal,
    setShowUnfollowModal,
    epalToUnfollow,
    confirmUnfollow,
  } = usePresentation();
  return (
    <ConfirmDialog open={showUnfollowModal && Boolean(epalToUnfollow)} danger
      title={copy('Unfollow {0}?', 'إلغاء متابعة {0}؟', { 0: epalToUnfollow?.name ?? '' })}
      confirmLabel={copy('Unfollow', 'إلغاء المتابعة')} cancelLabel={copy('Cancel', 'إلغاء')}
      onDismiss={() => setShowUnfollowModal(false)}
      onConfirm={confirmUnfollow} />
  );
}

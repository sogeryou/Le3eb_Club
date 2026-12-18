import { useSourceCopy } from '../../i18n/sourceCopy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePresentation } from '../presentationModel';

export function UnblockConfirmModal() {
  const copy = useSourceCopy();
  const {
    changeRelationship,
    pendingRelations,
    relationshipLabels,
    isUnblockConfirmOpen,
    setIsUnblockConfirmOpen,
    userToUnblock,
    setUserToUnblock,
  } = usePresentation();
  const close = () => {
    setIsUnblockConfirmOpen(false);
    setUserToUnblock(null);
  };
  return (
    <ConfirmDialog open={isUnblockConfirmOpen && !!userToUnblock} busy={pendingRelations.size > 0}
      title={relationshipLabels.confirmUnblock} description={relationshipLabels.unblockEffects}
      cancelLabel={copy('Cancel', 'إلغاء')}
      onDismiss={close}
      onConfirm={async () => {
        if (!userToUnblock || !await changeRelationship(userToUnblock, 'unblock')) return;
        close();
      }} />
  );
}

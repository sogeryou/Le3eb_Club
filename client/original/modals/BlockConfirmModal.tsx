import { useSourceCopy } from '../../i18n/sourceCopy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePresentation } from '../presentationModel';

export function BlockConfirmModal() {
  const copy = useSourceCopy();
  const {
    selectedEPal,
    handleBack,
    handleBlockUser,
    blockedUsers,
    pendingRelations,
    relationshipLabels,
    isBlockConfirmOpen,
    setIsBlockConfirmOpen,
  } = usePresentation();
  const blocked = selectedEPal ? blockedUsers.has(selectedEPal.id) : false;
  return (
    <ConfirmDialog open={isBlockConfirmOpen && !!selectedEPal} danger={!blocked} busy={pendingRelations.size > 0}
      title={blocked ? relationshipLabels.confirmUnblock : relationshipLabels.confirmBlock}
      description={blocked ? relationshipLabels.unblockEffects : relationshipLabels.blockEffects}
      cancelLabel={copy('Cancel', 'إلغاء')}
      onDismiss={() => setIsBlockConfirmOpen(false)}
      onConfirm={async () => {
        if (!selectedEPal) return;
        const changed = await handleBlockUser(selectedEPal.id);
        if (!changed) return;
        setIsBlockConfirmOpen(false);
        if (!blocked) handleBack();
      }} />
  );
}

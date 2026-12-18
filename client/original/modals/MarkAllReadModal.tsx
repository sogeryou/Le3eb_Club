import { useSourceCopy } from '../../i18n/sourceCopy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePresentation } from '../presentationModel';

export function MarkAllReadModal() {
  const localizeStatic = useSourceCopy();
  const {
    unavailable,
    notificationTab,
    markSystemNotificationsRead,
    socialMarkAllRead,
    isMarkReadConfirmOpen,
    setIsMarkReadConfirmOpen,
  } = usePresentation();
  return (
    <ConfirmDialog open={isMarkReadConfirmOpen}
      title={localizeStatic("Mark all as read?", "تحديد كل الإشعارات كمقروءة؟")}
      description={localizeStatic("All notifications in this category will be marked as read.", "سيتم تحديد كل إشعارات هذه الفئة كمقروءة.")}
      cancelLabel={localizeStatic('Cancel', 'إلغاء')}
      onDismiss={() => setIsMarkReadConfirmOpen(false)}
      onConfirm={async () => {
        if (notificationTab === 'SYSTEM') {
          try {
            await markSystemNotificationsRead();
          } finally {
            setIsMarkReadConfirmOpen(false);
          }
          return;
        }
        if (notificationTab === 'SOCIAL') {
          try {
            await socialMarkAllRead.current?.();
          } finally {
            setIsMarkReadConfirmOpen(false);
          }
          return;
        }
        setIsMarkReadConfirmOpen(false);
        unavailable();
      }} />
  );
}

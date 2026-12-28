import { useSourceCopy } from '../../i18n/sourceCopy';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useApp } from '../../app/AppContext';
import { useTicketCopy } from '../ticketCopy';
import { usePresentation } from '../presentationModel';

export function MarkAllReadModal() {
  const localizeStatic = useSourceCopy();
  const ticketCopy = useTicketCopy();
  const { notify } = useApp();
  const {
    notificationTab,
    markSystemNotificationsRead,
    markOrderNotificationsRead,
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
        try {
          if (notificationTab === 'SYSTEM') await markSystemNotificationsRead();
          else if (notificationTab === 'SOCIAL') await socialMarkAllRead.current?.();
          else await markOrderNotificationsRead();
        } catch {
          notify(ticketCopy.genericError);
        } finally {
          setIsMarkReadConfirmOpen(false);
        }
      }} />
  );
}

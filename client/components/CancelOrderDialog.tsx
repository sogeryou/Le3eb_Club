import { useSourceCopy } from '../i18n/sourceCopy';
import { ConfirmDialog } from './ConfirmDialog';

type Props = {
  open: boolean;
  busy: boolean;
  ar: boolean;
  onDismiss: () => void;
  onConfirm: () => void;
};

export function CancelOrderDialog(props: Props) {
  const localizeStatic = useSourceCopy();
  return <ConfirmDialog {...props}
    title={localizeStatic("Cancel Order", "إلغاء الطلب")}
    description={localizeStatic("The buyer will get all held coins back.", "سيسترد المشتري جميع العملات المجمدة.")} />;
}

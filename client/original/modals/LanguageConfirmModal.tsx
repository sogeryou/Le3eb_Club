import { ConfirmDialog } from '../../components/ConfirmDialog';
import { usePresentation } from '../presentationModel';

export function LanguageConfirmModal() {
  const {
    handleBack,
    setLocale,
    t,
    pendingLanguage,
    setPendingLanguage,
    showLanguageConfirm,
    setShowLanguageConfirm,
  } = usePresentation();
  return (
    <ConfirmDialog open={showLanguageConfirm && !!pendingLanguage}
      title={t('changeLanguageTitle')} description={t('changeLanguageDesc')}
      confirmLabel={t('confirm')} cancelLabel={t('cancel')}
      onDismiss={() => {
        setShowLanguageConfirm(false);
        setPendingLanguage(null);
      }}
      onConfirm={() => {
        if (!pendingLanguage) return;
        setLocale(pendingLanguage);
        setPendingLanguage(null);
        setShowLanguageConfirm(false);
        handleBack();
      }} />
  );
}

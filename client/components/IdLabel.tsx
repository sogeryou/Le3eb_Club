import { useI18n } from '../i18n/I18nProvider';

/** Keep the translated prefix separate from the identifier in both text and RTL layout. */
export function IdLabel({ value }: { value: string }) {
  const { t } = useI18n();
  return <span data-id-label="true"><span>{t('search.epalIdPrefix')}</span>{' '}<bdi>{value}</bdi></span>;
}

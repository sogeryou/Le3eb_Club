import { moderationCopy, type ModerationCopy } from '@shared/moderationCopy';
import { useI18n } from '../i18n/I18nProvider';

export * from '@shared/moderationCopy';

export function useModerationCopy(): ModerationCopy {
  return moderationCopy(useI18n().locale);
}

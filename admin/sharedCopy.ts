import { moderationCopy, type ModerationCopy } from '@shared/moderationCopy';
import { ticketCopy, type TicketCopy } from '@shared/ticketCopy';
import { gameLabel, type GameField } from '../shared/gameOptions';
import { regionCopy } from '../client/components/RegionChangePanel';
import { localizeServiceUnit } from '../client/i18n/serviceUnit';
import { useAdminLocale, type AdminLocale } from './adminLocale';
import { regionCardCopy } from './regionTransferCopy';

/**
 * Labels the console shares with the user app (ticket categories, report and takedown reasons,
 * region names, game fields, service units). The app has them in en/ar/tr; Chinese is added
 * here for the console, and only for the parts the console draws.
 */
export function adminTicketCopy(locale: AdminLocale): TicketCopy {
  if (locale !== 'zh') return ticketCopy[locale];
  return {
    ...ticketCopy.en,
    categories: { RECHARGE: '充值', WITHDRAWAL: '提现', ORDER: '订单', REGISTRATION: '注册', PRIVATE_MESSAGE: '私信', GIFTING: '送礼', LAG: '卡顿 / 性能' },
    statuses: { OPEN: '待处理', ASSIGNED: '处理中', RESOLVED: '已解决' },
  };
}

export function adminModerationCopy(locale: AdminLocale): Pick<ModerationCopy, 'takedownReasons' | 'reportReasons'> {
  if (locale !== 'zh') return moderationCopy(locale);
  return {
    takedownReasons: { SPAM: '垃圾信息或广告', NSFW: '露骨或不当内容', HARASSMENT: '骚扰或辱骂', SCAM: '诈骗或欺诈', COPYRIGHT: '侵犯版权', OTHER: '其他违规' },
    reportReasons: { SPAM: '垃圾信息', HARASSMENT: '骚扰', INAPPROPRIATE: '不当内容', OTHER: '其他' },
  };
}

const zhRegion = { ...regionCopy.en, ...regionCardCopy.zh, title: '社区区域', current: '当前区', approve: '通过', reject: '驳回', debt: '退款欠额' };

export function useAdminRegionCopy() {
  const { locale } = useAdminLocale();
  return locale === 'zh' ? zhRegion : regionCopy[locale];
}

const zhGameFields: Record<GameField, string> = { rank: '段位', server: '服务器', role: '位置', platform: '平台', style: '打法风格' };
export const adminGameLabel = (key: string, locale: AdminLocale) =>
  locale === 'zh' ? zhGameFields[key as GameField] ?? key : gameLabel(key, locale);

export const adminServiceUnit = (unit: unknown, locale: AdminLocale) =>
  locale === 'zh' ? (localizeServiceUnit(unit, 'en') === 'match' ? '局' : '小时') : localizeServiceUnit(unit, locale);

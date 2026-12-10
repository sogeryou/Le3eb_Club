import type { Locale } from '../i18n/locale';

const english = {
  profileOptions: 'Profile options',
  chatOptions: 'Chat options',
  block: 'Block',
  unblock: 'Unblock',
  confirmBlock: 'Confirm block?',
  confirmUnblock: 'Confirm unblock?',
  blockEffects: 'You won’t see each other’s posts or services, send messages, or place new orders. Existing orders can still be managed.',
  unblockEffects: 'Previous follows stay removed.',
  messagingUnavailable: 'Messaging is unavailable.',
  back: 'Back',
  confirm: 'Confirm',
};

export function relationshipCopy(locale: Locale | boolean): typeof english {
  if (locale === 'tr') return {
    profileOptions: 'Profil seçenekleri', chatOptions: 'Sohbet seçenekleri', block: 'Engelle', unblock: 'Engeli kaldır',
    confirmBlock: 'Engelleme onaylansın mı?', confirmUnblock: 'Engel kaldırılsın mı?',
    blockEffects: 'Birbirinizin gönderi ve hizmetlerini göremez, mesaj gönderemez veya yeni sipariş veremezsiniz. Mevcut siparişler yönetilebilir.',
    unblockEffects: 'Önceki takipler geri yüklenmez.', messagingUnavailable: 'Mesajlaşma kullanılamıyor.', back: 'Geri', confirm: 'Onayla',
  };
  const ar = locale === true || locale === 'ar';
  return ar ? {
    profileOptions: 'خيارات الملف الشخصي',
    chatOptions: 'خيارات المحادثة',
    block: 'حظر',
    unblock: 'إلغاء الحظر',
    confirmBlock: 'هل تريد تأكيد الحظر؟',
    confirmUnblock: 'هل تريد إلغاء الحظر؟',
    blockEffects: 'لن تتمكنا من رؤية منشورات أو خدمات بعضكما، أو إرسال الرسائل، أو تقديم طلبات جديدة. تظل الطلبات الحالية قابلة للإدارة.',
    unblockEffects: 'لن تُستعاد المتابعات السابقة.',
    messagingUnavailable: 'المراسلة غير متاحة.',
    back: 'رجوع',
    confirm: 'تأكيد',
  } : english;
}

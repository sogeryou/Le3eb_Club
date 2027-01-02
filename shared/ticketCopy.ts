import type { OrderNotificationEvent, SystemNotificationKind, TicketCategory, TicketStatus } from './tickets.js';

/** Support copy shared by the web and the app. */
type Locale = 'en' | 'ar' | 'tr';

export type TicketCopy = {
  pageTitle: string;
  submitTab: string;
  myTicketsTab: string;
  feedbackType: string;
  occurrenceTime: string;
  occurrenceTimePlaceholder: string;
  occurrenceTimeTitle: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  screenshotsLabel: string;
  screenshotsHint: string;
  addScreenshot: string;
  removeImage: string;
  submitButton: string;
  submitting: string;
  submittedToast: string;
  loadingTickets: string;
  loadTicketsFailed: string;
  loadTicketDetailFailed: string;
  retry: string;
  refresh: string;
  emptyTicketsTitle: string;
  emptyTicketsBody: string;
  detailTitle: string;
  submittedAtLabel: string;
  supportBadge: string;
  youBadge: string;
  replyLabel: string;
  replyPlaceholder: string;
  attachImage: string;
  sendReply: string;
  sendingReply: string;
  replySentToast: string;
  resolvedTitle: string;
  resubmit: string;
  closePreview: string;
  imageUnavailable: string;
  invalidFileError: string;
  tooManyFilesError: string;
  storageUnavailableError: string;
  uploadFailedError: string;
  alreadyResolvedError: string;
  genericError: string;
  categories: Record<TicketCategory, string>;
  statuses: Record<TicketStatus, string>;
  systemNotificationsLabel: string;
  systemNotificationsLoading: string;
  systemNotificationsEmpty: string;
  systemNotificationTitles: Record<SystemNotificationKind, string>;
  orderNotificationsLabel: string;
  orderNotificationsEmpty: string;
  /** One line per order event. Buyer and companion both receive every event, so the copy names neither as "you". */
  orderNotificationTitles: Record<OrderNotificationEvent, string>;
  markAllRead: string;
  unreadLabel: string;
};

export const ticketCopy: Record<Locale, TicketCopy> = {
  en: {
    pageTitle: 'Feedback & Support',
    submitTab: 'Submit Feedback',
    myTicketsTab: 'My Feedback',
    feedbackType: 'Feedback Type',
    occurrenceTime: 'Time of Occurrence (Optional)',
    occurrenceTimePlaceholder: 'Select the date the issue occurred',
    occurrenceTimeTitle: 'Occurrence Date',
    descriptionLabel: 'Problem Description (Required)',
    descriptionPlaceholder: 'Please describe the issue in detail...',
    screenshotsLabel: 'Screenshots (Optional)',
    screenshotsHint: 'Up to 3 images (JPEG, PNG, or WebP, max 5 MB each)',
    addScreenshot: 'Add Screenshot',
    removeImage: 'Remove image',
    submitButton: 'Submit Feedback',
    submitting: 'Submitting...',
    submittedToast: 'Feedback submitted',
    loadingTickets: 'Loading your feedback...',
    loadTicketsFailed: 'Could not load your feedback. Try again.',
    loadTicketDetailFailed: 'Could not load ticket details. Try again.',
    retry: 'Retry',
    refresh: 'Refresh',
    emptyTicketsTitle: 'No feedback tickets yet',
    emptyTicketsBody: 'Submit an issue or question and track support replies here.',
    detailTitle: 'Ticket Details',
    submittedAtLabel: 'Submitted',
    supportBadge: 'Support',
    youBadge: 'You',
    replyLabel: 'Follow-up Reply',
    replyPlaceholder: 'Write a follow-up message...',
    attachImage: 'Attach image',
    sendReply: 'Send Reply',
    sendingReply: 'Sending...',
    replySentToast: 'Reply sent',
    resolvedTitle: 'This ticket has been resolved',
    resubmit: 'Submit again',
    closePreview: 'Close preview',
    imageUnavailable: 'Image unavailable',
    invalidFileError: 'Choose JPEG, PNG, or WebP images up to 5 MB each.',
    tooManyFilesError: 'You can attach up to 3 images.',
    storageUnavailableError: 'Image uploads are currently unavailable. Please try again later.',
    uploadFailedError: 'Could not upload the image. Try again.',
    alreadyResolvedError: 'This ticket is already resolved and cannot receive new replies.',
    genericError: 'Could not complete the request. Try again.',
    categories: {
      RECHARGE: 'Recharge',
      WITHDRAWAL: 'Withdrawal',
      ORDER: 'Order',
      REGISTRATION: 'Registration',
      PRIVATE_MESSAGE: 'Private Message',
      GIFTING: 'Gifting',
      LAG: 'Lag / Performance',
    },
    statuses: {
      OPEN: 'Open',
      ASSIGNED: 'In Progress',
      RESOLVED: 'Resolved',
    },
    systemNotificationsLabel: 'System notifications',
    systemNotificationsLoading: 'Loading notifications…',
    systemNotificationsEmpty: 'No system notifications yet.',
    systemNotificationTitles: {
      INCOME_RECOVERED: 'Disputed diamonds recovered',
      INCOME_RELEASED: 'Income review cleared',
      WITHDRAWAL_FAILED: 'Withdrawal failed. Diamonds returned.',
      TICKET_REPLY: 'Support replied to your ticket',
      TICKET_RESOLVED: 'Your support ticket was resolved',
      CONTENT_REMOVED: 'Your content was removed',
      APPEAL_APPROVED: 'Your appeal was approved',
      APPEAL_REJECTED: 'Your appeal was rejected',
      PLAYER_VOICE_REMOVED: 'Your voice greeting was removed',
    },
    orderNotificationsLabel: 'Order notifications',
    orderNotificationsEmpty: 'No order notifications yet.',
    orderNotificationTitles: {
      CREATED: 'New order placed',
      ACCEPTED: 'Order accepted',
      BUYER_READY: 'Buyer is ready to start',
      COMPANION_READY: 'Companion is ready to start',
      IN_SERVICE: 'Order started',
      AWAITING_COMPLETION: 'Service done, waiting for confirmation',
      COMPLETION_REMINDER: 'Auto-confirms within 1 hour',
      COMPLETED: 'Order completed',
      DISPUTED: 'Order is in dispute',
      CANCELLED: 'Order cancelled',
    },
    markAllRead: 'Mark all as read',
    unreadLabel: 'Unread',
  },
  ar: {
    pageTitle: 'الملاحظات والدعم',
    submitTab: 'إرسال ملاحظة',
    myTicketsTab: 'ملاحظاتي',
    feedbackType: 'نوع الملاحظة',
    occurrenceTime: 'وقت حدوث المشكلة (اختياري)',
    occurrenceTimePlaceholder: 'اختر تاريخ حدوث المشكلة',
    occurrenceTimeTitle: 'تاريخ الحدوث',
    descriptionLabel: 'وصف المشكلة (مطلوب)',
    descriptionPlaceholder: 'يرجى وصف المشكلة بالتفصيل...',
    screenshotsLabel: 'لقطات الشاشة (اختياري)',
    screenshotsHint: 'حتى 3 صور (JPEG أو PNG أو WebP، بحد أقصى 5 ميجابايت لكل صورة)',
    addScreenshot: 'إضافة صورة',
    removeImage: 'إزالة الصورة',
    submitButton: 'إرسال الملاحظة',
    submitting: 'جارٍ الإرسال...',
    submittedToast: 'تم إرسال الملاحظة',
    loadingTickets: 'جارٍ تحميل ملاحظاتك...',
    loadTicketsFailed: 'تعذر تحميل ملاحظاتك. حاول مجددًا.',
    loadTicketDetailFailed: 'تعذر تحميل تفاصيل التذكرة. حاول مجددًا.',
    retry: 'إعادة المحاولة',
    refresh: 'تحديث',
    emptyTicketsTitle: 'لا توجد ملاحظات بعد',
    emptyTicketsBody: 'أرسل مشكلتك أو استفسارك وتابع ردود الدعم هنا.',
    detailTitle: 'تفاصيل التذكرة',
    submittedAtLabel: 'تاريخ الإرسال',
    supportBadge: 'فريق الدعم',
    youBadge: 'أنت',
    replyLabel: 'إضافة رد',
    replyPlaceholder: 'اكتب ردًا إضافيًا...',
    attachImage: 'إرفاق صورة',
    sendReply: 'إرسال الرد',
    sendingReply: 'جارٍ الإرسال...',
    replySentToast: 'تم إرسال الرد',
    resolvedTitle: 'تم إغلاق هذه التذكرة',
    resubmit: 'إرسال من جديد',
    closePreview: 'إغلاق المعاينة',
    imageUnavailable: 'الصورة غير متاحة',
    invalidFileError: 'اختر صور JPEG أو PNG أو WebP بحد أقصى 5 ميجابايت لكل صورة.',
    tooManyFilesError: 'يمكنك إرفاق 3 صور كحد أقصى.',
    storageUnavailableError: 'رفع الصور غير متاح حاليًا. يرجى المحاولة لاحقًا.',
    uploadFailedError: 'تعذر رفع الصورة. حاول مجددًا.',
    alreadyResolvedError: 'تم حل هذه التذكرة ولا يمكن إضافة ردود جديدة.',
    genericError: 'تعذر إكمال الطلب. حاول مجددًا.',
    categories: {
      RECHARGE: 'الشحن',
      WITHDRAWAL: 'السحب',
      ORDER: 'الطلبات',
      REGISTRATION: 'التسجيل',
      PRIVATE_MESSAGE: 'الرسائل الخاصة',
      GIFTING: 'الهدايا',
      LAG: 'الأداء والاتصال',
    },
    statuses: {
      OPEN: 'مفتوحة',
      ASSIGNED: 'قيد المعالجة',
      RESOLVED: 'تم الحل',
    },
    systemNotificationsLabel: 'إشعارات النظام',
    systemNotificationsLoading: 'جارٍ تحميل الإشعارات…',
    systemNotificationsEmpty: 'لا توجد إشعارات نظام بعد.',
    systemNotificationTitles: {
      INCOME_RECOVERED: 'تم استرداد الألماس محل النزاع',
      INCOME_RELEASED: 'اكتملت مراجعة الدخل وتم رفع القيد',
      WITHDRAWAL_FAILED: 'تعذّر السحب وأُعيد الألماس.',
      TICKET_REPLY: 'ردّ الدعم على تذكرتك',
      TICKET_RESOLVED: 'تم حل تذكرة الدعم الخاصة بك',
      CONTENT_REMOVED: 'تمت إزالة المحتوى الخاص بك',
      APPEAL_APPROVED: 'تم قبول استئنافك',
      APPEAL_REJECTED: 'تم رفض استئنافك',
      PLAYER_VOICE_REMOVED: 'تمت إزالة تحيتك الصوتية',
    },
    orderNotificationsLabel: 'إشعارات الطلبات',
    orderNotificationsEmpty: 'لا توجد إشعارات طلبات بعد.',
    orderNotificationTitles: {
      CREATED: 'تم إنشاء طلب جديد',
      ACCEPTED: 'تم قبول الطلب',
      BUYER_READY: 'المشتري جاهز للبدء',
      COMPANION_READY: 'الرفيق جاهز للبدء',
      IN_SERVICE: 'بدأ تنفيذ الطلب',
      AWAITING_COMPLETION: 'انتهت الخدمة، بانتظار التأكيد',
      COMPLETION_REMINDER: 'تأكيد تلقائي خلال ساعة',
      COMPLETED: 'اكتمل الطلب',
      DISPUTED: 'الطلب قيد النزاع',
      CANCELLED: 'تم إلغاء الطلب',
    },
    markAllRead: 'تحديد الكل كمقروء',
    unreadLabel: 'غير مقروء',
  },
  tr: {
    pageTitle: 'Geri Bildirim ve Destek',
    submitTab: 'Geri Bildirim Gönder',
    myTicketsTab: 'Geri Bildirimlerim',
    feedbackType: 'Geri Bildirim Türü',
    occurrenceTime: 'Sorunun Oluştuğu Zaman (İsteğe bağlı)',
    occurrenceTimePlaceholder: 'Sorunun oluştuğu tarihi seçin',
    occurrenceTimeTitle: 'Oluşma Tarihi',
    descriptionLabel: 'Sorun Açıklaması (Zorunlu)',
    descriptionPlaceholder: 'Lütfen sorunu ayrıntılı olarak açıklayın...',
    screenshotsLabel: 'Ekran Görüntüleri (İsteğe bağlı)',
    screenshotsHint: 'En fazla 3 görsel (JPEG, PNG veya WebP, her biri en fazla 5 MB)',
    addScreenshot: 'Görsel Ekle',
    removeImage: 'Görseli kaldır',
    submitButton: 'Geri Bildirim Gönder',
    submitting: 'Gönderiliyor...',
    submittedToast: 'Geri bildirim gönderildi',
    loadingTickets: 'Geri bildirimleriniz yükleniyor...',
    loadTicketsFailed: 'Geri bildirimleriniz yüklenemedi. Tekrar deneyin.',
    loadTicketDetailFailed: 'Talep ayrıntıları yüklenemedi. Tekrar deneyin.',
    retry: 'Tekrar Dene',
    refresh: 'Yenile',
    emptyTicketsTitle: 'Henüz geri bildirim talebi yok',
    emptyTicketsBody: 'Bir sorun veya soru gönderin, destek yanıtlarını buradan takip edin.',
    detailTitle: 'Talep Ayrıntıları',
    submittedAtLabel: 'Gönderim',
    supportBadge: 'Destek Ekibi',
    youBadge: 'Siz',
    replyLabel: 'Takip Yanıtı',
    replyPlaceholder: 'Ek bir mesaj yazın...',
    attachImage: 'Görsel ekle',
    sendReply: 'Yanıt Gönder',
    sendingReply: 'Gönderiliyor...',
    replySentToast: 'Yanıt gönderildi',
    resolvedTitle: 'Bu talep çözüldü',
    resubmit: 'Yeniden gönder',
    closePreview: 'Önizlemeyi kapat',
    imageUnavailable: 'Görsel yüklenemedi',
    invalidFileError: 'Her biri en fazla 5 MB olan JPEG, PNG veya WebP görselleri seçin.',
    tooManyFilesError: 'En fazla 3 görsel ekleyebilirsiniz.',
    storageUnavailableError: 'Görsel yükleme şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.',
    uploadFailedError: 'Görsel yüklenemedi. Tekrar deneyin.',
    alreadyResolvedError: 'Bu talep zaten çözüldü ve yeni yanıt kabul etmiyor.',
    genericError: 'İstek tamamlanamadı. Tekrar deneyin.',
    categories: {
      RECHARGE: 'Yükleme',
      WITHDRAWAL: 'Para Çekme',
      ORDER: 'Sipariş',
      REGISTRATION: 'Kayıt',
      PRIVATE_MESSAGE: 'Özel Mesaj',
      GIFTING: 'Hediye Gönderme',
      LAG: 'Gecikme / Performans',
    },
    statuses: {
      OPEN: 'Açık',
      ASSIGNED: 'İşlemde',
      RESOLVED: 'Çözüldü',
    },
    systemNotificationsLabel: 'Sistem bildirimleri',
    systemNotificationsLoading: 'Bildirimler yükleniyor…',
    systemNotificationsEmpty: 'Henüz sistem bildirimi yok.',
    systemNotificationTitles: {
      INCOME_RECOVERED: 'İtirazlı elmaslar geri alındı',
      INCOME_RELEASED: 'Gelir incelemesi kaldırıldı',
      WITHDRAWAL_FAILED: 'Çekim başarısız. Elmaslar iade edildi.',
      TICKET_REPLY: 'Destek ekibi talebinize yanıt verdi',
      TICKET_RESOLVED: 'Destek talebiniz çözüldü',
      CONTENT_REMOVED: 'İçeriğiniz kaldırıldı',
      APPEAL_APPROVED: 'İtirazınız kabul edildi',
      APPEAL_REJECTED: 'İtirazınız reddedildi',
      PLAYER_VOICE_REMOVED: 'Sesli selamlaman kaldırıldı',
    },
    orderNotificationsLabel: 'Sipariş bildirimleri',
    orderNotificationsEmpty: 'Henüz sipariş bildirimi yok.',
    orderNotificationTitles: {
      CREATED: 'Yeni sipariş oluşturuldu',
      ACCEPTED: 'Sipariş kabul edildi',
      BUYER_READY: 'Alıcı başlamaya hazır',
      COMPANION_READY: 'Oyun arkadaşı başlamaya hazır',
      IN_SERVICE: 'Sipariş başladı',
      AWAITING_COMPLETION: 'Hizmet bitti, onay bekleniyor',
      COMPLETION_REMINDER: '1 saat içinde otomatik onaylanır',
      COMPLETED: 'Sipariş tamamlandı',
      DISPUTED: 'Siparişte anlaşmazlık var',
      CANCELLED: 'Sipariş iptal edildi',
    },
    markAllRead: 'Tümünü okundu işaretle',
    unreadLabel: 'Okunmadı',
  },
};

export function formatTicketSubject(subject: string, copy: TicketCopy): string {
  return Object.hasOwn(copy.categories, subject)
    ? copy.categories[subject as TicketCategory]
    : subject;
}

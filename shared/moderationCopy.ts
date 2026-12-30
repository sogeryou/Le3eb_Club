import type { ModerationTakedownReasonCode } from './moderation.js';

// Type-only import above: the app bundler does not resolve `.js` paths to `.ts` files.
// The type keeps this number equal to REPORT_MAX_ATTACHMENTS; the build fails if they differ.
const REPORT_MAX_ATTACHMENTS: typeof import('./moderation.js').REPORT_MAX_ATTACHMENTS = 3;

type Locale = 'en' | 'ar' | 'tr';

export interface ModerationCopy {
  postRemovedTitle: string;
  postRemovedDescription: string;
  commentRemovedTitle: string;
  commentRemovedDescription: string;
  originalPostLabel: string;
  originalCommentLabel: string;
  accountDeletedPost: string;
  accountDeletedComment: string;
  accountDeletedAuthor: string;
  reasonLabel: string;
  supportNoteLabel: string;
  takedownReasons: Record<ModerationTakedownReasonCode, string>;
  appealStatusPending: string;
  appealStatusRejected: string;
  appealStatusApproved: string;
  restoredBadge: string;
  restoredHint: string;
  submitAppeal: string;
  viewAppeal: string;
  appealDialogTitle: string;
  appealDialogHint: string;
  appealReasonLabel: string;
  appealReasonPlaceholder: string;
  appealSubmitting: string;
  appealSubmitAction: string;
  appealSubmittedToast: string;
  appealError: string;
  appealYourReason: string;
  appealReviewNoteLabel: string;
  appealClose: string;
  appealCancel: string;
  evidenceTitle: string;
  evidenceAdd: string;
  evidenceHint: string;
  evidenceUploading: string;
  evidenceInvalidType: string;
  evidenceUploadError: string;
  /** The server refused the attached images (wrong, already used, or not this account's). */
  evidenceRejected: string;
  evidenceRemove: (index: number) => string;
  evidenceCount: (current: number, max: number) => string;
  reportSubmit: string;
  reportSubmitting: string;
  reportReasons: {
    SPAM: string;
    HARASSMENT: string;
    INAPPROPRIATE: string;
    OTHER: string;
  };
}

// The image limit in each language's own digits: 3 / ٣ / 3.
const maxImages = String(REPORT_MAX_ATTACHMENTS);
const maxImagesAr = new Intl.NumberFormat('ar-EG').format(REPORT_MAX_ATTACHMENTS);

const copies: Record<Locale, ModerationCopy> = {
  en: {
    postRemovedTitle: 'Removed for policy violation',
    postRemovedDescription: 'This post is hidden from other users. You can submit an appeal if you believe this was a mistake.',
    commentRemovedTitle: 'Comment removed for policy violation',
    commentRemovedDescription: 'This comment is hidden from other users. You can submit an appeal if you believe this was a mistake.',
    originalPostLabel: 'Original post',
    originalCommentLabel: 'Original comment',
    accountDeletedPost: 'This content was removed after the author deleted their account.',
    accountDeletedComment: 'This comment was removed after the author deleted their account.',
    accountDeletedAuthor: 'Deleted account',
    reasonLabel: 'Reason',
    supportNoteLabel: 'Support note',
    takedownReasons: {
      SPAM: 'Spam or advertising',
      NSFW: 'Explicit or inappropriate content',
      HARASSMENT: 'Harassment or abusive behavior',
      SCAM: 'Scam or fraudulent activity',
      COPYRIGHT: 'Copyright infringement',
      OTHER: 'Other policy violation',
    },
    appealStatusPending: 'Appeal under review',
    appealStatusRejected: 'Appeal rejected',
    appealStatusApproved: 'Appeal approved · Restored',
    restoredBadge: 'Restored after review',
    restoredHint: 'This content is visible to everyone again.',
    submitAppeal: 'Submit appeal',
    viewAppeal: 'View appeal',
    appealDialogTitle: 'Submit moderation appeal',
    appealDialogHint: 'Explain why this content follows our community guidelines. Our moderation team will review your request.',
    appealReasonLabel: 'Appeal reason',
    appealReasonPlaceholder: 'Provide details to help our team review this decision…',
    appealSubmitting: 'Submitting…',
    appealSubmitAction: 'Send appeal',
    appealSubmittedToast: 'Appeal submitted for review.',
    appealError: 'Could not submit appeal. Please try again.',
    appealYourReason: 'Your appeal',
    appealReviewNoteLabel: 'Review note',
    appealClose: 'Close',
    appealCancel: 'Cancel',
    evidenceTitle: 'Evidence images (optional)',
    evidenceAdd: 'Add image',
    evidenceHint: `Up to ${maxImages} JPEG, PNG or WebP images, 5 MB each.`,
    evidenceUploading: 'Uploading image…',
    evidenceInvalidType: `Choose JPEG, PNG or WebP images up to 5 MB each (max ${maxImages}).`,
    evidenceUploadError: 'Could not upload image. Please try again.',
    evidenceRejected: `These images could not be attached. Remove them and add up to ${maxImages} again.`,
    evidenceRemove: index => `Remove image ${index}`,
    evidenceCount: (current, max) => `${current}/${max} images`,
    reportSubmit: 'Submit report',
    reportSubmitting: 'Submitting…',
    reportReasons: {
      SPAM: 'Spam',
      HARASSMENT: 'Harassment',
      INAPPROPRIATE: 'Inappropriate content',
      OTHER: 'Other',
    },
  },
  ar: {
    postRemovedTitle: 'تمت الإزالة لمخالفة السياسات',
    postRemovedDescription: 'هذا المنشور مخفي عن المستخدمين الآخرين. يمكنك تقديم استئناف إذا كنت تعتقد أن الإزالة تمت عن طريق الخطأ.',
    commentRemovedTitle: 'تمت إزالة التعليق لمخالفة السياسات',
    commentRemovedDescription: 'هذا التعليق مخفي عن المستخدمين الآخرين. يمكنك تقديم استئناف إذا كنت تعتقد أن الإزالة تمت عن طريق الخطأ.',
    originalPostLabel: 'المنشور الأصلي',
    originalCommentLabel: 'التعليق الأصلي',
    accountDeletedPost: 'تمت إزالة هذا المحتوى بعد حذف حساب صاحبه.',
    accountDeletedComment: 'تمت إزالة هذا التعليق بعد حذف حساب صاحبه.',
    accountDeletedAuthor: 'حساب محذوف',
    reasonLabel: 'السبب',
    supportNoteLabel: 'ملاحظة الدعم',
    takedownReasons: {
      SPAM: 'محتوى مزعج أو إعلانات غير مصرح بها',
      NSFW: 'محتوى غير لائق أو خادش للحياء',
      HARASSMENT: 'مضايقة أو إساءة لفظية',
      SCAM: 'احتيال أو نشاط مضلل',
      COPYRIGHT: 'انتهاك حقوق الملكية الفكرية',
      OTHER: 'مخالفة أخرى للسياسات',
    },
    appealStatusPending: 'الاستئناف قيد المراجعة',
    appealStatusRejected: 'تم رفض الاستئناف',
    appealStatusApproved: 'تم قبول الاستئناف · تمت الاستعادة',
    restoredBadge: 'تمت الاستعادة بعد المراجعة',
    restoredHint: 'أصبح هذا المحتوى مرئيًا للجميع مرة أخرى.',
    submitAppeal: 'تقديم استئناف',
    viewAppeal: 'عرض الاستئناف',
    appealDialogTitle: 'تقديم استئناف على الإزالة',
    appealDialogHint: 'اشرح سبب التزام هذا المحتوى بإرشادات المجتمع، وسيقوم فريق المراجعة بفحص طلبك.',
    appealReasonLabel: 'سبب الاستئناف',
    appealReasonPlaceholder: 'اكتب التفاصيل التي تساعد الفريق على مراجعة القرار…',
    appealSubmitting: 'جارٍ الإرسال…',
    appealSubmitAction: 'إرسال الاستئناف',
    appealSubmittedToast: 'تم إرسال الاستئناف للمراجعة.',
    appealError: 'تعذّر إرسال الاستئناف. حاول مجددًا.',
    appealYourReason: 'سبب استئنافك',
    appealReviewNoteLabel: 'ملاحظة المراجعة',
    appealClose: 'إغلاق',
    appealCancel: 'إلغاء',
    evidenceTitle: 'صور الإثبات (اختياري)',
    evidenceAdd: 'إضافة صورة',
    evidenceHint: `حتى ${maxImagesAr} صور بصيغة JPEG أو PNG أو WebP، وبحد أقصى ٥ ميغابايت لكل صورة.`,
    evidenceUploading: 'جارٍ رفع الصورة…',
    evidenceInvalidType: `اختر صور JPEG أو PNG أو WebP بحد أقصى ٥ ميغابايت لكل صورة (${maxImagesAr} صور كحد أقصى).`,
    evidenceUploadError: 'تعذّر رفع الصورة. حاول مجددًا.',
    evidenceRejected: `تعذّر إرفاق هذه الصور. احذفها وأضف ${maxImagesAr} صور كحد أقصى من جديد.`,
    evidenceRemove: index => `إزالة الصورة ${index}`,
    evidenceCount: (current, max) => `${current}/${max} صور`,
    reportSubmit: 'إرسال البلاغ',
    reportSubmitting: 'جارٍ الإرسال…',
    reportReasons: {
      SPAM: 'محتوى مزعج',
      HARASSMENT: 'مضايقة',
      INAPPROPRIATE: 'محتوى غير لائق',
      OTHER: 'أخرى',
    },
  },
  tr: {
    postRemovedTitle: 'Politika ihlali nedeniyle kaldırıldı',
    postRemovedDescription: 'Bu gönderi diğer kullanıcılardan gizlendi. Bunun bir hata olduğunu düşünüyorsanız itiraz edebilirsiniz.',
    commentRemovedTitle: 'Yorum politika ihlali nedeniyle kaldırıldı',
    commentRemovedDescription: 'Bu yorum diğer kullanıcılardan gizlendi. Bunun bir hata olduğunu düşünüyorsanız itiraz edebilirsiniz.',
    originalPostLabel: 'Orijinal gönderi',
    originalCommentLabel: 'Orijinal yorum',
    accountDeletedPost: 'Bu içerik, yazarın hesabını silmesinin ardından kaldırıldı.',
    accountDeletedComment: 'Bu yorum, yazarın hesabını silmesinin ardından kaldırıldı.',
    accountDeletedAuthor: 'Silinmiş hesap',
    reasonLabel: 'Neden',
    supportNoteLabel: 'Destek notu',
    takedownReasons: {
      SPAM: 'Spam veya izinsiz reklam',
      NSFW: 'Müstehcen veya uygunsuz içerik',
      HARASSMENT: 'Taciz veya hakaret',
      SCAM: 'Dolandırıcılık veya yanıltıcı faaliyet',
      COPYRIGHT: 'Telif hakkı ihlali',
      OTHER: 'Diğer politika ihlali',
    },
    appealStatusPending: 'İtiraz inceleniyor',
    appealStatusRejected: 'İtiraz reddedildi',
    appealStatusApproved: 'İtiraz onaylandı · Geri yüklendi',
    restoredBadge: 'İnceleme sonrası geri yüklendi',
    restoredHint: 'Bu içerik yeniden herkes tarafından görülebilir.',
    submitAppeal: 'İtiraz gönder',
    viewAppeal: 'İtirazı görüntüle',
    appealDialogTitle: 'Kaldırma kararına itiraz et',
    appealDialogHint: 'Bu içeriğin topluluk kurallarına neden uygun olduğunu açıklayın. Ekibimiz talebinizi inceleyecektir.',
    appealReasonLabel: 'İtiraz nedeni',
    appealReasonPlaceholder: 'Ekibimizin kararı incelemesine yardımcı olacak ayrıntıları yazın…',
    appealSubmitting: 'Gönderiliyor…',
    appealSubmitAction: 'İtirazı gönder',
    appealSubmittedToast: 'İtirazınız inceleme için gönderildi.',
    appealError: 'İtiraz gönderilemedi. Lütfen tekrar deneyin.',
    appealYourReason: 'İtirazınız',
    appealReviewNoteLabel: 'İnceleme notu',
    appealClose: 'Kapat',
    appealCancel: 'İptal',
    evidenceTitle: 'Kanıt görselleri (isteğe bağlı)',
    evidenceAdd: 'Görsel ekle',
    evidenceHint: `En fazla ${maxImages} adet JPEG, PNG veya WebP görsel, her biri en fazla 5 MB.`,
    evidenceUploading: 'Görsel yükleniyor…',
    evidenceInvalidType: `En fazla ${maxImages} adet ve her biri en fazla 5 MB olan JPEG, PNG veya WebP görseller seçin.`,
    evidenceUploadError: 'Görsel yüklenemedi. Lütfen tekrar deneyin.',
    evidenceRejected: `Bu görseller eklenemedi. Kaldırıp en fazla ${maxImages} görseli yeniden ekleyin.`,
    evidenceRemove: index => `${index}. görseli kaldır`,
    evidenceCount: (current, max) => `${current}/${max} görsel`,
    reportSubmit: 'Şikâyeti gönder',
    reportSubmitting: 'Gönderiliyor…',
    reportReasons: {
      SPAM: 'Spam',
      HARASSMENT: 'Taciz',
      INAPPROPRIATE: 'Uygunsuz içerik',
      OTHER: 'Diğer',
    },
  },
};

/** Server answers that mean the attached images were refused, not the report itself. */
export const reportAttachmentErrors: readonly string[] = ['REPORT_ATTACHMENTS_INVALID', 'REPORT_ATTACHMENT_DUPLICATE', 'REPORT_ATTACHMENT_FORBIDDEN'];

export function moderationCopy(locale: Locale): ModerationCopy {
  return copies[locale] ?? copies.en;
}

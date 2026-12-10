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

export function relationshipCopy(ar: boolean): typeof english {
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

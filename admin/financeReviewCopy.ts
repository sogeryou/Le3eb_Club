const en = {
  INCOME_RECOVER: 'Recover held diamonds', INCOME_RELEASE: 'Release review hold', disputed: 'Disputed income', releaseOnly: 'Release only. Check the source and any pending transfer.',
  evidence: 'Internal evidence reference', recorded: 'Evidence logged. Verify the ledger and submit a new request.',
  ADJUST: 'Adjust balance', VOUCHER: 'Grant coins', GIFT: 'Gift refund', ORDER: 'Order refund',
  PENDING: 'Pending second review', VERIFY: 'On hold for manual verification', APPROVED: 'Approved', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn',
  APPROVE: 'Approve', REJECT: 'Reject', WITHDRAW: 'Withdraw request',
  title: 'Financial requests', coins: 'Coins', diamonds: 'Diamonds', source: 'Original transaction ID', reason: 'Reason',
  submit: 'Submit request', sent: 'Request submitted', second: 'A different authorized administrator must review this request. No funds moved.',
  refresh: 'Refresh', retry: 'Check the request status and retry with the same details.', confirm: 'Confirm', cancel: 'Cancel',
  invalid: 'Enter whole amounts and a reason.', refund: 'Refunds follow the original transaction. Verify the buyer ID before approval.',
  by: 'Submitted by', user: 'Account', review: 'Review reason', hold: 'Verify manually. Approval is unavailable.',
};
const zh: typeof en = {
  INCOME_RECOVER: '扣回冻结钻石', INCOME_RELEASE: '放行争议收入', disputed: '争议收入', releaseOnly: '仅可放行，请核实来源及在途转账。',
  evidence: '内部凭证编号', recorded: '凭证已登记。核实原账本后重新申请双审。',
  ADJUST: '调整余额', VOUCHER: '赠送金币', GIFT: '礼物退款', ORDER: '订单退款',
  PENDING: '待另一人复核', VERIFY: '暂停，待人工核实', APPROVED: '已批准', REJECTED: '已拒绝', WITHDRAWN: '已撤回',
  APPROVE: '批准', REJECT: '拒绝', WITHDRAW: '撤回申请',
  title: '账务申请', coins: '金币', diamonds: '钻石', source: '原交易编号', reason: '原因',
  submit: '提交申请', sent: '已提交申请', second: '需要另一名有权管理员复核，资金尚未变动。',
  refresh: '刷新', retry: '请核对申请状态，再用相同内容重试。', confirm: '确认', cancel: '取消',
  invalid: '请填写整数金额和原因。', refund: '退款以原交易为准，批准前请核对买家编号。',
  by: '提交人', user: '账户', review: '处理原因', hold: '请人工核实，暂不可批准。',
};
const ar: typeof en = {
  INCOME_RECOVER: 'استرداد الألماس المجمد', INCOME_RELEASE: 'رفع حجز المراجعة', disputed: 'دخل متنازع عليه', releaseOnly: 'رفع الحجز فقط. تحقق من المصدر والتحويلات المعلقة.',
  evidence: 'مرجع الإثبات الداخلي', recorded: 'تم تسجيل الإثبات. تحقق من السجل ثم قدّم طلبًا جديدًا.',
  ADJUST: 'تعديل الرصيد', VOUCHER: 'منح عملات', GIFT: 'استرداد هدية', ORDER: 'استرداد طلب',
  PENDING: 'بانتظار مراجعة ثانية', VERIFY: 'معلّق للتحقق اليدوي', APPROVED: 'تمت الموافقة', REJECTED: 'مرفوض', WITHDRAWN: 'مسحوب',
  APPROVE: 'موافقة', REJECT: 'رفض', WITHDRAW: 'سحب الطلب',
  title: 'الطلبات المالية', coins: 'العملات', diamonds: 'الماس', source: 'معرّف المعاملة الأصلية', reason: 'السبب',
  submit: 'إرسال الطلب', sent: 'تم إرسال الطلب', second: 'يجب أن يراجع الطلب مسؤول آخر مخوّل. لم يتغير الرصيد.',
  refresh: 'تحديث', retry: 'تحقق من حالة الطلب ثم أعد المحاولة بنفس التفاصيل.', confirm: 'تأكيد', cancel: 'إلغاء',
  invalid: 'أدخل مبالغ صحيحة والسبب.', refund: 'يعتمد الاسترداد على المعاملة الأصلية. تحقق من معرّف المشتري قبل الموافقة.',
  by: 'مقدم الطلب', user: 'الحساب', review: 'سبب القرار', hold: 'يلزم التحقق يدويًا. الموافقة غير متاحة.',
};
const tr: typeof en = {
  INCOME_RECOVER: 'Bloke elmasları geri al', INCOME_RELEASE: 'İnceleme blokesini kaldır', disputed: 'İtirazlı gelir', releaseOnly: 'Yalnızca serbest bırakma. Kaynağı ve bekleyen transferi kontrol edin.',
  evidence: 'Dahili belge numarası', recorded: 'Belge kaydedildi. Defteri doğrulayıp yeniden başvurun.',
  ADJUST: 'Bakiyeyi düzenle', VOUCHER: 'Jeton ver', GIFT: 'Hediye iadesi', ORDER: 'Sipariş iadesi',
  PENDING: 'İkinci inceleme bekleniyor', VERIFY: 'Manuel doğrulama bekleniyor', APPROVED: 'Onaylandı', REJECTED: 'Reddedildi', WITHDRAWN: 'Geri çekildi',
  APPROVE: 'Onayla', REJECT: 'Reddet', WITHDRAW: 'Talebi geri çek',
  title: 'Mali talepler', coins: 'Jeton', diamonds: 'Elmas', source: 'Asıl işlem kimliği', reason: 'Gerekçe',
  submit: 'Talep gönder', sent: 'Talep gönderildi', second: 'Başka bir yetkili yönetici incelemeli. Bakiye değişmedi.',
  refresh: 'Yenile', retry: 'Talep durumunu kontrol edip aynı bilgilerle yeniden deneyin.', confirm: 'Onayla', cancel: 'İptal',
  invalid: 'Tam sayı tutarları ve gerekçeyi girin.', refund: 'İade asıl işleme bağlıdır. Onaylamadan önce alıcının kimliğini kontrol edin.',
  by: 'Gönderen', user: 'Hesap', review: 'Karar gerekçesi', hold: 'Manuel doğrulama gerekli. Onay verilemez.',
};
export const financeReviewCopy = { en, zh, ar, tr };

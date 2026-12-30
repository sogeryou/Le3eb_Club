const en = {
  title: 'Add admin', email: 'Registered email', find: 'Find account', edit: 'Change account',
  hint: 'Use an active personal account with a verified email and a password. Player accounts keep their existing role.',
  choose: 'Choose a role', review: 'Review access', confirm: 'Grant access', back: 'Back', close: 'Close',
  warning: 'Check the email and role. All devices will be signed out. The new admin must sign in with their password.',
  done: 'Admin access granted', next: 'Sign in to /admin with this email and the existing password.',
  failed: 'Could not confirm the result. Look up the account again.',
  roles: {
    FINANCE_ADMIN: ['Finance admin', 'Reconcile payments, review withdrawals and adjust wallets.'],
    RISK_ADMIN: ['Risk admin', 'Review risks, restrict accounts and handle orders.'],
    CONTENT_ADMIN: ['Content admin', 'Manage banners and review players, ratings and reports.'],
    SUPPORT_ADMIN: ['Support', 'View, reply to and resolve support tickets only.'],
  },
  errors: {
    ADMIN_USER_NOT_FOUND: 'No account matches this email.',
    ADMIN_ACCOUNT_UNAVAILABLE: 'Choose an active personal account without a pending closure.',
    ADMIN_SET_PASSWORD: 'Ask the user to set a password in account settings first.',
    ADMIN_VERIFY_EMAIL: 'Ask the user to verify their email first.',
    ADMIN_ALREADY_GRANTED: 'Already an admin. Use the user details to manage their role.',
    ADMIN_SELF_ROLE_CHANGE: 'You cannot change your own role.',
  },
};
const zh: typeof en = {
  title: '新增管理员', email: '注册邮箱', find: '查找账号', edit: '更换账号',
  hint: '仅限已验证邮箱、已设置密码且状态正常的普通账号。陪玩账号保留原身份。',
  choose: '选择角色', review: '核对权限', confirm: '确认开通', back: '返回', close: '关闭',
  warning: '请核对邮箱和角色。开通后，所有设备都会退出登录，新管理员需用原密码重新登录。',
  done: '管理员权限已开通', next: '请用此邮箱和原密码登录 /admin。',
  failed: '暂时无法确认结果，请重新查找账号。',
  roles: {
    FINANCE_ADMIN: ['财务管理员', '财务对账、审核提现、调整钱包余额。'],
    RISK_ADMIN: ['风控管理员', '审核风险事件、限制账号、处理订单。'],
    CONTENT_ADMIN: ['内容管理员', '管理横幅，审核陪玩、评价和举报。'],
    SUPPORT_ADMIN: ['客服', '仅可查看、回复和处理客服工单。'],
  },
  errors: {
    ADMIN_USER_NOT_FOUND: '没有找到使用此邮箱注册的账号。',
    ADMIN_ACCOUNT_UNAVAILABLE: '请选择状态正常、未申请注销的普通账号。',
    ADMIN_SET_PASSWORD: '请先让用户在账号设置里设置密码。',
    ADMIN_VERIFY_EMAIL: '请先让用户验证邮箱。',
    ADMIN_ALREADY_GRANTED: '该账号已是管理员，可在用户详情里调整角色。',
    ADMIN_SELF_ROLE_CHANGE: '不能更改自己的角色。',
  },
};
const ar: typeof en = {
  title: 'إضافة مشرف', email: 'البريد المسجل', find: 'بحث عن الحساب', edit: 'تغيير الحساب',
  hint: 'اختر حسابًا شخصيًا نشطًا ببريد موثّق وكلمة مرور. تبقى حسابات اللاعبين على دورها الحالي.',
  choose: 'اختر الدور', review: 'مراجعة الصلاحيات', confirm: 'تأكيد المنح', back: 'رجوع', close: 'إغلاق',
  warning: 'راجع البريد والدور. سيتم تسجيل الخروج من جميع الأجهزة وعلى المشرف الدخول بكلمة المرور الحالية.',
  done: 'تم منح صلاحيات الإدارة', next: 'استخدم هذا البريد وكلمة المرور الحالية للدخول إلى ‎/admin.',
  failed: 'تعذّر تأكيد النتيجة. ابحث عن الحساب مجددًا.',
  roles: {
    FINANCE_ADMIN: ['مشرف مالي', 'مطابقة المدفوعات ومراجعة السحب وتعديل الأرصدة.'],
    RISK_ADMIN: ['مشرف المخاطر', 'مراجعة المخاطر وتقييد الحسابات ومعالجة الطلبات.'],
    CONTENT_ADMIN: ['مشرف المحتوى', 'إدارة اللافتات ومراجعة اللاعبين والتقييمات والبلاغات.'],
    SUPPORT_ADMIN: ['الدعم', 'عرض تذاكر الدعم والرد عليها وحلّها فقط.'],
  },
  errors: {
    ADMIN_USER_NOT_FOUND: 'لا يوجد حساب بهذا البريد.',
    ADMIN_ACCOUNT_UNAVAILABLE: 'اختر حسابًا شخصيًا نشطًا بلا طلب إغلاق.',
    ADMIN_SET_PASSWORD: 'اطلب من المستخدم تعيين كلمة مرور في الإعدادات أولًا.',
    ADMIN_VERIFY_EMAIL: 'اطلب من المستخدم توثيق البريد أولًا.',
    ADMIN_ALREADY_GRANTED: 'هذا الحساب مشرف بالفعل. يمكنك تغيير الدور في تفاصيل المستخدم.',
    ADMIN_SELF_ROLE_CHANGE: 'لا يمكنك تغيير دورك.',
  },
};
const tr: typeof en = {
  title: 'Yönetici ekle', email: 'Kayıtlı e-posta', find: 'Hesabı bul', edit: 'Hesabı değiştir',
  hint: 'E-postası doğrulanmış, şifreli ve etkin bir kişisel hesap seçin. Oyuncu hesapları mevcut rolünü korur.',
  choose: 'Rol seçin', review: 'Yetkileri incele', confirm: 'Yetki ver', back: 'Geri', close: 'Kapat',
  warning: 'E-postayı ve rolü kontrol edin. Tüm oturumlar kapanır. Yeni yönetici mevcut şifresiyle giriş yapmalıdır.',
  done: 'Yönetici erişimi verildi', next: 'Bu e-posta ve mevcut şifreyle /admin sayfasına giriş yapın.',
  failed: 'Sonuç doğrulanamadı. Hesabı yeniden arayın.',
  roles: {
    FINANCE_ADMIN: ['Finans yöneticisi', 'Ödemeleri kontrol eder, çekimleri inceler ve bakiyeleri düzenler.'],
    RISK_ADMIN: ['Risk yöneticisi', 'Riskleri inceler, hesapları kısıtlar ve siparişleri yönetir.'],
    CONTENT_ADMIN: ['İçerik yöneticisi', 'Afişleri yönetir, oyuncuları, yorumları ve bildirimleri inceler.'],
    SUPPORT_ADMIN: ['Destek', 'Yalnızca destek taleplerini görür, yanıtlar ve çözer.'],
  },
  errors: {
    ADMIN_USER_NOT_FOUND: 'Bu e-postayla kayıtlı hesap yok.',
    ADMIN_ACCOUNT_UNAVAILABLE: 'Kapatma talebi olmayan etkin bir kişisel hesap seçin.',
    ADMIN_SET_PASSWORD: 'Kullanıcı önce ayarlardan şifre belirlemeli.',
    ADMIN_VERIFY_EMAIL: 'Kullanıcı önce e-postasını doğrulamalı.',
    ADMIN_ALREADY_GRANTED: 'Bu hesap zaten yönetici. Rolünü kullanıcı ayrıntılarından değiştirin.',
    ADMIN_SELF_ROLE_CHANGE: 'Kendi rolünüzü değiştiremezsiniz.',
  },
};
export const grantAdminCopy = { en, zh, ar, tr };

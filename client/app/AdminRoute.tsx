import { useEffect } from 'react';
import AdminWorkbench from '../../admin/AdminWorkbench';
import { AdminI18nProvider, AdminLanguagePicker } from '../../admin/adminLocale';
import { useI18n } from '../i18n/I18nProvider';
import { AuthModal } from '../components/auth/AuthModal';
import { useApp } from './AppContext';
import { AppToast } from '../components/ui/Toast';

/** The console has its own language list (the app's three and Chinese), so it sits in its own provider. */
export function AdminRoute() {
  return <AdminI18nProvider><AdminRouteBody /></AdminI18nProvider>;
}

function AdminRouteBody() {
  const { t } = useI18n();
  const {
    t: appT,
    isAuthenticated,
    authUser,
    authToken,
    authSessionReady,
    showAuthModal,
    setShowAuthModal,
    authMode,
    setAuthMode,
    authLoginMethod,
    setAuthLoginMethod,
    authEmail,
    setAuthEmail,
    authPassword,
    setAuthPassword,
    authEmailCode,
    setAuthEmailCode,
    authCodeCooldown,
    authCodeSending,
    authUsername,
    setAuthUsername,
    authStatus,
    openAdminAuthModal,
    handleSendAuthEmailCode,
    handleAuthSubmit,
    handleLogout,
    notify,
    toastMessage,
  } = useApp();

  useEffect(() => {
    if (!authSessionReady) return;
    if (!isAuthenticated) {
      openAdminAuthModal();
    }
  }, [authSessionReady, isAuthenticated, openAdminAuthModal]);

  useEffect(() => {
    if (!authSessionReady || !isAuthenticated || !authUser) return;
    if (authUser.role !== 'ADMIN') {
      notify(t('admin.login.notAdmin'));
      window.location.replace('/');
    }
  }, [authSessionReady, isAuthenticated, authUser, notify, t]);

  const isAdmin = Boolean(isAuthenticated && authToken && authUser?.role === 'ADMIN');

  if (!authSessionReady) {
    return (
      <div className="min-h-screen bg-[#0f071a] text-white font-sans flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="relative min-h-screen bg-[#0f071a] text-white font-sans selection:bg-purple-500/30 flex flex-col items-center justify-center p-6">
        <AdminLanguagePicker className="absolute top-4 end-4 rounded-xl border border-white/15 bg-[#130d1c] px-3 py-2 text-sm text-gray-100" />
        <div className="max-w-md w-full text-center space-y-3 mb-6">
          <p className="text-[10px] uppercase tracking-[0.35em] text-purple-300/80 font-bold">{t('admin.shell.console')}</p>
          <h1 className="text-2xl font-black tracking-tight">{t('admin.login.title')}</h1>
          <p className="text-sm text-gray-400">{t('admin.login.viaUserAppHint')}</p>
        </div>
        <AuthModal
          show={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          authMode={authMode}
          setAuthMode={setAuthMode}
          authLoginMethod={authLoginMethod}
          setAuthLoginMethod={setAuthLoginMethod}
          authEmail={authEmail}
          setAuthEmail={setAuthEmail}
          authPassword={authPassword}
          setAuthPassword={setAuthPassword}
          authEmailCode={authEmailCode}
          setAuthEmailCode={setAuthEmailCode}
          authCodeCooldown={authCodeCooldown}
          authCodeSending={authCodeSending}
          authUsername={authUsername}
          setAuthUsername={setAuthUsername}
          authStatus={authStatus === appT('admin.login.viaUserAppHint') ? '' : authStatus /* the opening hint is shown in the console's language through hintKey */}
          onSendEmailCode={handleSendAuthEmailCode}
          onSubmit={handleAuthSubmit}
          t={t}
          adminOnly
          allowClose={false}
          titleKey="admin.login.title"
          hintKey="admin.login.viaUserAppHint"
        />
        {toastMessage && <AppToast message={toastMessage} placement="bottom-6" />}
      </div>
    );
  }

  return (
    <>
      <AdminWorkbench
        token={authToken!}
        adminEmail={authUser!.email}
        permissions={authUser!.permissions ?? []}
        roleTemplate={authUser!.adminRoleTemplate}
        adminId={authUser!.id}
        onLogout={handleLogout}
      />
      {toastMessage && <AppToast message={toastMessage} placement="bottom-6" />}
    </>
  );
}

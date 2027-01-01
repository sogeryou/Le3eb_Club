import type { Locale } from './locale';
import { agencyAr, agencyEn, agencyTr, type AgencyMessageKey } from './agencyMessages';
import { playerAr, playerEn, playerTr, type PlayerMessageKey } from './playerMessages';

export type MessageKey =
  | 'home.search'
  | 'home.trendingRealms'
  | 'home.legendEPals'
  | 'home.moreEPals'
  | 'home.viewAll'
  | 'home.loadingMore'
  | 'common.loading'
  | 'auth.loginRequired'
  | 'auth.loginRequiredFeature'
  | 'auth.loggedOut'
  | 'auth.loggingIn'
  | 'auth.registering'
  | 'auth.loggedIn'
  | 'auth.welcomeTitle'
  | 'auth.welcomeBody'
  | 'auth.goToLogin'
  | 'auth.register'
  | 'auth.registerPrompt'
  | 'auth.modalLogin'
  | 'auth.modalRegister'
  | 'auth.modalContinueHint'
  | 'auth.usernamePlaceholder'
  | 'auth.emailPlaceholder'
  | 'auth.passwordPlaceholder'
  | 'auth.passwordLogin'
  | 'auth.emailCodeLogin'
  | 'auth.emailCodePlaceholder'
  | 'auth.sendCode'
  | 'auth.resendCodeIn'
  | 'auth.sendingCode'
  | 'auth.codeSent'
  | 'auth.emailRequired'
  | 'auth.createAccount'
  | 'auth.noAccountRegister'
  | 'auth.haveAccountLogin'
  | 'admin.status.ready'
  | 'admin.status.sessionExpired'
  | 'admin.status.loggingIn'
  | 'admin.status.readyAfterLogin'
  | 'admin.status.loginDashboardLoadFailed'
  | 'admin.status.loggedOut'
  | 'admin.status.dataReportLoadFailed'
  | 'admin.status.processingWithdrawal'
  | 'admin.status.withdrawalApproved'
  | 'admin.status.withdrawalRejected'
  | 'admin.status.processingReport'
  | 'admin.status.reportResolved'
  | 'admin.status.reportDismissed'
  | 'admin.status.invalidServiceJson'
  | 'admin.status.fillWalletDelta'
  | 'admin.status.adjustDone'
  | 'admin.status.adjustFailed'
  | 'admin.status.voucherIssued'
  | 'admin.status.voucherIssueFailed'
  | 'admin.status.accountStatusUpdated'
  | 'admin.status.updateFailed'
  | 'admin.status.profileUpdated'
  | 'admin.status.operationFailed'
  | 'admin.status.runCompleted'
  | 'admin.ops.resolveRiskEvent'
  | 'admin.ops.updateAdminTemplate'
  | 'admin.ops.updateCompanionServices'
  | 'admin.ops.filterAuditLogs'
  | 'admin.ops.loadMoreAudit'
  | 'admin.ops.exportAuditCsv'
  | 'admin.login.title'
  | 'admin.login.subtitle'
  | 'admin.login.emailPlaceholder'
  | 'admin.login.passwordPlaceholder'
  | 'admin.login.submit'
  | 'admin.login.viaUserAppHint'
  | 'admin.login.notAdmin'
  | 'admin.shell.title'
  | 'admin.shell.localWorkbench'
  | 'admin.shell.console'
  | 'admin.shell.userSide'
  | 'admin.shell.logout'
  | 'admin.shell.notifications'
  | 'admin.nav.dashboard'
  | 'admin.nav.users'
  | 'admin.nav.withdrawals'
  | 'admin.nav.diamondPolicy'
  | 'admin.nav.reports'
  | 'admin.nav.tickets'
  | 'admin.nav.data'
  | 'admin.nav.companions'
  | 'admin.nav.orders'
  | 'admin.nav.banners'
  | 'admin.nav.reviews'
  | 'admin.nav.risks'
  | 'admin.nav.finance'
  | 'admin.nav.refunds'
  | 'admin.nav.audit'
  | 'settings.general'
  | 'settings.language'
  | 'settings.pushNotifications'
  | 'settings.clearCache'
  | 'settings.cacheCleared'
  | 'settings.title'
  | 'settings.accountSection'
  | 'settings.editProfile'
  | 'settings.changePassword'
  | 'settings.linkedAccounts'
  | 'settings.about'
  | 'settings.privacyPolicy'
  | 'settings.termsOfService'
  | 'settings.versionLabel'
  | 'settings.logout'
  | 'ranking.title'
  | 'ranking.refreshing'
  | 'ranking.byScore'
  | 'ranking.byRating'
  | 'ranking.byCompleted'
  | 'ranking.noData'
  | 'ranking.scoreLine'
  | 'ranking.completionRate'
  | 'ranking.viewTop10'
  | 'ranking.loadFailed'
  | 'ranking.top10ModalTitle'
  | 'ranking.modalDetailLine'
  | 'ranking.modalScoreLabel'
  | 'ranking.showBreakdown'
  | 'ranking.hideBreakdown'
  | 'ranking.formulaLabel'
  | 'ranking.formulaExpression'
  | 'ranking.breakdownQuality'
  | 'ranking.breakdownVolume'
  | 'ranking.breakdownFulfillment'
  | 'ranking.breakdownRevenue'
  | 'ranking.breakdownRisk'
  | 'me.walletBalance'
  | 'me.accountManagement'
  | 'me.myOrders'
  | 'me.myOrdersSubtitle'
  | 'me.playerProfile'
  | 'me.playerProfileSubtitle'
  | 'me.onlineStatus'
  | 'me.onlineVisible'
  | 'me.onlineHidden'
  | 'me.becomePlayer'
  | 'me.earnDiamonds'
  | 'me.supportSecurity'
  | 'me.menuSettings'
  | 'me.menuAccountSecurity'
  | 'me.menuHelp'
  | 'me.menuGuidelines'
  | 'me.adjustStatus'
  | 'me.statusOnline'
  | 'me.statusOffline'
  | 'me.statusPlaying'
  | 'me.statusResting'
  | 'me.cancel'
  | 'orders.tabAll'
  | 'orders.tabPending'
  | 'orders.tabOngoing'
  | 'orders.tabCompleted'
  | 'apply.stepOf'
  | 'nav.home'
  | 'nav.community'
  | 'nav.im'
  | 'nav.me'
  | 'apply.pendingTitle'
  | 'apply.pendingBody'
  | 'apply.backToProfile'
  | 'apply.chooseGameTitle'
  | 'apply.chooseGameSubtitle'
  | 'apply.searchGamesPlaceholder'
  | 'apply.tabGames'
  | 'apply.tabChill'
  | 'apply.gameConfigTitle'
  | 'apply.gameConfigSubtitle'
  | 'apply.fieldRank'
  | 'apply.selectRank'
  | 'apply.modalRankTitle'
  | 'apply.fieldMainPosition'
  | 'apply.selectPosition'
  | 'apply.modalPositionTitle'
  | 'apply.fieldServer'
  | 'apply.selectServer'
  | 'apply.modalServerTitle'
  | 'apply.fieldPlatform'
  | 'apply.selectPlatform'
  | 'apply.modalPlatformTitle'
  | 'apply.fieldStyle'
  | 'apply.stylePlaceholder'
  | 'apply.fieldIntro'
  | 'apply.introPlaceholder'
  | 'apply.fieldScreenshot'
  | 'apply.addScreenshot'
  | 'apply.step3Title'
  | 'apply.step3Subtitle'
  | 'apply.voiceRecording'
  | 'apply.voiceRecorded'
  | 'apply.voiceRecordPrompt'
  | 'apply.voiceMaxSeconds'
  | 'apply.startRecording'
  | 'apply.done'
  | 'apply.reRecord'
  | 'apply.saved'
  | 'apply.coverImage'
  | 'apply.uploadCover'
  | 'apply.coverPortraitHint'
  | 'apply.coverIntro'
  | 'apply.coverIntroPlaceholder'
  | 'apply.step4Title'
  | 'apply.step4Subtitle'
  | 'apply.serviceName'
  | 'apply.serviceNamePlaceholder'
  | 'apply.priceCoins'
  | 'apply.unitLabel'
  | 'apply.unitPerGame'
  | 'apply.unitPerHour'
  | 'apply.unitPerRound'
  | 'apply.nextStep'
  | 'apply.submitApplication'
  | 'apply.submittedAlert'
  | 'apply.promoPlaceholderDays'
  | 'apply.promoPlaceholderQty'
  | 'apply.limitNone'
  | 'apply.limitTime'
  | 'apply.limitQty'
  | 'apply.categoryTitle'
  | 'apply.categoryHeading'
  | 'apply.categorySubtitle'
  | 'apply.detailsTitle'
  | 'apply.detailsRankLevel'
  | 'apply.detailsRankPlaceholder'
  | 'apply.detailsPlatform'
  | 'apply.detailsStyle'
  | 'apply.detailsStylePlaceholder'
  | 'apply.detailsPricePerHour'
  | 'apply.detailsDiscount'
  | 'apply.detailsSubmit'
  | 'order.confirmTitle'
  | 'order.serviceType'
  | 'order.quantity'
  | 'order.selectUnits'
  | 'order.totalUnits'
  | 'order.priceSummary'
  | 'order.subtotal'
  | 'order.coupon'
  | 'order.selectCoupon'
  | 'order.noCoupons'
  | 'order.discount'
  | 'order.finalPrice'
  | 'order.payStart'
  | 'order.couponModalTitle'
  | 'order.close'
  | 'order.noCouponOption'
  | 'search.placeholderByIdOrName'
  | 'search.forEpalsTitle'
  | 'search.forEpalsSubtitle'
  | 'search.noResultsForQuery'
  | 'search.resultsHeading'
  | 'search.epalIdPrefix'
  | 'search.epalIdLabel'
  | 'community.selectTitle'
  | 'community.tabTrending'
  | 'community.tabLatest'
  | 'community.feedFollowing'
  | 'community.follow'
  | 'community.following'
  | 'community.gift'
  | 'community.noPostsTitle'
  | 'community.noPostsFollowingHint'
  | 'community.noPostsGenericHint'
  | 'category.servicesTitle'
  | 'category.tabChilling'
  | 'category.tabFavorite'
  | 'category.noGamesForQuery'
  | 'category.noFavoritesYet'
  | 'category.noResultsForSearch'
  | 'im.tabMessage'
  | 'im.tabFriends'
  | 'im.tabOrder'
  | 'im.noMutualFollowers'
  | 'im.mutualFollowerLine'
  | 'im.online'
  | 'im.typeMessagePlaceholder'
  | 'contacts.title'
  | 'contacts.tabFriends'
  | 'contacts.tabFollowing'
  | 'contacts.tabFollowers'
  | 'contacts.emptyFriends'
  | 'contacts.emptyFollowing'
  | 'contacts.emptyFollowers'
  | 'contacts.mutual'
  | AgencyMessageKey
  | PlayerMessageKey;

type MessageDict = Record<MessageKey, string>;

const en: MessageDict = {
  'home.search': 'Search',
  'home.trendingRealms': 'Trending Realms',
  'home.legendEPals': 'Legend Companions',
  'home.moreEPals': 'More Companions',
  'home.viewAll': 'View All',
  'home.loadingMore': 'Loading more...',
  'common.loading': 'Loading…',
  'auth.loginRequired': 'Please log in to continue',
  'auth.loginRequiredFeature': 'Please log in before using this feature',
  'auth.loggedOut': 'Logged out',
  'auth.loggingIn': 'Logging in...',
  'auth.registering': 'Registering...',
  'auth.loggedIn': 'Logged in',
  'auth.welcomeTitle': 'Welcome',
  'auth.welcomeBody': 'You are currently not logged in. Log in to access personal center and account actions.',
  'auth.goToLogin': 'Go to Login',
  'auth.register': 'Register',
  'auth.registerPrompt': 'Create an account to continue',
  'auth.modalLogin': 'Login',
  'auth.modalRegister': 'Register',
  'auth.modalContinueHint': 'Use your account to continue.',
  'auth.usernamePlaceholder': 'username',
  'auth.emailPlaceholder': 'email',
  'auth.passwordPlaceholder': 'password',
  'auth.passwordLogin': 'Password',
  'auth.emailCodeLogin': 'Email code',
  'auth.emailCodePlaceholder': 'verification code',
  'auth.sendCode': 'Send code',
  'auth.resendCodeIn': 'Resend in {seconds}s',
  'auth.sendingCode': 'Sending code...',
  'auth.codeSent': 'Code sent',
  'auth.emailRequired': 'Please enter your email first',
  'auth.createAccount': 'Create account',
  'auth.noAccountRegister': 'No account? Register now',
  'auth.haveAccountLogin': 'Already have an account? Log in',
  'admin.status.ready': 'Ready',
  'admin.status.sessionExpired': 'Session expired, please log in again',
  'admin.status.loggingIn': 'Signing in...',
  'admin.status.readyAfterLogin': 'Ready',
  'admin.status.loginDashboardLoadFailed': 'Logged in, but dashboard load failed: {message}',
  'admin.status.loggedOut': 'Logged out',
  'admin.status.dataReportLoadFailed': 'Data report load failed',
  'admin.status.processingWithdrawal': 'Processing withdrawal...',
  'admin.status.withdrawalApproved': 'Withdrawal approved',
  'admin.status.withdrawalRejected': 'Withdrawal rejected',
  'admin.status.processingReport': 'Processing report...',
  'admin.status.reportResolved': 'Report resolved',
  'admin.status.reportDismissed': 'Report dismissed',
  'admin.status.invalidServiceJson': 'Invalid services JSON',
  'admin.status.fillWalletDelta': 'Please enter coin or diamond delta',
  'admin.status.adjustDone': 'Wallet adjustment completed',
  'admin.status.adjustFailed': 'Wallet adjustment failed',
  'admin.status.voucherIssued': 'Voucher issued',
  'admin.status.voucherIssueFailed': 'Voucher issue failed',
  'admin.status.accountStatusUpdated': 'Account status updated',
  'admin.status.updateFailed': 'Update failed',
  'admin.status.profileUpdated': 'Profile updated',
  'admin.status.operationFailed': 'Operation failed',
  'admin.status.runCompleted': '{label} · completed',
  'admin.ops.resolveRiskEvent': 'Resolve risk event',
  'admin.ops.updateAdminTemplate': 'Update admin role template',
  'admin.ops.updateCompanionServices': 'Update companion services',
  'admin.ops.filterAuditLogs': 'Filter audit logs',
  'admin.ops.loadMoreAudit': 'Load more audit logs',
  'admin.ops.exportAuditCsv': 'Export audit CSV',
  'admin.login.title': 'Admin Login',
  'admin.login.subtitle': 'Unified entry for authentication, moderation, risk control, finance, and audit.',
  'admin.login.emailPlaceholder': 'Admin email',
  'admin.login.passwordPlaceholder': 'Password',
  'admin.login.submit': 'Sign In',
  'admin.login.viaUserAppHint': 'Sign in with your admin account using the same login as the user app.',
  'admin.login.notAdmin': 'This account does not have admin access.',
  'admin.shell.title': 'Admin Workspace',
  'admin.shell.localWorkbench': 'Local workbench - operations debug only',
  'admin.shell.console': 'Le3eb Console',
  'admin.shell.userSide': 'User App',
  'admin.shell.logout': 'Logout',
  'admin.shell.notifications': 'Notifications',
  'admin.nav.dashboard': 'Dashboard',
  'admin.nav.users': 'User Management',
  'admin.nav.withdrawals': 'Withdrawal Review',
  'admin.nav.diamondPolicy': 'Diamond Policy',
  'admin.nav.reports': 'Report Review',
  'admin.nav.tickets': 'Support Tickets',
  'admin.nav.data': 'Data Reports',
  'admin.nav.companions': 'Companion Review',
  'admin.nav.orders': 'Order Management',
  'admin.nav.banners': 'Home Banners',
  'admin.nav.reviews': 'Review Moderation',
  'admin.nav.risks': 'Risk Events',
  'admin.nav.finance': 'Finance Reconciliation',
  'admin.nav.refunds': 'Refunds and Chargebacks',
  'admin.nav.audit': 'Audit Logs',
  'settings.general': 'General',
  'settings.language': 'Language',
  'settings.pushNotifications': 'Push Notifications',
  'settings.clearCache': 'Clear Cache',
  'settings.cacheCleared': 'Cache cleared successfully!',
  'settings.title': 'Settings',
  'settings.accountSection': 'Account',
  'settings.editProfile': 'Edit Profile',
  'settings.changePassword': 'Change Password',
  'settings.linkedAccounts': 'Linked Accounts',
  'settings.about': 'About',
  'settings.privacyPolicy': 'Privacy Policy',
  'settings.termsOfService': 'Terms of Service',
  'settings.versionLabel': 'Version',
  'settings.logout': 'Logout Account',
  'ranking.title': 'Companion Rankings',
  'ranking.refreshing': 'Refreshing...',
  'ranking.byScore': 'By Score',
  'ranking.byRating': 'By Rating',
  'ranking.byCompleted': 'By Completed',
  'ranking.noData': 'No ranking data available yet.',
  'ranking.scoreLine': 'Score {score} · {poolTag} · {completed} completed',
  'ranking.completionRate': '{rate}% completion',
  'ranking.viewTop10': 'View Top 10',
  'ranking.loadFailed': 'Failed to load rankings',
  'ranking.top10ModalTitle': 'Top 10 Rankings',
  'ranking.modalDetailLine': '{poolTag} · ★ {rating} · {completed} completed · {completionPct}% completion',
  'ranking.modalScoreLabel': 'Score {score}',
  'ranking.showBreakdown': 'Show score breakdown',
  'ranking.hideBreakdown': 'Hide score breakdown',
  'ranking.formulaLabel': 'Formula:',
  'ranking.formulaExpression': 'score = quality + volume + fulfillment + revenue - riskPenalty',
  'ranking.breakdownQuality': 'Quality:',
  'ranking.breakdownVolume': 'Volume:',
  'ranking.breakdownFulfillment': 'Fulfillment:',
  'ranking.breakdownRevenue': 'Revenue:',
  'ranking.breakdownRisk': 'Risk Penalty:',
  'me.walletBalance': 'Wallet Balance',
  'me.accountManagement': 'Account Management',
  'me.myOrders': 'My Orders',
  'me.myOrdersSubtitle': 'Manage your service history',
  'me.playerProfile': 'Player Profile',
  'me.playerProfileSubtitle': 'Manage your services & price',
  'me.onlineStatus': 'Online Status',
  'me.onlineVisible': 'Visible to customers',
  'me.onlineHidden': 'Hidden from list',
  'me.becomePlayer': 'Become a Player',
  'me.earnDiamonds': 'Earn Diamonds Now',
  'me.supportSecurity': 'Support & Security',
  'me.menuSettings': 'Settings',
  'me.menuAccountSecurity': 'Account Security',
  'me.menuHelp': 'Help & Support',
  'me.menuGuidelines': 'Community Guidelines',
  'me.adjustStatus': 'Adjust Status',
  'me.statusOnline': 'Online',
  'me.statusOffline': 'Offline',
  'me.statusPlaying': 'Playing',
  'me.statusResting': 'Resting',
  'me.cancel': 'Cancel',
  'orders.tabAll': 'All',
  'orders.tabPending': 'Pending',
  'orders.tabOngoing': 'Ongoing',
  'orders.tabCompleted': 'Completed',
  'apply.stepOf': 'Step {current} of {total}',
  'nav.home': 'Home',
  'nav.community': 'Community',
  'nav.im': 'Messages',
  'nav.me': 'Me',
  'apply.pendingTitle': 'Application Pending',
  'apply.pendingBody':
    'Our team is reviewing your application. This usually takes 24-48 hours. We will notify you once approved!',
  'apply.backToProfile': 'Back to Profile',
  'apply.chooseGameTitle': 'Choose Your Game',
  'apply.chooseGameSubtitle': 'Select the main game you want to provide services for.',
  'apply.searchGamesPlaceholder': 'Search games...',
  'apply.tabGames': 'Games',
  'apply.tabChill': 'Chill',
  'apply.gameConfigTitle': 'Game Configuration',
  'apply.gameConfigSubtitle': 'Configure your {gameName} details.',
  'apply.fieldRank': 'Rank',
  'apply.selectRank': 'Select Rank',
  'apply.modalRankTitle': 'Select Rank',
  'apply.fieldMainPosition': 'Main Position',
  'apply.selectPosition': 'Select Position',
  'apply.modalPositionTitle': 'Select Position',
  'apply.fieldServer': 'Server',
  'apply.selectServer': 'Select Server',
  'apply.modalServerTitle': 'Select Server',
  'apply.fieldPlatform': 'Platform',
  'apply.selectPlatform': 'Select Platform',
  'apply.modalPlatformTitle': 'Select Platform',
  'apply.fieldStyle': 'Style',
  'apply.stylePlaceholder': 'e.g. Aggressive, Strategic, Chill',
  'apply.fieldIntro': 'Introduction',
  'apply.introPlaceholder': 'Tell users about your skills and playstyle...',
  'apply.fieldScreenshot': 'Game Screenshot',
  'apply.addScreenshot': 'Add Game Screenshot',
  'apply.step3Title': 'Voice & Cover',
  'apply.step3Subtitle': 'Make your profile stand out with a voice recording and a great cover.',
  'apply.voiceRecording': 'Voice Recording',
  'apply.voiceRecorded': 'Greeting Recorded',
  'apply.voiceRecordPrompt': 'Record your greeting',
  'apply.voiceMaxSeconds': 'Max 30 seconds',
  'apply.startRecording': 'Start Recording',
  'apply.done': 'Done',
  'apply.reRecord': 'Re-record',
  'apply.saved': 'Saved',
  'apply.coverImage': 'Cover Image',
  'apply.uploadCover': 'Upload Cover',
  'apply.coverPortraitHint': 'Portrait recommended',
  'apply.coverIntro': 'Cover Intro',
  'apply.coverIntroPlaceholder': 'A short catchy intro for your cover...',
  'apply.step4Title': 'Service & Pricing',
  'apply.step4Subtitle': 'Set your service name, price, and optional promotions.',
  'apply.serviceName': 'Service Name',
  'apply.serviceNamePlaceholder': 'e.g. Pro Carry Service',
  'apply.priceCoins': 'Price (Coins)',
  'apply.unitLabel': 'Unit',
  'apply.unitPerGame': 'Per Game',
  'apply.unitPerHour': 'Per Hour',
  'apply.unitPerRound': 'Per Round',
  'apply.nextStep': 'Next Step',
  'apply.submitApplication': 'Submit Application',
  'apply.submittedAlert': 'Application submitted successfully!',
  'apply.promoPlaceholderDays': 'Days',
  'apply.promoPlaceholderQty': 'Quantity',
  'apply.limitNone': 'None',
  'apply.limitTime': 'Time',
  'apply.limitQty': 'Qty',
  'apply.categoryTitle': 'Select Category',
  'apply.categoryHeading': 'Service Category',
  'apply.categorySubtitle': 'What kind of service will you provide for {gameName}?',
  'apply.detailsTitle': 'Service Details',
  'apply.detailsRankLevel': 'Rank / Level',
  'apply.detailsRankPlaceholder': 'e.g. Diamond IV, Level 100',
  'apply.detailsPlatform': 'Platform',
  'apply.detailsStyle': 'Style',
  'apply.detailsStylePlaceholder': 'e.g. Aggressive, Chill, Pro',
  'apply.detailsPricePerHour': 'Price (Coins/hr)',
  'apply.detailsDiscount': 'Discount (%)',
  'apply.detailsSubmit': 'Submit Application',
  'order.confirmTitle': 'Confirm Order',
  'order.serviceType': 'Service Type',
  'order.quantity': 'Quantity',
  'order.selectUnits': 'Select Units',
  'order.totalUnits': 'Total: {quantity}',
  'order.priceSummary': 'Price Summary',
  'order.subtotal': 'Subtotal',
  'order.coupon': 'Coupon',
  'order.selectCoupon': 'Select coupon',
  'order.noCoupons': 'No Available Coupons',
  'order.discount': 'Discount',
  'order.finalPrice': 'Final Price',
  'order.payStart': 'Pay & Start',
  'order.couponModalTitle': 'Select Coupon',
  'order.close': 'Close',
  'order.noCouponOption': "Don't use coupon",
  'search.placeholderByIdOrName': 'Search by ID or Name',
  'search.forEpalsTitle': 'Search for Companions',
  'search.forEpalsSubtitle': 'Enter an ID or nickname to find someone',
  'search.noResultsForQuery': 'No results found for "{query}"',
  'search.resultsHeading': 'Search Results',
  'search.epalIdPrefix': 'ID:',
  'search.epalIdLabel': 'ID',
  'community.selectTitle': 'Select Community',
  'community.tabTrending': 'Trending',
  'community.tabLatest': 'Latest',
  'community.feedFollowing': 'Following',
  'community.follow': 'Follow',
  'community.following': 'Following',
  'community.gift': 'Gift',
  'community.noPostsTitle': 'No posts found',
  'community.noPostsFollowingHint': "You haven't followed anyone yet or they haven't posted.",
  'community.noPostsGenericHint': 'Try exploring other tabs or categories.',
  'category.servicesTitle': 'Services',
  'category.tabChilling': 'Chilling',
  'category.tabFavorite': 'Favorite',
  'category.noGamesForQuery': 'No games found for "{query}"',
  'category.noFavoritesYet': 'No favorites yet',
  'category.noResultsForSearch': 'No results found',
  'im.tabMessage': 'Message',
  'im.tabFriends': 'Friends',
  'im.tabOrder': 'Order',
  'im.noMutualFollowers': 'No mutual followers found',
  'im.mutualFollowerLine': 'Mutual follower • {game}',
  'im.online': 'Online',
  'im.typeMessagePlaceholder': 'Type a message...',
  'contacts.title': 'Contacts',
  'contacts.tabFriends': 'Friends',
  'contacts.tabFollowing': 'Following',
  'contacts.tabFollowers': 'Followers',
  'contacts.emptyFriends': 'No friends yet',
  'contacts.emptyFollowing': 'No following yet',
  'contacts.emptyFollowers': 'No followers yet',
  'contacts.mutual': 'Mutual',
  ...agencyEn,
  ...playerEn,
};

const ar: MessageDict = {
  ...en,
  'home.search': 'بحث',
  'home.trendingRealms': 'العوالم الرائجة',
  'home.legendEPals': 'رفاق أسطوريون',
  'home.moreEPals': 'رفاق أكثر',
  'home.viewAll': 'عرض الكل',
  'home.loadingMore': 'جاري تحميل المزيد...',
  'common.loading': 'جارٍ التحميل…',
  'order.confirmTitle': 'تأكيد الطلب',
  'order.serviceType': 'نوع الخدمة',
  'order.quantity': 'الكمية',
  'order.selectUnits': 'اختر الكمية',
  'order.totalUnits': 'الإجمالي: {quantity}',
  'order.priceSummary': 'ملخص السعر',
  'order.subtotal': 'المجموع الفرعي',
  'order.coupon': 'قسيمة',
  'order.selectCoupon': 'اختر قسيمة',
  'order.noCoupons': 'لا توجد قسائم متاحة',
  'order.discount': 'الخصم',
  'order.finalPrice': 'السعر النهائي',
  'order.couponModalTitle': 'اختر قسيمة',
  'order.close': 'إغلاق',
  'order.noCouponOption': 'بدون قسيمة',
  'auth.loginRequired': 'يرجى تسجيل الدخول للمتابعة',
  'auth.loginRequiredFeature': 'يرجى تسجيل الدخول قبل استخدام هذه الميزة',
  'auth.loggedOut': 'تم تسجيل الخروج',
  'auth.loggingIn': 'جارٍ تسجيل الدخول...',
  'auth.registering': 'جارٍ إنشاء الحساب...',
  'auth.loggedIn': 'تم تسجيل الدخول',
  'auth.welcomeTitle': 'مرحبًا',
  'auth.welcomeBody': 'أنت غير مسجل الدخول حاليًا. سجّل الدخول للوصول إلى المركز الشخصي وإجراءات الحساب.',
  'auth.goToLogin': 'الانتقال إلى تسجيل الدخول',
  'auth.register': 'تسجيل',
  'auth.registerPrompt': 'أنشئ حسابًا للمتابعة',
  'auth.modalLogin': 'تسجيل الدخول',
  'auth.modalRegister': 'تسجيل',
  'auth.modalContinueHint': 'استخدم حسابك للمتابعة.',
  'auth.usernamePlaceholder': 'اسم المستخدم',
  'auth.emailPlaceholder': 'البريد الإلكتروني',
  'auth.passwordPlaceholder': 'كلمة المرور',
  'auth.passwordLogin': 'كلمة المرور',
  'auth.emailCodeLogin': 'رمز البريد',
  'auth.emailCodePlaceholder': 'رمز التحقق',
  'auth.sendCode': 'إرسال الرمز',
  'auth.resendCodeIn': 'إعادة خلال {seconds}s',
  'auth.sendingCode': 'جارٍ إرسال الرمز...',
  'auth.codeSent': 'تم إرسال الرمز',
  'auth.emailRequired': 'يرجى إدخال البريد الإلكتروني أولاً',
  'auth.createAccount': 'إنشاء حساب',
  'auth.noAccountRegister': 'ليس لديك حساب؟ سجّل الآن',
  'auth.haveAccountLogin': 'لديك حساب؟ سجّل الدخول',
  'admin.status.ready': 'جاهز',
  'admin.status.sessionExpired': 'انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى',
  'admin.status.loggingIn': 'جارٍ تسجيل الدخول...',
  'admin.status.readyAfterLogin': 'جاهز',
  'admin.status.loginDashboardLoadFailed': 'تم تسجيل الدخول، لكن فشل تحميل لوحة التحكم: {message}',
  'admin.status.loggedOut': 'تم تسجيل الخروج',
  'admin.status.dataReportLoadFailed': 'فشل تحميل تقارير البيانات',
  'admin.status.processingWithdrawal': 'جارٍ معالجة السحب...',
  'admin.status.withdrawalApproved': 'تمت الموافقة على السحب',
  'admin.status.withdrawalRejected': 'تم رفض السحب',
  'admin.status.processingReport': 'جارٍ معالجة البلاغ...',
  'admin.status.reportResolved': 'تم إغلاق البلاغ',
  'admin.status.reportDismissed': 'تم رفض البلاغ',
  'admin.status.invalidServiceJson': 'تنسيق JSON للخدمات غير صالح',
  'admin.status.fillWalletDelta': 'يرجى إدخال تعديل العملات أو الألماس',
  'admin.status.adjustDone': 'تم إكمال تعديل الرصيد',
  'admin.status.adjustFailed': 'فشل تعديل الرصيد',
  'admin.status.voucherIssued': 'تم إصدار القسيمة',
  'admin.status.voucherIssueFailed': 'فشل إصدار القسيمة',
  'admin.status.accountStatusUpdated': 'تم تحديث حالة الحساب',
  'admin.status.updateFailed': 'فشل التحديث',
  'admin.status.profileUpdated': 'تم تحديث الملف',
  'admin.status.operationFailed': 'فشلت العملية',
  'admin.status.runCompleted': '{label} · مكتمل',
  'admin.ops.resolveRiskEvent': 'معالجة حدث المخاطر',
  'admin.ops.updateAdminTemplate': 'تحديث قالب صلاحيات المشرف',
  'admin.ops.updateCompanionServices': 'تحديث خدمات المرافق',
  'admin.ops.filterAuditLogs': 'تصفية سجلات التدقيق',
  'admin.ops.loadMoreAudit': 'تحميل المزيد من سجلات التدقيق',
  'admin.ops.exportAuditCsv': 'تصدير تدقيق CSV',
  'admin.login.title': 'تسجيل دخول الإدارة',
  'admin.login.subtitle': 'بوابة موحدة للمصادقة والمراجعة وإدارة المخاطر والمالية والتدقيق.',
  'admin.login.emailPlaceholder': 'بريد المدير',
  'admin.login.passwordPlaceholder': 'كلمة المرور',
  'admin.login.submit': 'تسجيل الدخول',
  'admin.login.viaUserAppHint': 'سجّل الدخول بحساب المدير عبر نفس واجهة تسجيل الدخول في تطبيق المستخدم.',
  'admin.login.notAdmin': 'هذا الحساب لا يملك صلاحية الوصول إلى لوحة الإدارة.',
  'admin.shell.title': 'لوحة الإدارة',
  'admin.shell.localWorkbench': 'منصة محلية - للاختبار التشغيلي فقط',
  'admin.shell.console': 'وحدة تحكم Le3eb',
  'admin.shell.userSide': 'واجهة المستخدم',
  'admin.shell.logout': 'تسجيل الخروج',
  'admin.shell.notifications': 'الإشعارات',
  'admin.nav.dashboard': 'لوحة التحكم',
  'admin.nav.users': 'إدارة المستخدمين',
  'admin.nav.withdrawals': 'مراجعة السحب',
  'admin.nav.diamondPolicy': 'سياسة الماس',
  'admin.nav.reports': 'مراجعة البلاغات',
  'admin.nav.tickets': 'تذاكر الدعم',
  'admin.nav.data': 'تقارير البيانات',
  'admin.nav.companions': 'مراجعة المرافقين',
  'admin.nav.orders': 'إدارة الطلبات',
  'admin.nav.banners': 'بانرات الصفحة الرئيسية',
  'admin.nav.reviews': 'مراجعة التقييمات',
  'admin.nav.risks': 'أحداث المخاطر',
  'admin.nav.finance': 'التسوية المالية',
  'admin.nav.refunds': 'الاستردادات وردّ المبالغ المدفوعة',
  'admin.nav.audit': 'سجلات التدقيق',
  'settings.general': 'عام',
  'settings.language': 'اللغة',
  'settings.pushNotifications': 'إشعارات الدفع',
  'settings.clearCache': 'مسح ذاكرة التخزين',
  'settings.cacheCleared': 'تم مسح ذاكرة التخزين!',
  'settings.title': 'الإعدادات',
  'settings.accountSection': 'الحساب',
  'settings.editProfile': 'تعديل الملف',
  'settings.changePassword': 'تغيير كلمة المرور',
  'settings.linkedAccounts': 'الحسابات المرتبطة',
  'settings.about': 'حول',
  'settings.privacyPolicy': 'سياسة الخصوصية',
  'settings.termsOfService': 'شروط الخدمة',
  'settings.versionLabel': 'الإصدار',
  'settings.logout': 'تسجيل الخروج',
  'ranking.title': 'تصنيف المرافقين',
  'ranking.top10ModalTitle': 'أفضل 10 في التصنيف',
  'me.walletBalance': 'رصيد المحفظة',
  'me.accountManagement': 'إدارة الحساب',
  'me.myOrders': 'طلباتي',
  'me.myOrdersSubtitle': 'إدارة سجل الخدمات',
  'me.playerProfile': 'ملف اللاعب',
  'me.playerProfileSubtitle': 'إدارة الخدمات والسعر',
  'me.onlineStatus': 'حالة الاتصال',
  'me.onlineVisible': 'ظاهر للعملاء',
  'me.onlineHidden': 'مخفي من القائمة',
  'me.becomePlayer': 'كن مرافقًا',
  'me.earnDiamonds': 'اربح الماس الآن',
  'me.supportSecurity': 'الدعم والأمان',
  'me.menuSettings': 'الإعدادات',
  'me.menuAccountSecurity': 'أمان الحساب',
  'me.menuHelp': 'المساعدة والدعم',
  'me.menuGuidelines': 'إرشادات المجتمع',
  'me.adjustStatus': 'ضبط الحالة',
  'me.cancel': 'إلغاء',
  'orders.tabAll': 'الكل',
  'orders.tabPending': 'قيد الانتظار',
  'orders.tabOngoing': 'جاري',
  'orders.tabCompleted': 'مكتمل',
  'apply.stepOf': 'الخطوة {current} من {total}',
  'nav.home': 'الرئيسية',
  'nav.community': 'المجتمع',
  'nav.im': 'الرسائل',
  'nav.me': 'أنا',
  'search.placeholderByIdOrName': 'ابحث بالمعرف أو الاسم',
  'apply.searchGamesPlaceholder': 'ابحث عن لعبة…',
  'apply.tabGames': 'الألعاب',
  'search.forEpalsTitle': 'ابحث عن المرافقين',
  'search.forEpalsSubtitle': 'أدخل معرفًا أو اسمًا مستعارًا',
  'search.noResultsForQuery': 'لا توجد نتائج لـ "{query}"',
  'search.resultsHeading': 'نتائج البحث',
  'search.epalIdPrefix': 'المعرّف:',
  'search.epalIdLabel': 'المعرّف',
  'community.selectTitle': 'اختر المجتمع',
  'community.tabTrending': 'رائج',
  'community.tabLatest': 'الأحدث',
  'community.feedFollowing': 'متابَعون',
  'community.follow': 'متابعة',
  'community.following': 'يتابع',
  'community.gift': 'هدية',
  'community.noPostsTitle': 'لا توجد منشورات',
  'community.noPostsFollowingHint': 'لم تتابع أحدًا بعد أو لم ينشروا محتوى.',
  'community.noPostsGenericHint': 'جرّب علامات تبويب أو أقسام أخرى.',
  'category.servicesTitle': 'الخدمات',
  'category.tabChilling': 'ترفيه',
  'category.tabFavorite': 'المفضلة',
  'category.noGamesForQuery': 'لا ألعاب لـ "{query}"',
  'category.noFavoritesYet': 'لا مفضلات بعد',
  'category.noResultsForSearch': 'لا توجد نتائج',
  'im.tabMessage': 'رسائل',
  'im.tabFriends': 'أصدقاء',
  'im.tabOrder': 'طلب',
  'im.noMutualFollowers': 'لا متابعين متبادلين',
  'im.mutualFollowerLine': 'متابعة متبادلة • {game}',
  'im.online': 'متصل',
  'im.typeMessagePlaceholder': 'اكتب رسالة...',
  'contacts.title': 'جهات الاتصال',
  'contacts.tabFriends': 'أصدقاء',
  'contacts.tabFollowing': 'متابَعون',
  'contacts.tabFollowers': 'متابعون',
  'contacts.emptyFriends': 'لا أصدقاء بعد',
  'contacts.emptyFollowing': 'لا متابعات بعد',
  'contacts.emptyFollowers': 'لا متابعين بعد',
  'contacts.mutual': 'متبادل',
  ...agencyAr,
  ...playerAr,
};

const tr: MessageDict = {
  "home.search": "Ara",
  "home.trendingRealms": "Popüler Oyunlar",
  "home.legendEPals": "Efsane Oyun Arkadaşları",
  "home.moreEPals": "Daha Fazla Oyun Arkadaşı",
  "home.viewAll": "Tümünü Gör",
  "home.loadingMore": "Daha fazlası yükleniyor...",
  "common.loading": "Yükleniyor…",
  "auth.loginRequired": "Devam etmek için giriş yapın",
  "auth.loginRequiredFeature": "Bu özelliği kullanmadan önce giriş yapın",
  "auth.loggedOut": "Çıkış yapıldı",
  "auth.loggingIn": "Giriş yapılıyor...",
  "auth.registering": "Kayıt yapılıyor...",
  "auth.loggedIn": "Giriş yapıldı",
  "auth.welcomeTitle": "Hoş geldiniz",
  "auth.welcomeBody": "Henüz giriş yapmadınız. Profilinize ve hesap işlemlerine erişmek için giriş yapın.",
  "auth.goToLogin": "Giriş Yap",
  "auth.register": "Kayıt Ol",
  "auth.registerPrompt": "Devam etmek için hesap oluşturun",
  "auth.modalLogin": "Giriş Yap",
  "auth.modalRegister": "Kayıt Ol",
  "auth.modalContinueHint": "Devam etmek için hesabınızı kullanın.",
  "auth.usernamePlaceholder": "kullanıcı adı",
  "auth.emailPlaceholder": "e-posta",
  "auth.passwordPlaceholder": "şifre",
  "auth.passwordLogin": "Şifre",
  "auth.emailCodeLogin": "E-posta kodu",
  "auth.emailCodePlaceholder": "doğrulama kodu",
  "auth.sendCode": "Kod gönder",
  "auth.resendCodeIn": "{seconds} sn sonra yeniden gönder",
  "auth.sendingCode": "Kod gönderiliyor...",
  "auth.codeSent": "Kod gönderildi",
  "auth.emailRequired": "Önce e-posta adresinizi girin",
  "auth.createAccount": "Hesap oluştur",
  "auth.noAccountRegister": "Hesabınız yok mu? Kayıt olun",
  "auth.haveAccountLogin": "Zaten hesabınız var mı? Giriş yapın",
  "admin.status.ready": "Hazır",
  "admin.status.sessionExpired": "Oturum süresi doldu, tekrar giriş yapın",
  "admin.status.loggingIn": "Giriş yapılıyor...",
  "admin.status.readyAfterLogin": "Hazır",
  "admin.status.loginDashboardLoadFailed": "Giriş yapıldı ancak panel yüklenemedi: {message}",
  "admin.status.loggedOut": "Çıkış yapıldı",
  "admin.status.dataReportLoadFailed": "Veri raporu yüklenemedi",
  "admin.status.processingWithdrawal": "Para çekme işlemi işleniyor...",
  "admin.status.withdrawalApproved": "Para çekme onaylandı",
  "admin.status.withdrawalRejected": "Para çekme reddedildi",
  "admin.status.processingReport": "Şikâyet işleniyor...",
  "admin.status.reportResolved": "Şikâyet çözüldü",
  "admin.status.reportDismissed": "Şikâyet kapatıldı",
  "admin.status.invalidServiceJson": "Geçersiz hizmet JSON verisi",
  "admin.status.fillWalletDelta": "Jeton veya elmas değişimini girin",
  "admin.status.adjustDone": "Cüzdan düzenlemesi tamamlandı",
  "admin.status.adjustFailed": "Cüzdan düzenlemesi başarısız",
  "admin.status.voucherIssued": "Kupon verildi",
  "admin.status.voucherIssueFailed": "Kupon verilemedi",
  "admin.status.accountStatusUpdated": "Hesap durumu güncellendi",
  "admin.status.updateFailed": "Güncelleme başarısız",
  "admin.status.profileUpdated": "Profil güncellendi",
  "admin.status.operationFailed": "İşlem başarısız",
  "admin.status.runCompleted": "{label} · tamamlandı",
  "admin.ops.resolveRiskEvent": "Risk olayını çöz",
  "admin.ops.updateAdminTemplate": "Yönetici rol şablonunu güncelle",
  "admin.ops.updateCompanionServices": "Oyun arkadaşı hizmetlerini güncelle",
  "admin.ops.filterAuditLogs": "Denetim kayıtlarını filtrele",
  "admin.ops.loadMoreAudit": "Daha fazla denetim kaydı yükle",
  "admin.ops.exportAuditCsv": "Denetim CSV dosyasını dışa aktar",
  "admin.login.title": "Yönetici Girişi",
  "admin.login.subtitle": "Kimlik doğrulama, moderasyon, risk, finans ve denetim için ortak giriş.",
  "admin.login.emailPlaceholder": "Yönetici e-postası",
  "admin.login.passwordPlaceholder": "Şifre",
  "admin.login.submit": "Giriş Yap",
  "admin.login.viaUserAppHint": "Kullanıcı uygulamasındaki giriş yöntemiyle yönetici hesabınıza giriş yapın.",
  "admin.login.notAdmin": "Bu hesabın yönetici erişimi yok.",
  "admin.shell.title": "Yönetici Çalışma Alanı",
  "admin.shell.localWorkbench": "Yerel çalışma alanı - yalnızca operasyon hata ayıklama",
  "admin.shell.console": "Le3eb Konsolu",
  "admin.shell.userSide": "Kullanıcı Uygulaması",
  "admin.shell.logout": "Çıkış Yap",
  "admin.shell.notifications": "Bildirimler",
  "admin.nav.dashboard": "Kontrol Paneli",
  "admin.nav.users": "Kullanıcı Yönetimi",
  "admin.nav.withdrawals": "Para Çekme İncelemesi",
  "admin.nav.diamondPolicy": "Elmas Politikası",
  "admin.nav.reports": "Şikâyet İncelemesi",
  "admin.nav.tickets": "Destek Talepleri",
  "admin.nav.data": "Veri Raporları",
  "admin.nav.companions": "Oyun Arkadaşı İncelemesi",
  "admin.nav.orders": "Sipariş Yönetimi",
  "admin.nav.banners": "Ana Sayfa Afişleri",
  "admin.nav.reviews": "Yorum Moderasyonu",
  "admin.nav.risks": "Risk Olayları",
  "admin.nav.finance": "Finans Mutabakatı",
  "admin.nav.refunds": "İadeler ve Ters İbrazlar",
  "admin.nav.audit": "Denetim Kayıtları",
  "settings.general": "Genel",
  "settings.language": "Dil",
  "settings.pushNotifications": "Anlık Bildirimler",
  "settings.clearCache": "Önbelleği Temizle",
  "settings.cacheCleared": "Önbellek başarıyla temizlendi!",
  "settings.title": "Ayarlar",
  "settings.accountSection": "Hesap",
  "settings.editProfile": "Profili Düzenle",
  "settings.changePassword": "Şifreyi Değiştir",
  "settings.linkedAccounts": "Bağlı Hesaplar",
  "settings.about": "Hakkında",
  "settings.privacyPolicy": "Gizlilik Politikası",
  "settings.termsOfService": "Hizmet Şartları",
  "settings.versionLabel": "Sürüm",
  "settings.logout": "Hesaptan Çıkış Yap",
  "ranking.title": "Oyun Arkadaşı Sıralaması",
  "ranking.refreshing": "Yenileniyor...",
  "ranking.byScore": "Puana Göre",
  "ranking.byRating": "Değerlendirmeye Göre",
  "ranking.byCompleted": "Tamamlananlara Göre",
  "ranking.noData": "Henüz sıralama verisi yok.",
  "ranking.scoreLine": "Puan {score} · {poolTag} · {completed} tamamlandı",
  "ranking.completionRate": "%{rate} tamamlanma",
  "ranking.viewTop10": "İlk 10'u Gör",
  "ranking.loadFailed": "Sıralama yüklenemedi",
  "ranking.top10ModalTitle": "İlk 10 Sıralaması",
  "ranking.modalDetailLine": "{poolTag} · ★ {rating} · {completed} tamamlandı · %{completionPct} tamamlanma",
  "ranking.modalScoreLabel": "Puan {score}",
  "ranking.showBreakdown": "Puan dökümünü göster",
  "ranking.hideBreakdown": "Puan dökümünü gizle",
  "ranking.formulaLabel": "Formül:",
  "ranking.formulaExpression": "puan = kalite + hacim + tamamlama + gelir - risk cezası",
  "ranking.breakdownQuality": "Kalite:",
  "ranking.breakdownVolume": "Hacim:",
  "ranking.breakdownFulfillment": "Tamamlama:",
  "ranking.breakdownRevenue": "Gelir:",
  "ranking.breakdownRisk": "Risk Cezası:",
  "me.walletBalance": "Cüzdan Bakiyesi",
  "me.accountManagement": "Hesap Yönetimi",
  "me.myOrders": "Siparişlerim",
  "me.myOrdersSubtitle": "Hizmet geçmişinizi yönetin",
  "me.playerProfile": "Oyuncu Profili",
  "me.playerProfileSubtitle": "Hizmetlerinizi ve fiyatlarınızı yönetin",
  "me.onlineStatus": "Çevrimiçi Durumu",
  "me.onlineVisible": "Müşterilere görünür",
  "me.onlineHidden": "Listede gizli",
  "me.becomePlayer": "Oyuncu Ol",
  "me.earnDiamonds": "Şimdi Elmas Kazan",
  "me.supportSecurity": "Destek ve Güvenlik",
  "me.menuSettings": "Ayarlar",
  "me.menuAccountSecurity": "Hesap Güvenliği",
  "me.menuHelp": "Yardım ve Destek",
  "me.menuGuidelines": "Topluluk Kuralları",
  "me.adjustStatus": "Durumu Değiştir",
  "me.statusOnline": "Çevrimiçi",
  "me.statusOffline": "Çevrimdışı",
  "me.statusPlaying": "Oyunda",
  "me.statusResting": "Dinleniyor",
  "me.cancel": "İptal",
  "orders.tabAll": "Tümü",
  "orders.tabPending": "Beklemede",
  "orders.tabOngoing": "Devam Eden",
  "orders.tabCompleted": "Tamamlanan",
  "apply.stepOf": "Adım {current} / {total}",
  "nav.home": "Ana Sayfa",
  "nav.community": "Topluluk",
  "nav.im": "Mesajlar",
  "nav.me": "Profilim",
  "apply.pendingTitle": "Başvuru İnceleniyor",
  "apply.pendingBody": "Ekibimiz başvurunuzu inceliyor. Bu genellikle 24–48 saat sürer. Onaylandığında sizi bilgilendireceğiz!",
  "apply.backToProfile": "Profile Dön",
  "apply.chooseGameTitle": "Oyununuzu Seçin",
  "apply.chooseGameSubtitle": "Hizmet vermek istediğiniz ana oyunu seçin.",
  "apply.searchGamesPlaceholder": "Oyun ara...",
  "apply.tabGames": "Oyunlar",
  "apply.tabChill": "Sohbet",
  "apply.gameConfigTitle": "Oyun Yapılandırması",
  "apply.gameConfigSubtitle": "{gameName} bilgilerinizi düzenleyin.",
  "apply.fieldRank": "Derece",
  "apply.selectRank": "Derece Seç",
  "apply.modalRankTitle": "Derece Seç",
  "apply.fieldMainPosition": "Ana Pozisyon",
  "apply.selectPosition": "Pozisyon Seç",
  "apply.modalPositionTitle": "Pozisyon Seç",
  "apply.fieldServer": "Sunucu",
  "apply.selectServer": "Sunucu Seç",
  "apply.modalServerTitle": "Sunucu Seç",
  "apply.fieldPlatform": "Platform",
  "apply.selectPlatform": "Platform Seç",
  "apply.modalPlatformTitle": "Platform Seç",
  "apply.fieldStyle": "Oyun Tarzı",
  "apply.stylePlaceholder": "Örn. Agresif, Stratejik, Sakin",
  "apply.fieldIntro": "Tanıtım",
  "apply.introPlaceholder": "Yeteneklerinizi ve oyun tarzınızı anlatın...",
  "apply.fieldScreenshot": "Oyun Ekran Görüntüsü",
  "apply.addScreenshot": "Oyun Ekran Görüntüsü Ekle",
  "apply.step3Title": "Ses ve Kapak",
  "apply.step3Subtitle": "Ses kaydı ve güzel bir kapakla profilinizi öne çıkarın.",
  "apply.voiceRecording": "Ses Kaydı",
  "apply.voiceRecorded": "Selamlama Kaydedildi",
  "apply.voiceRecordPrompt": "Selamlamanızı kaydedin",
  "apply.voiceMaxSeconds": "En fazla 30 saniye",
  "apply.startRecording": "Kaydı Başlat",
  "apply.done": "Tamam",
  "apply.reRecord": "Yeniden Kaydet",
  "apply.saved": "Kaydedildi",
  "apply.coverImage": "Kapak Görseli",
  "apply.uploadCover": "Kapak Yükle",
  "apply.coverPortraitHint": "Dikey görsel önerilir",
  "apply.coverIntro": "Kapak Tanıtımı",
  "apply.coverIntroPlaceholder": "Kapağınız için kısa ve ilgi çekici bir tanıtım...",
  "apply.step4Title": "Hizmet ve Fiyatlandırma",
  "apply.step4Subtitle": "Hizmet adınızı, fiyatınızı ve isteğe bağlı promosyonları belirleyin.",
  "apply.serviceName": "Hizmet Adı",
  "apply.serviceNamePlaceholder": "Örn. Profesyonel Oyun Desteği",
  "apply.priceCoins": "Fiyat (Jeton)",
  "apply.unitLabel": "Birim",
  "apply.unitPerGame": "Oyun Başına",
  "apply.unitPerHour": "Saat Başına",
  "apply.unitPerRound": "Tur Başına",
  "apply.nextStep": "Sonraki Adım",
  "apply.submitApplication": "Başvuruyu Gönder",
  "apply.submittedAlert": "Başvuru başarıyla gönderildi!",
  "apply.promoPlaceholderDays": "Gün",
  "apply.promoPlaceholderQty": "Adet",
  "apply.limitNone": "Yok",
  "apply.limitTime": "Süre",
  "apply.limitQty": "Adet",
  "apply.categoryTitle": "Kategori Seç",
  "apply.categoryHeading": "Hizmet Kategorisi",
  "apply.categorySubtitle": "{gameName} için ne tür bir hizmet sunacaksınız?",
  "apply.detailsTitle": "Hizmet Ayrıntıları",
  "apply.detailsRankLevel": "Derece / Seviye",
  "apply.detailsRankPlaceholder": "Örn. Elmas IV, Seviye 100",
  "apply.detailsPlatform": "Platform",
  "apply.detailsStyle": "Oyun Tarzı",
  "apply.detailsStylePlaceholder": "Örn. Agresif, Sakin, Profesyonel",
  "apply.detailsPricePerHour": "Fiyat (Jeton/saat)",
  "apply.detailsDiscount": "İndirim (%)",
  "apply.detailsSubmit": "Başvuruyu Gönder",
  "order.confirmTitle": "Siparişi Onayla",
  "order.serviceType": "Hizmet Türü",
  "order.quantity": "Adet",
  "order.selectUnits": "Birim Seç",
  "order.totalUnits": "Toplam: {quantity}",
  "order.priceSummary": "Fiyat Özeti",
  "order.subtotal": "Ara Toplam",
  "order.coupon": "Kupon",
  "order.selectCoupon": "Kupon seç",
  "order.noCoupons": "Kullanılabilir Kupon Yok",
  "order.discount": "İndirim",
  "order.finalPrice": "Son Fiyat",
  "order.payStart": "Öde ve Başlat",
  "order.couponModalTitle": "Kupon Seç",
  "order.close": "Kapat",
  "order.noCouponOption": "Kupon kullanma",
  "search.placeholderByIdOrName": "Kimlik veya Ad ile Ara",
  "search.forEpalsTitle": "Oyun Arkadaşı Ara",
  "search.forEpalsSubtitle": "Birini bulmak için kimlik veya takma ad girin",
  "search.noResultsForQuery": "\"{query}\" için sonuç bulunamadı",
  "search.resultsHeading": "Arama Sonuçları",
  "search.epalIdPrefix": "Kimlik:",
  "search.epalIdLabel": "Kimlik",
  "community.selectTitle": "Topluluk Seç",
  "community.tabTrending": "Popüler",
  "community.tabLatest": "En Yeni",
  "community.feedFollowing": "Takip Edilenler",
  "community.follow": "Takip Et",
  "community.following": "Takip Ediliyor",
  "community.gift": "Hediye",
  "community.noPostsTitle": "Gönderi bulunamadı",
  "community.noPostsFollowingHint": "Henüz kimseyi takip etmiyorsunuz veya takip ettikleriniz gönderi paylaşmadı.",
  "community.noPostsGenericHint": "Diğer sekmeleri veya kategorileri keşfedin.",
  "category.servicesTitle": "Hizmetler",
  "category.tabChilling": "Sohbet",
  "category.tabFavorite": "Favoriler",
  "category.noGamesForQuery": "\"{query}\" için oyun bulunamadı",
  "category.noFavoritesYet": "Henüz favori yok",
  "category.noResultsForSearch": "Sonuç bulunamadı",
  "im.tabMessage": "Mesaj",
  "im.tabFriends": "Arkadaşlar",
  "im.tabOrder": "Sipariş",
  "im.noMutualFollowers": "Karşılıklı takipçi bulunamadı",
  "im.mutualFollowerLine": "Karşılıklı takipçi • {game}",
  "im.online": "Çevrimiçi",
  "im.typeMessagePlaceholder": "Bir mesaj yazın...",
  "contacts.title": "Kişiler",
  "contacts.tabFriends": "Arkadaşlar",
  "contacts.tabFollowing": "Takip Edilenler",
  "contacts.tabFollowers": "Takipçiler",
  "contacts.emptyFriends": "Henüz arkadaş yok",
  "contacts.emptyFollowing": "Henüz takip edilen yok",
  "contacts.emptyFollowers": "Henüz takipçi yok",
  "contacts.mutual": "Karşılıklı",
  ...agencyTr,
  ...playerTr,
};

export const LOCALE_LABELS: Record<Locale, string> = {
  en: 'English',
  ar: 'Arabic',
  tr: 'Türkçe'
};

export const messages: Record<Locale, MessageDict> = {
  en,
  ar,
  tr
};

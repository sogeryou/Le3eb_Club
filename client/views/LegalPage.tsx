import { useI18n } from '../i18n/I18nProvider';
import { legalCopy } from './legalCopy';
import './legalPage.css';

export function LegalLinks() {
  const { locale } = useI18n();
  const copy = legalCopy[locale === 'ar' || locale === 'zh-CN' || locale === 'tr' ? locale : 'en'];
  return <nav className="legal-links" aria-label={copy.privacy + ' / ' + copy.terms}>
    <a href="/privacy">{copy.privacy}</a><a href="/terms">{copy.terms}</a>
  </nav>;
}
export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const { locale, setLocale } = useI18n();
  const language = locale === 'ar' || locale === 'zh-CN' || locale === 'tr' ? locale : 'en';
  const copy = legalCopy[language];
  const sections = kind === 'privacy' ? copy.privacySections : copy.termsSections;
  return <main className="legal-page" lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
    <header><a href="/">Le3eb · {copy.home}</a>
      <label>{copy.language} <select value={language} onChange={event => setLocale(event.target.value as 'ar' | 'en' | 'zh-CN' | 'tr')}>
        <option value="en">English</option><option value="zh-CN">简体中文</option><option value="ar">العربية</option><option value="tr">Türkçe</option>
      </select></label>
    </header>
    <h1>{copy[kind]}</h1><p className="legal-notice">{copy.notice}</p>
    <p>{copy.operator}</p><p>{copy.contact}</p>
    {sections.map(([heading, text]) => <section key={heading}><h2>{heading}</h2><p>{text}</p></section>)}
    <LegalLinks />
  </main>;
}

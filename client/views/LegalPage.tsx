import { useI18n } from '../i18n/I18nProvider';
import { LEGAL_CONTACT_EMAIL, LEGAL_OPERATOR, legalCopy, type LegalLanguage } from './legalCopy';
import { configuredEffectiveDate, formatEffectiveDate } from './legalEffectiveDate';
import './legalPage.css';

const showPreviewNotice = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV === true;

function legalLanguage(locale: string): LegalLanguage {
  return locale === 'ar' || locale === 'tr' ? locale : 'en';
}

export function LegalLinks() {
  const { locale } = useI18n();
  const copy = legalCopy[legalLanguage(locale)];
  return <nav className="legal-links" aria-label={copy.privacy + ' / ' + copy.terms}>
    <a href="/privacy">{copy.privacy}</a><a href="/terms">{copy.terms}</a>
  </nav>;
}

export function LegalPage({ kind, effectiveDate = configuredEffectiveDate }: { kind: 'privacy' | 'terms'; effectiveDate?: string }) {
  const { locale, setLocale } = useI18n();
  const language = legalLanguage(locale);
  const copy = legalCopy[language];
  const sections = kind === 'privacy' ? copy.privacySections : copy.termsSections;
  const formattedDate = formatEffectiveDate(effectiveDate, language);
  return <main className="legal-page" lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
    <header><a href="/">Le3eb · {copy.home}</a>
      <label>{copy.language} <select value={language} onChange={event => setLocale(event.target.value as LegalLanguage)}>
        <option value="en">English</option><option value="ar">العربية</option><option value="tr">Türkçe</option>
      </select></label>
    </header>
    <h1>{copy[kind]}</h1>{showPreviewNotice && <p className="legal-notice">{copy.notice}</p>}
    <dl className="legal-meta">
      <div><dt>{copy.operatorLabel}</dt><dd>{LEGAL_OPERATOR}</dd></div>
      <div><dt>{copy.contactLabel}</dt><dd><a href={'mailto:' + LEGAL_CONTACT_EMAIL} dir="ltr">{LEGAL_CONTACT_EMAIL}</a></dd></div>
      <div data-testid="legal-effective"><dt>{copy.effectiveLabel}</dt><dd>{formattedDate ?? copy.effectivePending}</dd></div>
    </dl>
    {sections.map(section => <section key={section.heading}><h2>{section.heading}</h2>
      {section.body.map((block, index) => typeof block === 'string'
        ? <p key={index}>{block}</p>
        : <ul key={index}>{block.map(item => <li key={item}>{item}</li>)}</ul>)}
    </section>)}
    <LegalLinks />
  </main>;
}

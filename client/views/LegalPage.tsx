import { useI18n } from '../i18n/I18nProvider';
import { LEGAL_CONTACT_EMAIL, LEGAL_OPERATOR, legalCopy, type LegalLanguage } from './legalCopy';
import { configuredEffectiveDate, formatEffectiveDate } from './legalEffectiveDate';
import { PageHeader } from '../components/PageHeader';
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

/** The policy text itself (preview notice, operator block and sections), shared by the public page and the in-app page. */
export function LegalBody({ kind, effectiveDate = configuredEffectiveDate }: { kind: 'privacy' | 'terms'; effectiveDate?: string }) {
  const { locale } = useI18n();
  const language = legalLanguage(locale);
  const copy = legalCopy[language];
  const sections = kind === 'privacy' ? copy.privacySections : copy.termsSections;
  const formattedDate = formatEffectiveDate(effectiveDate, language);
  return <div className="legal-body">
    {showPreviewNotice && <p className="legal-notice">{copy.notice}</p>}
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
  </div>;
}

/** Title of a legal page in the current language. */
export function useLegalTitle(kind: 'privacy' | 'terms') {
  const { locale } = useI18n();
  return legalCopy[legalLanguage(locale)][kind];
}

/** Public /privacy and /terms: the same top bar as in-app pages (back arrow, title), plus a language picker. */
export function LegalPage({ kind, effectiveDate }: { kind: 'privacy' | 'terms'; effectiveDate?: string }) {
  const { locale, setLocale } = useI18n();
  const language = legalLanguage(locale);
  const copy = legalCopy[language];
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.href = '/';
  };
  return <main className="legal-page" lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
    <PageHeader title={copy[kind]} onBack={back} end={
      <select aria-label={copy.language} value={language} onChange={event => setLocale(event.target.value as LegalLanguage)}>
        <option value="en">English</option><option value="ar">العربية</option><option value="tr">Türkçe</option>
      </select>} />
    <div className="legal-frame">
      <LegalBody kind={kind} effectiveDate={effectiveDate} />
      <LegalLinks />
    </div>
  </main>;
}

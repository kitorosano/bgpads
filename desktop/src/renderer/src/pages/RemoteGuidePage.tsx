import { useI18n } from '@renderer/hooks/useI18n';
import './RemoteGuidePage.css';

interface RemoteGuidePageProps {
  onOpenRemote: () => void;
}

export const RemoteGuidePage = ({ onOpenRemote }: RemoteGuidePageProps) => {
  const { t } = useI18n();

  return (
    <div className="remote-guide">
      <header className="remote-guide__header">
        <div className="remote-guide__heading-group">
          <h1 className="remote-guide__title">{t('remoteGuideTitle')}</h1>
          <p className="remote-guide__subtitle">{t('remoteGuideSubtitle')}</p>
        </div>

        <button
          type="button"
          className="remote-guide__cta"
          onClick={onOpenRemote}
        >
          {t('remoteGuideOpenRemote')}
        </button>
      </header>

      <section className="remote-guide__section" aria-labelledby="guide-modes-title">
        <h2 className="remote-guide__section-title" id="guide-modes-title">
          {t('remoteGuideModesTitle')}
        </h2>

        <div className="remote-guide__modes-grid">
          <article className="remote-guide__card">
            <div className="remote-guide__card-top">
              <span className="remote-guide__badge remote-guide__badge--offline">
                {t('remoteGuideWifiBadge')}
              </span>
            </div>
            <h3 className="remote-guide__card-title">{t('remoteGuideWifiTitle')}</h3>
            <p className="remote-guide__card-body">{t('remoteGuideWifiBody')}</p>
            <ul className="remote-guide__list">
              <li>{t('remoteGuideWifiPoint1')}</li>
              <li>{t('remoteGuideWifiPoint2')}</li>
              <li>{t('remoteGuideWifiPoint3')}</li>
            </ul>
          </article>

          <article className="remote-guide__card">
            <div className="remote-guide__card-top">
              <span className="remote-guide__badge remote-guide__badge--wss">
                {t('remoteGuideRelayBadge')}
              </span>
            </div>
            <h3 className="remote-guide__card-title">{t('remoteGuideRelayTitle')}</h3>
            <p className="remote-guide__card-body">{t('remoteGuideRelayBody')}</p>
            <ul className="remote-guide__list">
              <li>{t('remoteGuideRelayPoint1')}</li>
              <li>{t('remoteGuideRelayPoint2')}</li>
              <li>{t('remoteGuideRelayPoint3')}</li>
            </ul>
          </article>

          <article className="remote-guide__card">
            <div className="remote-guide__card-top">
              <span className="remote-guide__badge remote-guide__badge--vpn">
                {t('remoteGuideTailscaleBadge')}
              </span>
            </div>
            <h3 className="remote-guide__card-title">{t('remoteGuideTailscaleTitle')}</h3>
            <p className="remote-guide__card-body">{t('remoteGuideTailscaleBody')}</p>
            <ul className="remote-guide__list">
              <li>{t('remoteGuideTailscalePoint1')}</li>
              <li>{t('remoteGuideTailscalePoint2')}</li>
            </ul>
          </article>
        </div>
      </section>

      <section className="remote-guide__section" aria-labelledby="guide-pwa-title">
        <h2 className="remote-guide__section-title" id="guide-pwa-title">
          {t('remoteGuidePwaTitle')}
        </h2>

        <div className="remote-guide__card remote-guide__pwa-card">
          <div className="remote-guide__pwa-grid">
            <div className="remote-guide__pwa-col">
              <h3 className="remote-guide__card-title">{t('remoteGuidePwaIosTitle')}</h3>
              <p className="remote-guide__card-body">{t('remoteGuidePwaIosSteps')}</p>
            </div>

            <div className="remote-guide__pwa-col">
              <h3 className="remote-guide__card-title">{t('remoteGuidePwaAndroidTitle')}</h3>
              <p className="remote-guide__card-body">{t('remoteGuidePwaAndroidSteps')}</p>
            </div>
          </div>

          <p className="remote-guide__note">{t('remoteGuidePwaNote')}</p>
        </div>
      </section>

      <section className="remote-guide__section" aria-labelledby="guide-faq-title">
        <h2 className="remote-guide__section-title" id="guide-faq-title">
          {t('remoteGuideFaqTitle')}
        </h2>

        <div className="remote-guide__faq-list">
          <details className="remote-guide__faq-item">
            <summary className="remote-guide__faq-summary">
              {t('remoteGuideFaqMdnsQ')}
            </summary>
            <p className="remote-guide__faq-answer">{t('remoteGuideFaqMdnsA')}</p>
          </details>

          <details className="remote-guide__faq-item">
            <summary className="remote-guide__faq-summary">
              {t('remoteGuideFaqFirewallQ')}
            </summary>
            <p className="remote-guide__faq-answer">{t('remoteGuideFaqFirewallA')}</p>
          </details>

          <details className="remote-guide__faq-item">
            <summary className="remote-guide__faq-summary">
              {t('remoteGuideFaqCodeQ')}
            </summary>
            <p className="remote-guide__faq-answer">{t('remoteGuideFaqCodeA')}</p>
          </details>

          <details className="remote-guide__faq-item">
            <summary className="remote-guide__faq-summary">
              {t('remoteGuideFaqIdleQ')}
            </summary>
            <p className="remote-guide__faq-answer">{t('remoteGuideFaqIdleA')}</p>
          </details>

          <details className="remote-guide__faq-item">
            <summary className="remote-guide__faq-summary">
              {t('remoteGuideFaqRevokeQ')}
            </summary>
            <p className="remote-guide__faq-answer">{t('remoteGuideFaqRevokeA')}</p>
          </details>
        </div>
      </section>
    </div>
  );
};

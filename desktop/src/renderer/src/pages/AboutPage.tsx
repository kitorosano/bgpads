import { useI18n } from '@renderer/hooks/useI18n';
import packageJson from '../../../../package.json';
import logoImg from '../assets/logo.png';

export const AboutPage = () => {
  const { t } = useI18n();

  return (
    <div className="about-page">
      <section className="about-hero-card">
        <div className="about-logo-bezel">
          <img src={logoImg} alt="BGPads Logo" width="88" height="88" />
        </div>

        <div className="about-heading-group">
          <h1 className="about-title">BGPads</h1>
          <span className="about-version-pill">v{packageJson.version}</span>
        </div>

        <p className="about-description-text">{t('description')}</p>

        <div className="about-meta-grid">
          <div className="about-meta-row">
            <span className="about-meta-label">{t('version')}</span>
            <span className="about-meta-value">{packageJson.version}</span>
          </div>
          <div className="about-meta-row">
            <span className="about-meta-label">{t('author')}</span>
            <span className="about-meta-value">Esteban Rosano</span>
          </div>
          <div className="about-meta-row">
            <span className="about-meta-label">{t('copyright')}</span>
            <span className="about-meta-value">© {new Date().getFullYear()} Esteban Rosano</span>
          </div>
        </div>
      </section>
    </div>
  );
};

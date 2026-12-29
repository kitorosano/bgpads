import { useI18n } from '@renderer/hooks/useI18n';
import { useEffect, useState } from 'react';
import logoImg from '../assets/logo.png';

export const Loading = () => {
  const { t } = useI18n();
  const [counter, setCounter] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setCounter((prevCounter) => (prevCounter + 1) % 3);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="app-container loading-screen">
      <div className="loading-container">
        <img src={logoImg} alt="BGPads Logo" width="120" height="120" />
        <p>
          {t('loading')}
          {'.'.repeat(counter)}
        </p>
      </div>
    </div>
  );
};

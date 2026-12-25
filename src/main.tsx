import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register MountBlanc PWA Service Worker for full airplane-mode / blank-spot reload resilience
registerSW({
  immediate: true,
  onOfflineReady() {
    window.dispatchEvent(new CustomEvent('mountblanc-pwa-offline-ready'));
  },
});

createRoot(document.getElementById('root')!).render(<App />);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { useWindowsKeyNames } from './keys';
import './styles.css';
import './look.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
useWindowsKeyNames();

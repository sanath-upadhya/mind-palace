import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { installGlobalErrorReporting, reportClientError } from './lib/errorReporting';

installGlobalErrorReporting();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root was not found in index.html');
}

createRoot(rootElement, {
  onUncaughtError: (error) => reportClientError('RENDER_CRASH', error),
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

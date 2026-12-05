import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { PagesPreview } from './pages/PagesPreview';

const Root = import.meta.env.MODE === 'github-pages' ? PagesPreview : App;

try {
  localStorage.removeItem('mesa-theme');
} catch {
  // Startup also works when storage is blocked.
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

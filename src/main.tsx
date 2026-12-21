import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App.tsx'
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx'

const StorefrontApp = lazy(() =>
  import('./components/store/StorefrontApp.tsx').then((m) => ({ default: m.StorefrontApp }))
);
const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
const hash = typeof window !== 'undefined' ? window.location.hash : '';
const isPosOrPortalPath =
  pathname.startsWith('/pos') ||
  pathname.startsWith('/partner') ||
  pathname.startsWith('/packer') ||
  [
    '#billing',
    '#products',
    '#inventory',
    '#customers',
    '#sales',
    '#orders',
    '#onlineStore',
    '#pickerPortal',
    '#deliveryPortal',
    '#promotions',
    '#settings',
  ].includes(hash);
const isStorefrontRoute = !isPosOrPortalPath;

// Guarantee offline local database persistence against browser auto-eviction
if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().then((isPersisted) => {
    if (isPersisted) {
      console.log('[Storage] Persistent storage granted by browser.');
    }
  }).catch(() => {});
}

// Global tap-to-select-all on editable inputs across the entire app
if (typeof document !== 'undefined') {
  const SELECTABLE_TYPES = new Set(['number', 'text', 'search', 'tel', 'email', 'url', 'password']);

  const selectAll = (el: HTMLInputElement) => {
    try {
      el.select();
    } catch { /* ignore */ }
  };

  document.addEventListener('focusin', (e) => {
    const target = e.target;
    if (
      target instanceof HTMLInputElement &&
      SELECTABLE_TYPES.has(target.type) &&
      !target.readOnly &&
      !target.disabled &&
      target.value.length > 0
    ) {
      setTimeout(() => {
        if (document.activeElement === target) selectAll(target);
      }, 0);
    }
  });

  document.addEventListener('mouseup', (e) => {
    const target = e.target;
    if (
      target instanceof HTMLInputElement &&
      SELECTABLE_TYPES.has(target.type) &&
      !target.readOnly &&
      !target.disabled &&
      document.activeElement === target &&
      target.value.length > 0
    ) {
      setTimeout(() => {
        if (document.activeElement === target) selectAll(target);
      }, 0);
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {isStorefrontRoute ? (
        <Suspense fallback={<div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center font-bold text-[#10213F]">Loading Store...</div>}>
          <StorefrontApp />
        </Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>,
)

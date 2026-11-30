import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import GuestPhotoPage from './pages/GuestPhotoPage';
import { applyTheme, getPreferredTheme } from './lib/theme';
import { installApi, photoLinkToken } from './lib/api';
import './index.css';

installApi();
applyTheme(getPreferredTheme());

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* a guest's phone that scanned the kiosk's QR code gets only the photo page */}
    {photoLinkToken() ? <GuestPhotoPage /> : <App />}
  </React.StrictMode>
);

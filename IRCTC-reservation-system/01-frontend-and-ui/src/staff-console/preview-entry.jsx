// TEMPORARY dev entry so the console can be reviewed before /console/* is wired
// into App.jsx by the router owner. Delete this file (and preview.html) after review.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ConsoleApp from './ConsoleApp';
import { AuthProvider } from '../passenger/03-sign-in/AuthContext';
import { LanguageProvider } from '../shared/context/LanguageContext';
import { ToastProvider } from '../shared/context/ToastContext';
import '../shared/styles/base.css';
import '../shared/ui/components.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <Routes>
              <Route path="/console/*" element={<ConsoleApp />} />
              <Route path="*" element={<Navigate to="/console" replace />} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  </StrictMode>,
);

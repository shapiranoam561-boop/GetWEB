import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { analyzeFile } from './lib/engine';
import './index.css';

// Test hook used by the automated verification scripts (tools/verify.mjs).
(window as unknown as { __veritas: unknown }).__veritas = { analyzeFile };

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode><App /></React.StrictMode>,
);

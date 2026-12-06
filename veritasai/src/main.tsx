import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { analyzeFile } from './lib/engine';
import { debugStrip } from './lib/analysis/ocr';
import './index.css';

// Test hook used by the automated verification scripts (tools/verify.mjs).
(window as unknown as { __veritas: unknown }).__veritas = { analyzeFile, debugStrip };

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode><App /></React.StrictMode>,
);

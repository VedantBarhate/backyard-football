import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { initialInvite } from './rooms';
import './style.css';

const url = new URL(window.location.href);
const { code, cleanUrl } = initialInvite(url);
if (cleanUrl) window.history.replaceState(null, '', cleanUrl);

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

createRoot(root).render(<StrictMode><App origin={url.origin} initialCode={code} /></StrictMode>);

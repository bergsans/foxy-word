import { parseRc } from '../shared/foxyrc';
import { language, languageOf, setLanguage } from '../shared/i18n';
import { App } from './app';

async function begin(): Promise<void> {
  // In an ordinary browser there is no computer to talk to, so one is made up.
  if (!window.foxy && import.meta.env.DEV) (await import('./pretend')).pretend();
  const info = await window.foxy.start();
  setLanguage(languageOf(parseRc(info.rc).settings.language, info.system));
  document.documentElement.lang = language();
  const app = new App(window.foxy);
  if (import.meta.env.DEV) (window as unknown as { app: App }).app = app;
  await app.begin(info);
}
void begin();

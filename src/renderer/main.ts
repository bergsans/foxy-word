import { App } from './app';

async function begin(): Promise<void> {
  // In an ordinary browser there is no computer to talk to, so one is made up.
  if (!window.foxy && import.meta.env.DEV) (await import('./pretend')).pretend();
  const app = new App(window.foxy);
  if (import.meta.env.DEV) (window as unknown as { app: App }).app = app;
  await app.begin();
}
void begin();

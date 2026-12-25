/* The Windows app (Microsoft Store) is the editor on its own: one screen, no
   site around it and no ads. It is this site in an Edge app window, started
   at /editor?app=windows (public/windows.webmanifest). The head script runs
   before first paint and puts `windows-app` on <html>; CSS and code read that
   one class. Decided in the browser: the HTML is cached and shared. */

export const WINDOWS_APP_HEAD = `try{
if(/[?&]app=windows(&|$)/.test(location.search))sessionStorage.setItem('windows_app','1');
if(sessionStorage.getItem('windows_app'))document.documentElement.classList.add('windows-app');
}catch(e){}`

export function isWindowsApp(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('windows-app')
}

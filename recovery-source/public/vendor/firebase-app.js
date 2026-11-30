const F=window.__TOSS_VENDOR__?.Firebase?.app;
if(!F) throw new Error('TOSS local Firebase App runtime is unavailable.');
export const initializeApp=F.initializeApp;
export const getApps=F.getApps;
export const deleteApp=F.deleteApp;

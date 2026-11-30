const D=window.__TOSS_VENDOR__?.ReactDOMClient;
if(!D) throw new Error('TOSS local ReactDOM runtime is unavailable.');
export const createRoot=D.createRoot;
export const hydrateRoot=D.hydrateRoot;
export default D;

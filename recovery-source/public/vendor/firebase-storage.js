const F=window.__TOSS_VENDOR__?.Firebase?.storage;
if(!F) throw new Error('TOSS local Firebase Storage runtime is unavailable.');
export const getStorage=F.getStorage;
export const deleteObject=F.deleteObject;
export const listAll=F.listAll;
export const ref=F.ref;

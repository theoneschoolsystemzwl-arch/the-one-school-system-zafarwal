import { deleteObject, listAll, ref as rawRef } from 'firebase/storage';
import { DEFAULT_SCHOOL_ID, getActiveSchoolId } from './schoolFirestore.js?v=V45-FIREBASE-DEEP-FIX';
export { deleteObject, listAll };
export function ref(storage, path) {
  const schoolId = getActiveSchoolId();
  if (schoolId === DEFAULT_SCHOOL_ID) return path === undefined ? rawRef(storage) : rawRef(storage, path);
  const prefix = `schools/${schoolId}`;
  if (path === undefined || path === null || String(path).trim() === '') return rawRef(storage, prefix);
  return rawRef(storage, `${prefix}/${String(path).replace(/^\/+/, '')}`);
}

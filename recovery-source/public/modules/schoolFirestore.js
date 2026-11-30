import {
  addDoc as rawAddDoc,
  arrayRemove,
  arrayUnion,
  collection as rawCollection,
  deleteDoc as rawDeleteDoc,
  doc as rawDoc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction as rawRunTransaction,
  serverTimestamp,
  setDoc as rawSetDoc,
  updateDoc as rawUpdateDoc,
  where,
  writeBatch as rawWriteBatch
} from 'firebase/firestore';
import { auth, db } from './firebase.js?v=V56-VISITOR-REBUILD';

export { arrayRemove, arrayUnion, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, where };
export const DEFAULT_SCHOOL_ID = 'SCH-001';
export const ACTIVE_SCHOOL_STORAGE_KEY = 'toss:active-school-id';
// V69 TOTAL WEBSITE LOG: activityLogs are intentionally global so the Owner can
// see one consolidated timeline across SCH-001, SCH-002 and future campuses.
// V52 COMPATIBILITY MARKER ONLY (not executed): GLOBAL_ROOTS = new Set(['users', 'schools'])
const GLOBAL_ROOTS = new Set(['users', 'schools', 'activityLogs']);
// V786.5 SCHOOL ISOLATION: root collections are the exclusive SCH-001 namespace; SCH-002+ always use /schools/{id}.
const AUTO_LOG_SKIP_SEGMENTS = new Set(['activityLogs', 'auditLogs', 'financeAuditLogs', 'visitorAuditLogs']);
const TOTAL_ACTIVITY_DATA_MARKER = 'TOTAL_WEBSITE_ACTIVITY_DATA_V69';

function safeStorageGet(key) {
  try { return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch { return null; }
}
export function normalizeSchoolId(value) {
  const clean = String(value || '').trim().toUpperCase();
  return /^SCH-\d{3,}$/.test(clean) ? clean : DEFAULT_SCHOOL_ID;
}
export function getActiveSchoolId() { return normalizeSchoolId(safeStorageGet(ACTIVE_SCHOOL_STORAGE_KEY) || DEFAULT_SCHOOL_ID); }
export function setActiveSchoolId(value) {
  const next = normalizeSchoolId(value);
  try {
    if (typeof localStorage !== 'undefined') {
      const keys=Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(Boolean);
      const preservedKeys = new Set([ACTIVE_SCHOOL_STORAGE_KEY,'toss:theme','toss:demo-cleanup-612-complete']);
      keys.filter((key)=>key.startsWith('toss:') && !preservedKeys.has(key)).forEach((key)=>localStorage.removeItem(key));
      localStorage.setItem(ACTIVE_SCHOOL_STORAGE_KEY, next);
    }
    if (typeof sessionStorage !== 'undefined') {
      const keys=Array.from({length:sessionStorage.length},(_,i)=>sessionStorage.key(i)).filter(Boolean);
      keys.filter((key)=>key.startsWith('toss:')).forEach((key)=>sessionStorage.removeItem(key));
    }
  } catch {}
  return next;
}
export function isLegacySchoolId(value) { return normalizeSchoolId(value) === DEFAULT_SCHOOL_ID; }
function isRootFirestore(value) { return Boolean(value && value._databaseId && value._databaseId.projectId); }
function shouldScope(segments) {
  const root = String(segments?.[0] || '');
  return root && !GLOBAL_ROOTS.has(root) && !isLegacySchoolId(getActiveSchoolId());
}
export function collection(base, ...segments) {
  const reference = isRootFirestore(base) && shouldScope(segments)
    ? rawCollection(base, 'schools', getActiveSchoolId(), ...segments)
    : rawCollection(base, ...segments);
  return reference;
}
export function doc(base, ...segments) {
  const reference = isRootFirestore(base) && segments.length && shouldScope(segments)
    ? rawDoc(base, 'schools', getActiveSchoolId(), ...segments)
    : rawDoc(base, ...segments);
  return reference;
}

function activeActivityContext() {
  try {
    if (typeof window !== 'undefined' && window.__TOSS_ACTIVITY_CONTEXT__ && typeof window.__TOSS_ACTIVITY_CONTEXT__ === 'object') return window.__TOSS_ACTIVITY_CONTEXT__;
  } catch {}
  return {};
}
function safeRoute() {
  try { return typeof location !== 'undefined' ? `${location.pathname || '/'}${location.search || ''}` : ''; } catch { return ''; }
}
function referencePath(reference) { return String(reference?.path || ''); }
function pathParts(reference) { return referencePath(reference).split('/').filter(Boolean); }
function pathModule(reference) {
  const parts = pathParts(reference);
  if (parts[0] === 'schools' && parts.length >= 3) return parts[2] || 'school';
  return parts[0] || 'system';
}
function pathRecordId(reference) {
  const parts = pathParts(reference);
  return parts.length ? parts[parts.length - 1] : '';
}
function shouldSkipAutoLog(reference) {
  const parts = new Set(pathParts(reference));
  for (const name of AUTO_LOG_SKIP_SEGMENTS) if (parts.has(name)) return true;
  return false;
}
function safePreview(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const safeKeys = ['id','uid','name','displayName','title','status','date','month','amount','className','classApplied','studentId','admissionNo','accountNo','parentAccountNo','teacherId','staffCode','partnerCode','schoolId','sessionId','type','category','action','role','email'];
  const preview = {};
  for (const key of safeKeys) {
    const value = data[key];
    if (value === null || value === undefined) continue;
    if (typeof value === 'number' || typeof value === 'boolean') preview[key] = value;
    else if (typeof value === 'string' && !/password|token|secret|photo|image|dataurl/i.test(key)) preview[key] = value.slice(0, 180);
  }
  return preview;
}
function safeFieldNames(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  return Object.keys(data).filter((key) => !/password|token|secret|photo|image|dataurl|base64/i.test(key)).slice(0, 60);
}
async function writeAutomaticActivity(action, reference, data = null, extra = {}) {
  try {
    if (!db || !auth?.currentUser || shouldSkipAutoLog(reference)) return;
    const user = auth.currentUser;
    const context = activeActivityContext();
    const schoolId = normalizeSchoolId(context.schoolId || getActiveSchoolId());
    const module = String(extra.module || pathModule(reference) || 'system');
    const recordPath = String(extra.recordPath || referencePath(reference) || 'batch');
    const recordId = String(extra.recordId || pathRecordId(reference) || '');
    const preview = safePreview(data);
    const fields = safeFieldNames(data);
    await rawAddDoc(rawCollection(db, 'activityLogs'), {
      marker: TOTAL_ACTIVITY_DATA_MARKER,
      source: 'auto-data-mutation',
      entityType: String(context.role || 'user').toLowerCase(),
      entityId: String(user.uid || ''),
      action: String(action || 'DATA_CHANGE'),
      title: `${String(action || 'DATA_CHANGE')} · ${module}`,
      detail: String(extra.detail || `${String(action || 'DATA_CHANGE')} ${recordPath}`).slice(0, 900),
      module,
      collection: module,
      recordPath: recordPath.slice(0, 500),
      recordId: recordId.slice(0, 200),
      fields,
      preview,
      actorUid: String(user.uid || ''),
      actorId: String(user.uid || ''),
      actorEmail: String(user.email || ''),
      actorName: String(context.actorName || context.displayName || user.email || user.uid || 'User'),
      role: String(context.role || ''),
      schoolId,
      schoolName: String(context.schoolName || ''),
      sessionId: String(context.sessionId || ''),
      sessionName: String(context.sessionName || ''),
      route: String(context.route || safeRoute()).slice(0, 500),
      clientAt: new Date().toISOString(),
      createdAt: serverTimestamp()
    });
  } catch {
    // Activity logging must never block or break the real school operation.
  }
}

export async function addDoc(reference, data) {
  const result = await rawAddDoc(reference, data);
  void writeAutomaticActivity('CREATE', result, data);
  return result;
}
export async function setDoc(reference, data, ...options) {
  const result = await rawSetDoc(reference, data, ...options);
  void writeAutomaticActivity(options.length ? 'SET/MERGE' : 'SET', reference, data);
  return result;
}
export async function updateDoc(reference, data, ...rest) {
  const result = await rawUpdateDoc(reference, data, ...rest);
  void writeAutomaticActivity('UPDATE', reference, data);
  return result;
}
export async function deleteDoc(reference) {
  const path = referencePath(reference);
  const module = pathModule(reference);
  const recordId = pathRecordId(reference);
  const result = await rawDeleteDoc(reference);
  void writeAutomaticActivity('DELETE', reference, null, { path, module, recordId, detail: `DELETE ${path}` });
  return result;
}
export function writeBatch(firestore) {
  const batch = rawWriteBatch(firestore);
  const operations = [];
  const proxy = {
    set(reference, data, ...options) { batch.set(reference, data, ...options); operations.push({ action: options.length ? 'SET/MERGE' : 'SET', reference, data }); return proxy; },
    update(reference, data, ...rest) { batch.update(reference, data, ...rest); operations.push({ action: 'UPDATE', reference, data }); return proxy; },
    delete(reference) { batch.delete(reference); operations.push({ action: 'DELETE', reference, data: null }); return proxy; },
    async commit() {
      const result = await batch.commit();
      const modules = [...new Set(operations.map((row) => pathModule(row.reference)).filter(Boolean))];
      void writeAutomaticActivity('BATCH_COMMIT', { path: 'batch' }, { operationCount: operations.length }, { module: modules.join(', ') || 'batch', detail: `BATCH_COMMIT ${operations.length} operation(s): ${modules.join(', ')}` });
      return result;
    }
  };
  return proxy;
}
export async function runTransaction(firestore, updateFunction, ...options) {
  const operations = [];
  const result = await rawRunTransaction(firestore, async (transaction) => {
    const proxy = {
      get(reference) { return transaction.get(reference); },
      set(reference, data, ...setOptions) { transaction.set(reference, data, ...setOptions); operations.push({ action: setOptions.length ? 'SET/MERGE' : 'SET', reference, data }); return proxy; },
      update(reference, data, ...rest) { transaction.update(reference, data, ...rest); operations.push({ action: 'UPDATE', reference, data }); return proxy; },
      delete(reference) { transaction.delete(reference); operations.push({ action: 'DELETE', reference, data: null }); return proxy; }
    };
    return updateFunction(proxy);
  }, ...options);
  const modules = [...new Set(operations.map((row) => pathModule(row.reference)).filter(Boolean))];
  void writeAutomaticActivity('TRANSACTION_COMMIT', { path: 'transaction' }, { operationCount: operations.length }, { module: modules.join(', ') || 'transaction', detail: `TRANSACTION_COMMIT ${operations.length} operation(s): ${modules.join(', ')}` });
  return result;
}

export function schoolCollectionRef(dbInstance, schoolId, ...segments) {
  const id = normalizeSchoolId(schoolId);
  return id === DEFAULT_SCHOOL_ID ? rawCollection(dbInstance, ...segments) : rawCollection(dbInstance, 'schools', id, ...segments);
}
export function schoolDocRef(dbInstance, schoolId, ...segments) {
  const id = normalizeSchoolId(schoolId);
  return id === DEFAULT_SCHOOL_ID ? rawDoc(dbInstance, ...segments) : rawDoc(dbInstance, 'schools', id, ...segments);
}
export function profileSchoolIds(profile) {
  if (!profile || typeof profile !== 'object') return [DEFAULT_SCHOOL_ID];
  const raw = Array.isArray(profile.schoolIds) ? profile.schoolIds : (profile.schoolId ? [profile.schoolId] : []);
  const ids = [...new Set(raw.map(normalizeSchoolId).filter(Boolean))];
  return ids.length ? ids : [DEFAULT_SCHOOL_ID];
}
export function profileCanAccessSchool(profile, schoolId) {
  const role = String(profile?.role || '').trim().toLowerCase();
  if (role === 'owner') return true;
  return profileSchoolIds(profile).includes(normalizeSchoolId(schoolId));
}

// V786.6 DEEP SCHOOL ISOLATION: every non-global Firestore read/write is scoped
// to the active school. SCH-001 intentionally keeps its legacy root namespace;
// SCH-002+ are always under /schools/{schoolId}/.
export function assertActiveSchoolScope(reference) {
  const id = getActiveSchoolId();
  const path = referencePath(reference);
  if (isLegacySchoolId(id)) return true;
  if (path.startsWith(`schools/${id}/`)) return true;
  if (path === 'users' || path.startsWith('users/') || path === 'schools' || path.startsWith('schools/') || path === 'activityLogs' || path.startsWith('activityLogs/')) return true;
  throw new Error(`SCHOOL_ISOLATION_V786: unscoped reference for ${id}: ${path}`);
}

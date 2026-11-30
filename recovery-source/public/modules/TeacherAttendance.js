import { createElement as h, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeDollarSign, CalendarDays, CheckCircle2, ClipboardCheck, Clock, LockKeyhole, Printer, QrCode, Save, ScanLine, Search, ShieldCheck, UserCog } from 'lucide-react';
import { collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, schoolCollectionRef, schoolDocRef, getActiveSchoolId, DEFAULT_SCHOOL_ID } from './schoolFirestore.js?v=V45-FIREBASE-DEEP-FIX';
import { db, firebaseReady } from './firebase.js?v=V45-FIREBASE-DEEP-FIX';

const UNIVERSAL_ATTENDANCE_QR_URL = 'https://the-one-school-system-zafarwal.web.app/portal/teacher-attendance?attendanceScan=1&station=main-notice-board';
const UNIVERSAL_ATTENDANCE_QR_ASSET = '/assets/teacher-attendance-universal-qr.png';
const QR_OVERTIME_GRACE_MINUTES = 30;

const DEFAULT_SCHOOL_TIMINGS = Object.freeze({
  winter: {
    regular: { schoolOpen: '08:00', assemblyTime: '08:30', schoolOff: '14:30', schoolClose: '15:30' },
    friday: { schoolOpen: '08:00', assemblyTime: '08:30', schoolOff: '12:30', schoolClose: '13:00' },
  },
  summer: {
    regular: { schoolOpen: '07:00', assemblyTime: '07:30', schoolOff: '13:30', schoolClose: '14:00' },
    friday: { schoolOpen: '07:00', assemblyTime: '07:30', schoolOff: '11:00', schoolClose: '11:00' },
  },
});

function safeText(value, fallback = '') { return String(value ?? fallback).trim(); }
function teacherAttendanceCollectionRefs() {
  const refs = [collection(db, 'teacherAttendance')];
  // SCH-001 is the legacy/root namespace. If an old deployment left the browser
  // on another active-school id, the existing Zafarwal TCH1 attendance must still
  // be discoverable without moving or duplicating any data. Keep the active-school
  // reference first so multi-school data remains authoritative.
  if (getActiveSchoolId() !== DEFAULT_SCHOOL_ID) refs.push(schoolCollectionRef(db, DEFAULT_SCHOOL_ID, 'teacherAttendance'));
  return refs;
}
function teacherAttendanceDocRefs(id) {
  const refs = [doc(db, 'teacherAttendance', id)];
  if (getActiveSchoolId() !== DEFAULT_SCHOOL_ID) refs.push(schoolDocRef(db, DEFAULT_SCHOOL_ID, 'teacherAttendance', id));
  return refs;
}
function dateKey(date) {
  const value = date instanceof Date ? date : new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}
function parseDate(value) {
  const match = safeText(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const result = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(result.getTime()) ? null : result;
}
function monthTabs(startDate, endDate) {
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (!start || !end || end < start) return [];
  const first = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);
  const count = ((last.getFullYear() - first.getFullYear()) * 12) + last.getMonth() - first.getMonth() + 1;
  return Array.from({ length: count }, (_, index) => {
    const month = new Date(first.getFullYear(), first.getMonth() + index, 1);
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const firstDay = index === 0 ? start.getDate() : 1;
    const lastDay = index === count - 1 ? end.getDate() : daysInMonth;
    const days = Array.from({ length: Math.max(0, lastDay - firstDay + 1) }, (_, dayIndex) => {
      const date = new Date(month.getFullYear(), month.getMonth(), firstDay + dayIndex);
      return { dateKey: dateKey(date), date, dayNumber: date.getDate(), weekday: date.getDay() };
    });
    return {
      key: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
      label: month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      shortLabel: month.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      days,
    };
  });
}
function timeMinutes(value) {
  const match = safeText(value).match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function minutesText(value) {
  const minutes = Math.max(0, Math.round(Number(value) || 0));
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}
function currentTimeText() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
function durationBetween(start, end) {
  const a = timeMinutes(start); const b = timeMinutes(end);
  return a === null || b === null || b < a ? 0 : b - a;
}
function dayMinutes(record = {}) {
  const regular = durationBetween(record.checkIn, record.checkOut);
  const leave = durationBetween(record.leaveOut, record.leaveIn);
  const overtime = durationBetween(record.overtimeIn, record.overtimeOut);
  return Math.max(0, regular - leave + overtime);
}
function monthsInSchool(joiningDate, cutoff) {
  const start = parseDate(joiningDate);
  const end = parseDate(cutoff) || new Date();
  if (!start || end < start) return 0;
  let months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
  if (end.getDate() >= start.getDate()) months += 1;
  return Math.max(0, months);
}
function normalizeTiming(value) {
  const source = value && typeof value === 'object' ? value : {};
  const copy = JSON.parse(JSON.stringify(DEFAULT_SCHOOL_TIMINGS));
  ['winter', 'summer'].forEach((season) => ['regular', 'friday'].forEach((type) => {
    const saved = source?.[season]?.[type] || {};
    copy[season][type] = {
      schoolOpen: safeText(saved.schoolOpen, copy[season][type].schoolOpen),
      assemblyTime: safeText(saved.assemblyTime, saved.assembly || copy[season][type].assemblyTime),
      schoolOff: safeText(saved.schoolOff, saved.studentOff || saved.dismissalTime || copy[season][type].schoolOff),
      schoolClose: safeText(saved.schoolClose, copy[season][type].schoolClose),
    };
  }));
  return copy;
}
function timingForDate(sessionRecord, date) {
  const season = [10, 11, 0, 1].includes(date.getMonth()) ? 'winter' : 'summer';
  const type = date.getDay() === 5 ? 'friday' : 'regular';
  return { season, type, ...normalizeTiming(sessionRecord?.schoolTimings)[season][type] };
}
function holidayMeta(sessionRecord, day) {
  if (day.weekday === 0) return { locked: true, code: 'S', label: 'Sunday' };
  const record = sessionRecord?.calendarRecords?.[day.dateKey];
  const vacations = Array.isArray(sessionRecord?.academicVacations) ? sessionRecord.academicVacations : [];
  const vacation = vacations.find((item) => day.dateKey >= safeText(item.startDate) && day.dateKey <= safeText(item.endDate));
  const type = safeText(record?.type).toLowerCase();
  const holiday = vacation || type.includes('holiday') || type.includes('vacation') || type.includes('closed');
  return holiday ? { locked: true, code: 'H', label: safeText(vacation?.label || record?.title || 'Holiday') } : { locked: false, code: '', label: '' };
}
function attendanceDocId(sessionId, monthKey, teacherId) {
  return [sessionId, monthKey, teacherId].map((value) => safeText(value).replace(/[^A-Za-z0-9_-]/g, '_')).join('__');
}
function hasPermission(profile, permission) {
  return Boolean(profile?.role === 'owner' || profile?.permissions?.all || profile?.permissions?.[permission]);
}
function teacherType(item) {
  const explicit = safeText(item?.staffType || item?.appointmentType || item?.type).toLowerCase();
  if (explicit === 'teacher') return true;
  if (explicit === 'employee') return false;
  return /teacher|principal|lecturer|tutor/i.test(safeText(item?.designation || item?.role || item?.position));
}
function staffLifecycleStatus(item) {
  const status = safeText(item?.status, 'active').toLowerCase();
  return ['leave', 'deleted', 'inactive', 'left', 'archived'].includes(status) ? 'leave' : 'active';
}
function belongsToSession(item, sessionRecord) {
  if (!sessionRecord) return false;
  const itemId = safeText(item?.sessionId);
  const itemName = safeText(item?.sessionName || item?.academicSession);
  if (itemId) return itemId === safeText(sessionRecord.id);
  if (itemName) return itemName === safeText(sessionRecord.sessionName);
  return safeText(sessionRecord.status).toLowerCase() === 'active';
}
function teacherCaption(item) {
  return `${safeText(item.designation, 'Teacher')} · ${safeText(item.name, 'Unnamed')}`;
}
function profilePhoto(item) {
  const attachmentPhoto = item?.attachments?.photo;
  return safeText(
    item?.photoDataUrl ||
    item?.photoUrl ||
    item?.profilePhoto ||
    item?.profilePhotoUrl ||
    item?.picture ||
    item?.pictureUrl ||
    item?.imageUrl ||
    item?.imageDataUrl ||
    item?.photo ||
    attachmentPhoto?.dataUrl ||
    attachmentPhoto?.url ||
    attachmentPhoto?.downloadURL ||
    attachmentPhoto?.photoUrl ||
    item?.media?.photo?.url ||
    item?.media?.photo?.dataUrl
  );
}
function profileFieldValue(record, paths) {
  return (Array.isArray(paths) ? paths : [paths]).some((path) => {
    const value = String(path || '').split('.').reduce((current, key) => current == null ? undefined : current[key], record || {});
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'number') return Number.isFinite(value);
    return String(value ?? '').trim() !== '';
  });
}
const TEACHER_PROFILE_FIELDS = [
  ['Teacher ID', ['staffCode', 'teacherNo', 'id']], ['Name', 'name'], ['Father Name', 'fatherName'], ['Phone', 'phone'], ['City', 'city'],
  ['Picture', ['photoDataUrl', 'attachments.photo.dataUrl', 'photoUrl', 'imageUrl']], ['Designation', 'designation'], ['Joining Date', 'joiningDate'],
  ['Monthly Pay', ['agreementPay', 'monthlyPay', 'pay']], ['Qualification', ['qualification', 'skills']], ['Work Type', 'workType'], ['Academic Session', ['sessionName', 'academicSession']], ['Status', 'status']
];
function teacherProfileCompletion(item) {
  const missing = TEACHER_PROFILE_FIELDS.filter(([, paths]) => !profileFieldValue(item, paths)).map(([label]) => label);
  const percentage = Math.round(((TEACHER_PROFILE_FIELDS.length - missing.length) / TEACHER_PROFILE_FIELDS.length) * 100);
  return { percentage, missing };
}
function TeacherProfileCompletion({ item }) {
  const result = teacherProfileCompletion(item);
  const complete = result.percentage === 100;
  const note = result.missing.length ? `${result.missing.length} field${result.missing.length === 1 ? '' : 's'} remaining: ${result.missing.slice(0, 4).join(', ')}${result.missing.length > 4 ? '…' : ''}` : 'All selected profile data is complete.';
  return h('div', { className: `profile-completion-banner ${complete ? 'complete' : 'incomplete'}` },
    h('div', { className: 'profile-completion-ring', style: { '--profile-progress': `${result.percentage * 3.6}deg` } }, h('strong', null, `${result.percentage}%`)),
    h('div', { className: 'profile-completion-copy' }, h('span', null, 'PROFILE COMPLETION'), h('strong', null, complete ? 'Complete Data — 100%' : `Complete Remaining Data — ${result.percentage}%`), h('small', null, note)),
    h('div', { className: 'profile-completion-track', title: note }, h('i', { style: { width: `${result.percentage}%` } }))
  );
}
function teacherFrozenCode(item) {
  const idMatch = safeText(item?.id).match(/(?:^|_)(TCH\d+)$/i);
  return safeText(item?.staffCode || item?.teacherNo || item?.teacherCode || idMatch?.[1], 'TCH—').toUpperCase();
}
function normalizeTeacherIdentifier(value) {
  // SINGLE CANONICAL TEACHER ID: TCH1.
  return safeText(value).toUpperCase().replace(/\s+/g, '').replace(/^TEACHER_/, '');
}
function sameTeacherIdentity(a, b) {
  const left = normalizeTeacherIdentifier(a);
  const right = normalizeTeacherIdentifier(b);
  return Boolean(left && right && left === right);
}
function profileTeacherIdentifier(profile = {}) {
  return normalizeTeacherIdentifier(profile.teacherId || profile.staffCode || profile.teacherCode || profile.teacherCodeFrozen || profile.linkedRecordId);
}
function mergeOwnTeacherProfile(record = {}, profile = {}, firebaseUser = null, sessionRecord = null, linkSource = 'login-profile') {
  const uid = safeText(firebaseUser?.uid || profile.uid || record.linkedUid || record.portalUid || record.uid);
  const email = safeText(record.email || profile.email || firebaseUser?.email).toLowerCase();
  const linkedCode = profileTeacherIdentifier(profile);
  const recordCode = normalizeTeacherIdentifier(record.staffCode || record.teacherNo || record.teacherCode);
  const code = recordCode || linkedCode;
  const id = safeText(code || linkedCode || record.id || record.__documentId || uid);
  return {
    ...profile,
    ...record,
    id,
    __documentId: safeText(record.__documentId || (record.__fromFirestore === true ? record.id : '')),
    __autoLinked: true,
    __linkSource: linkSource,
    __profileLinkMissing: !/^TCH\d+$/.test(linkedCode),
    staffType: 'teacher',
    appointmentType: 'teacher',
    staffCode: safeText(code || record.staffCode || record.teacherNo || record.teacherCode),
    teacherNo: safeText(code || record.teacherNo || record.staffCode || record.teacherCode),
    teacherCode: safeText(code || record.teacherCode || record.staffCode || record.teacherNo),
    name: safeText(record.name || profile.displayName || profile.name || (email ? email.split('@')[0] : ''), 'Teacher'),
    displayName: safeText(record.displayName || record.name || profile.displayName || profile.name, 'Teacher'),
    email,
    phone: safeText(record.phone || record.mobile || profile.phone || profile.mobile),
    photoDataUrl: safeText(record.photoDataUrl || record.attachments?.photo?.dataUrl || record.photoUrl || record.profilePhoto || record.profilePhotoUrl || record.picture || record.pictureUrl || record.imageUrl || record.imageDataUrl || record.photo || profile.photoDataUrl || profile.photoUrl || profile.profilePhoto || profile.profilePhotoUrl || profile.picture || profile.pictureUrl || profile.imageUrl || profile.imageDataUrl || profile.photo),
    photoUrl: safeText(record.photoUrl || record.profilePhotoUrl || record.pictureUrl || record.imageUrl || profile.photoUrl || profile.profilePhotoUrl || profile.pictureUrl || profile.imageUrl),
    designation: safeText(record.designation || profile.designation, 'Teacher'),
    status: safeText(record.status || profile.status, 'active'),
    linkedUid: safeText(record.linkedUid || record.portalUid || record.portalUserUid || uid),
    portalUid: safeText(record.portalUid || record.linkedUid || record.portalUserUid || uid),
    sessionId: safeText(record.sessionId || sessionRecord?.id),
    sessionName: safeText(record.sessionName || record.academicSession || sessionRecord?.sessionName || sessionRecord?.name),
    academicSession: safeText(record.academicSession || record.sessionName || sessionRecord?.sessionName || sessionRecord?.name),
  };
}
async function resolveOwnTeacherStaff(profile = {}, firebaseUser = null, sessionRecord = null) {
  const uid = safeText(firebaseUser?.uid || profile.uid);
  const email = safeText(profile.email || firebaseUser?.email).toLowerCase();
  const linkedCode = profileTeacherIdentifier(profile);
  let dashboardSnapshot = null;
  if (db && uid) {
    try {
      const snapshot = await getDoc(doc(db, 'teacherDashboardSnapshots', uid));
      if (snapshot.exists()) dashboardSnapshot = snapshot.data();
    } catch { /* Own dashboard snapshot is an optional fallback. */ }
  }

  let found = null;
  let source = '';
  const acceptSnapshot = (snapshot, nextSource) => {
    if (!snapshot?.exists?.()) return false;
    found = { id: snapshot.id, ...snapshot.data(), __documentId: snapshot.id, __fromFirestore: true };
    source = nextSource;
    return true;
  };
  const acceptQuery = (snapshot, nextSource) => {
    if (!snapshot?.docs?.length) return false;
    const row = snapshot.docs[0];
    found = { id: row.id, ...row.data(), __documentId: row.id, __fromFirestore: true };
    source = nextSource;
    return true;
  };

  if (db && linkedCode) {
    try { acceptSnapshot(await getDoc(doc(db, 'staff', linkedCode)), 'staff-document'); } catch { /* Legacy staff IDs are often auto-generated. */ }
  }
  const queryCandidates = [];
  if (uid) queryCandidates.push(['linkedUid', uid, 'linked-uid'], ['portalUid', uid, 'portal-uid'], ['portalUserUid', uid, 'portal-user-uid'], ['uid', uid, 'staff-uid']);
  if (linkedCode) queryCandidates.push(['staffCode', linkedCode, 'staff-code'], ['teacherNo', linkedCode, 'teacher-number'], ['teacherCode', linkedCode, 'teacher-code']);
  if (email) queryCandidates.push(['email', email, 'email']);
  for (const [field, value, nextSource] of queryCandidates) {
    if (found) break;
    try { acceptQuery(await getDocs(query(collection(db, 'staff'), where(field, '==', value))), nextSource); } catch { /* Try the next secure identity field. */ }
  }

  if (!found && dashboardSnapshot?.staff) {
    found = { ...dashboardSnapshot.staff, id: safeText(dashboardSnapshot.staff.id || dashboardSnapshot.teacherId || linkedCode || uid) };
    source = 'teacher-dashboard-snapshot';
  }
  if (!found && dashboardSnapshot?.teacherId) {
    found = { id: safeText(dashboardSnapshot.teacherId), staffCode: safeText(dashboardSnapshot.teacherId), name: safeText(profile.displayName), designation: safeText(profile.designation) };
    source = 'teacher-dashboard-link';
  }
  if (!found) {
    found = { id: safeText(linkedCode || uid), staffCode: linkedCode, teacherNo: linkedCode };
    source = linkedCode ? 'login-profile-link' : 'secure-login-uid';
  }
  return {
    teacher: mergeOwnTeacherProfile(found, profile, firebaseUser, sessionRecord, source),
    snapshotAttendance: Array.isArray(dashboardSnapshot?.attendance) ? dashboardSnapshot.attendance : [],
  };
}
function subscribeMergedRecords(references, onRows) {
  const buckets = new Map();
  const publish = () => {
    const merged = new Map();
    for (const rows of buckets.values()) rows.forEach((row) => merged.set(safeText(row.id), row));
    onRows([...merged.values()]);
  };
  const unsubscribers = references.map((reference, index) => onSnapshot(reference, (snapshot) => {
    buckets.set(index, snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    publish();
  }, () => {
    buckets.set(index, []);
    publish();
  }));
  return () => unsubscribers.forEach((unsubscribe) => { try { unsubscribe(); } catch { /* no-op */ } });
}
function recordMatchesTeacher(record = {}, teacher = {}, profile = {}, firebaseUser = null) {
  if (!record) return false;
  const uid = safeText(firebaseUser?.uid || profile.uid);
  const email = safeText(profile.email || firebaseUser?.email || teacher?.email).toLowerCase();
  const ids = new Set([
    teacher?.id, teacher?.__documentId, teacher?.teacherId,
    teacher?.staffCode, teacher?.teacherNo, teacher?.teacherCode,
    profile?.teacherId, profile?.staffCode, profile?.teacherCode, profile?.teacherCodeFrozen, profile?.linkedRecordId,
    profile?.teacherCodeFrozen
  ].map((value) => safeText(value)).filter(Boolean));
  const recordIds = [record.teacherId, record.teacherCode, record.staffCode, record.teacherNo, record.employeeId, record.employeeCode, record.tchId];
  const recordUids = [record.teacherUid, record.linkedUid, record.portalUid, record.portalUserUid, record.uid];
  return Boolean(
    (uid && recordUids.some((value) => safeText(value) === uid))
    || (email && safeText(record.teacherEmail || record.email).toLowerCase() === email)
    || recordIds.some((value) => {
      const raw = safeText(value);
      return [...ids].some((candidate) => sameTeacherIdentity(raw, candidate));
    })
  );
}

function recordMatchesSession(record = {}, sessionRecord = {}, monthKey = '') {
  if (!record || !sessionRecord) return false;
  const recordSessionId = safeText(record.sessionId);
  const selectedSessionId = safeText(sessionRecord.id || sessionRecord.sessionId);
  const recordSessionName = normalizeTeacherIdentifier(record.sessionName || record.academicSession);
  const selectedSessionName = normalizeTeacherIdentifier(sessionRecord.sessionName || sessionRecord.name || sessionRecord.academicSession);
  if (recordSessionId && selectedSessionId && recordSessionId === selectedSessionId) return true;
  if (recordSessionName && selectedSessionName && recordSessionName === selectedSessionName) return true;
  // Legacy/Owner records can carry a stale sessionId after a session was recreated.
  // If the selected session's real date range contains the saved month, keep the
  // historical attendance visible instead of rejecting an otherwise valid record.
  if (monthKey) {
    const start = safeText(sessionRecord.startDate || sessionRecord.sessionStartDate);
    const end = safeText(sessionRecord.endDate || sessionRecord.sessionEndDate);
    if (start && end && monthKey >= start.slice(0, 7) && monthKey <= end.slice(0, 7)) return true;
  }
  return false;
}

function attendanceIdentitySpecs(uid, email, teacher = {}, profile = {}) {
  const values = [];
  const add = (field, value, normalizer = (v) => safeText(v)) => {
    const normalized = normalizer(value);
    if (!normalized) return;
    const key = `${field}:${normalized.toLowerCase()}`;
    if (!values.some((item) => item.key === key)) values.push({ field, value: normalized, key });
  };
  // Canonical identity is TCH code only. All new reads/writes use the same ID.
  const identityValues = [teacher.id, teacher.__documentId, teacher.staffCode, teacher.teacherNo, teacher.teacherCode, profile.teacherId, profile.staffCode, profile.teacherCode, profile.linkedRecordId];
  identityValues.forEach((value) => add('teacherCode', value, normalizeTeacherIdentifier));
  identityValues.forEach((value) => { add('teacherId', value, normalizeTeacherIdentifier); add('staffCode', value, normalizeTeacherIdentifier); add('teacherNo', value, normalizeTeacherIdentifier); add('employeeId', value, normalizeTeacherIdentifier); add('employeeCode', value, normalizeTeacherIdentifier); add('tchId', value, normalizeTeacherIdentifier); });
  add('teacherUid', uid); add('linkedUid', uid); add('portalUid', uid); add('portalUserUid', uid); add('uid', uid);
  add('teacherEmail', email, (v) => safeText(v).toLowerCase()); add('email', email, (v) => safeText(v).toLowerCase());
  return values;
}

function sessionFromAttendanceRecord(record = {}) {
  const monthKey = safeText(record.monthKey || record.month).slice(0, 7);
  const name = safeText(record.sessionName || record.academicSession);
  if (!monthKey && !name) return null;
  const yearMatch = name.match(/(\d{4})\s*[-/]\s*(\d{4})/);
  const startYear = Number(yearMatch?.[1] || monthKey.slice(0, 4));
  const endYear = Number(yearMatch?.[2] || startYear + 1);
  if (!Number.isFinite(startYear) || startYear < 1900) return null;
  const startDate = safeText(record.sessionStartDate, `${startYear}-01-01`);
  const endDate = safeText(record.sessionEndDate, `${endYear}-12-31`);
  return normalizeTeacherSession({
    id: safeText(record.sessionId, `attendance-${startYear}-${endYear}`),
    sessionId: safeText(record.sessionId, `attendance-${startYear}-${endYear}`),
    sessionName: name || `${startYear}-${endYear}`,
    startDate, endDate, status: 'closed'
  });
}
function initials(item) {
  return safeText(item.name, 'T').split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
}
function localStoreKey(sessionId) { return `toss:teacherAttendance:${sessionId}`; }
function inferredSessionDates(name, startDate, endDate) {
  const year = safeText(startDate).slice(0, 4) || (safeText(name).match(/^\d{4}$/)?.[0] || '');
  return {
    startDate: safeText(startDate, year ? `${year}-01-01` : ''),
    endDate: safeText(endDate, year ? `${year}-12-31` : ''),
  };
}
function normalizeTeacherSession(source = {}, activeId = '') {
  const id = safeText(source.id || source.sessionId || source.activeSessionId || activeId);
  if (!id || id === 'no-active-session') return null;
  const rawName = safeText(source.sessionName || source.name || source.session || source.activeSessionName || safeText(source.startDate || source.activeSessionStart).slice(0, 4));
  const dates = inferredSessionDates(rawName, source.startDate || source.activeSessionStart, source.endDate || source.activeSessionEnd);
  const sessionName = safeText(rawName, safeText(dates.startDate).slice(0, 4));
  return {
    ...source,
    id,
    sessionId: id,
    sessionName,
    name: sessionName,
    startDate: dates.startDate,
    endDate: dates.endDate,
    status: id === safeText(activeId || source.activeSessionId || id) ? 'active' : safeText(source.status, 'closed').toLowerCase(),
    activeSessionId: safeText(activeId || source.activeSessionId || id),
    schoolTimings: normalizeTiming(source.schoolTimings),
    calendarRecords: source.calendarRecords && typeof source.calendarRecords === 'object' ? source.calendarRecords : {},
    academicVacations: Array.isArray(source.academicVacations) ? source.academicVacations : [],
  };
}
function readLocalTeacherSessionFallback() {
  try {
    const settings = JSON.parse(localStorage.getItem('toss:settings') || '{}');
    const activeId = safeText(settings.activeSessionId);
    const localRows = JSON.parse(localStorage.getItem('toss:sessions') || '[]');
    const activeRow = Array.isArray(localRows) ? localRows.find((item) => safeText(item.id) === activeId) : null;
    const viewed = JSON.parse(localStorage.getItem('toss:viewSession') || 'null');
    const source = activeRow || (safeText(viewed?.id) === activeId ? viewed : null) || {
      id: activeId,
      activeSessionId: activeId,
      sessionName: settings.session || settings.activeSessionName,
      startDate: settings.activeSessionStart,
      endDate: settings.activeSessionEnd,
      status: 'active',
    };
    return normalizeTeacherSession(source, activeId);
  } catch { return null; }
}
async function resolveTeacherActiveSession() {
  const local = readLocalTeacherSessionFallback();
  if (!db) return local;
  let settings = {};
  let publicActive = {};
  let publicCalendar = {};
  try {
    const [settingsSnap, activeSnap, calendarSnap] = await Promise.all([
      getDoc(doc(db, 'settings', 'general')).catch(() => null),
      getDoc(doc(db, 'publicContent', 'activeSession')).catch(() => null),
      getDoc(doc(db, 'publicContent', 'academicCalendar')).catch(() => null),
    ]);
    settings = settingsSnap?.exists?.() ? settingsSnap.data() : {};
    publicActive = activeSnap?.exists?.() ? activeSnap.data() : {};
    publicCalendar = calendarSnap?.exists?.() ? calendarSnap.data() : {};
  } catch { /* Fall through to the local cache. */ }
  const activeId = safeText(settings.activeSessionId || publicActive.activeSessionId || publicCalendar.sessionId || local?.id);
  if (!activeId || activeId === 'no-active-session') return local;
  let sessionDocument = {};
  try {
    const sessionSnap = await getDoc(doc(db, 'sessions', activeId));
    if (sessionSnap.exists()) sessionDocument = sessionSnap.data();
  } catch { /* Older Firestore Rules may block the sessions collection for Teacher accounts. */ }
  const merged = {
    ...(local || {}),
    ...publicActive,
    ...publicCalendar,
    ...settings,
    ...sessionDocument,
    id: activeId,
    activeSessionId: activeId,
    sessionName: sessionDocument.sessionName || publicCalendar.sessionName || settings.session || settings.activeSessionName || publicActive.session || publicActive.activeSessionName || local?.sessionName,
    startDate: sessionDocument.startDate || publicCalendar.startDate || settings.activeSessionStart || publicActive.activeSessionStart || local?.startDate,
    endDate: sessionDocument.endDate || publicCalendar.endDate || settings.activeSessionEnd || publicActive.activeSessionEnd || local?.endDate,
    schoolTimings: sessionDocument.schoolTimings || publicCalendar.schoolTimings || publicActive.schoolTimings || local?.schoolTimings,
    calendarRecords: sessionDocument.calendarRecords || publicCalendar.calendarRecords || local?.calendarRecords,
    academicVacations: sessionDocument.academicVacations || publicCalendar.academicVacations || local?.academicVacations,
    status: 'active',
  };
  const normalized = normalizeTeacherSession(merged, activeId);
  if (normalized) {
    try {
      const current = JSON.parse(localStorage.getItem('toss:settings') || '{}');
      localStorage.setItem('toss:settings', JSON.stringify({
        ...current,
        activeSessionId: normalized.id,
        session: normalized.sessionName,
        activeSessionName: normalized.sessionName,
        activeSessionStart: normalized.startDate,
        activeSessionEnd: normalized.endDate,
      }));
      localStorage.setItem('toss:viewSession', JSON.stringify(normalized));
    } catch { /* Browser storage may be unavailable. */ }
  }
  return normalized || local;
}

export default function TeacherAttendanceModule({ session }) {
  const [sessions, setSessions] = useState(() => { const fallback = readLocalTeacherSessionFallback(); return fallback ? [fallback] : []; });
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionLoadNote, setSessionLoadNote] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [staffRows, setStaffRows] = useState([]);
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedMonthKey, setSelectedMonthKey] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [days, setDays] = useState({});
  const [dirty, setDirty] = useState(false);
  const [dirtyTimeFields, setDirtyTimeFields] = useState({});
  const [savingTimeField, setSavingTimeField] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState('attendance');
  const [payRows, setPayRows] = useState([]);
  const [payAdjustments, setPayAdjustments] = useState({ paid: '', advance: '', cut: '', tax: '', fine: '', bonus: '', previous: '', bonusPaid: '' });
  const [bonusPayRule, setBonusPayRule] = useState('basic');
  const [clockNow, setClockNow] = useState(() => new Date());
  const [qrBusy, setQrBusy] = useState(false);
  const [qrResult, setQrResult] = useState('');
  const qrProcessedRef = useRef(false);

  const teacherSelfMode = safeText(session.profile?.role).toLowerCase() === 'teacher';
  const canView = teacherSelfMode || hasPermission(session.profile, 'teacherAttendance.view') || hasPermission(session.profile, 'teacherAttendance.manage');
  const canManage = teacherSelfMode || hasPermission(session.profile, 'teacherAttendance.manage');
  const canCorrectHistoricalAttendance = session.profile?.role === 'owner' || hasPermission(session.profile, 'teacherAttendance.historical.correct');
  const canUnfreezePay = session.profile?.role === 'owner' || hasPermission(session.profile, 'teacherPay.unfreeze');

  useEffect(() => {
    let disposed = false;
    const hydrateTeacherSession = async (reason = '') => {
      if (!teacherSelfMode && !reason) return;
      setSessionLoading(true);
      const fallback = await resolveTeacherActiveSession();
      if (disposed) return;
      if (fallback) {
        setSessions((current) => {
          const others = current.filter((item) => safeText(item.id) !== safeText(fallback.id));
          return [fallback, ...others];
        });
        setSelectedSessionId(fallback.id);
        setSessionLoadNote(reason ? 'Active Session loaded through the secure Teacher fallback.' : '');
      } else {
        setSessionLoadNote('No Active Session is saved in School Settings.');
      }
      setSessionLoading(false);
    };
    if (db && !session.demo) {
      let unsubStaff = () => undefined;
      let unsubAttendance = () => undefined;
      let unsubPay = () => undefined;
      if (teacherSelfMode) void hydrateTeacherSession();
      const unsubSessions = onSnapshot(collection(db, 'sessions'), (snap) => {
        const rows = snap.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => safeText(item.status).toLowerCase() !== 'deleted');
        if (rows.length) {
          setSessions(rows);
          setSessionLoading(false);
          setSessionLoadNote('');
        } else void hydrateTeacherSession('empty-session-list');
      }, () => void hydrateTeacherSession('sessions-permission-fallback'));

      if (teacherSelfMode) {
        void (async () => {
          const teacherSession = await resolveTeacherActiveSession();
          const resolved = await resolveOwnTeacherStaff(session.profile || {}, session.firebaseUser || null, teacherSession);
          if (disposed) return;
          const ownTeacher = {
            ...resolved.teacher,
            teacherId: safeText(resolved.teacher?.teacherId || session.profile?.teacherId || (resolved.teacher?.__fromFirestore ? resolved.teacher?.id : '') || resolved.teacher?.staffCode),
            teacherCode: safeText(resolved.teacher?.teacherCode || resolved.teacher?.staffCode || session.profile?.teacherCode),
          };
          setStaffRows(ownTeacher?.id ? [ownTeacher] : []);
          if (ownTeacher?.id) setSelectedTeacherId(ownTeacher.id);
          if (resolved.snapshotAttendance.length) setAttendanceRows(resolved.snapshotAttendance);

          const staffDocumentId = safeText(ownTeacher?.__documentId);
          if (staffDocumentId) {
            unsubStaff = onSnapshot(doc(db, 'staff', staffDocumentId), (snapshot) => {
              if (!snapshot.exists() || disposed) return;
              const live = mergeOwnTeacherProfile({ id: snapshot.id, ...snapshot.data(), __documentId: snapshot.id, __fromFirestore: true }, session.profile || {}, session.firebaseUser || null, teacherSession, 'live-staff-document');
              setStaffRows([live]);
              setSelectedTeacherId(live.id);
            }, () => undefined);
          }

          const uid = safeText(session.firebaseUser?.uid || session.profile?.uid);
          const email = safeText(session.profile?.email || session.firebaseUser?.email || ownTeacher?.email).toLowerCase();
          const code = normalizeTeacherIdentifier(ownTeacher?.staffCode || ownTeacher?.teacherNo || ownTeacher?.teacherCode || profileTeacherIdentifier(session.profile || {}));
          // Teacher self-view must see Owner/Admin attendance for every saved month, not only the current session/month.
          // The teacherAttendance rules allow teacher-owned queries by these identity fields.
          const attendanceSpecs = attendanceIdentitySpecs(uid, email, ownTeacher, session.profile || {});
          const attendanceSeen = new Set();
          // IMPORTANT: attendanceIdentitySpecs() returns objects {field,value,key}.
          // Always query the one canonical Teacher Code/ID so Owner and Teacher use the same identity.
          const canonicalTeacherCode = normalizeTeacherIdentifier(ownTeacher?.teacherCode || ownTeacher?.staffCode || ownTeacher?.teacherNo || profileTeacherIdentifier(session.profile || {}));
          const canonicalIdentitySpecs = [
            canonicalTeacherCode ? { field: 'teacherCode', value: canonicalTeacherCode, key: `teacherCode:${canonicalTeacherCode}` } : null,
            canonicalTeacherCode ? { field: 'teacherId', value: canonicalTeacherCode, key: `teacherId:${canonicalTeacherCode}` } : null,
            ...attendanceSpecs
          ].filter(Boolean);
          const attendanceReferences = [];
          const attendanceCollections = teacherAttendanceCollectionRefs();
          canonicalIdentitySpecs
            .filter((spec) => spec && spec.field && spec.value && !attendanceSeen.has(spec.key) && attendanceSeen.add(spec.key))
            .forEach((spec) => attendanceCollections.forEach((attendanceCollection) => {
              attendanceReferences.push(query(attendanceCollection, where(spec.field, '==', spec.value)));
            }));
          if (attendanceReferences.length) {
            unsubAttendance = subscribeMergedRecords(attendanceReferences, (rows) => {
              if (disposed) return;
              const resolvedRows = rows.length ? rows : resolved.snapshotAttendance;
              setAttendanceRows(resolvedRows);
              // If the Teacher cannot read the historical sessions collection, derive
              // selectable historical sessions from the actual attendance records.
              const derived = resolvedRows.map(sessionFromAttendanceRecord).filter(Boolean);
              if (derived.length) setSessions((current) => {
                const merged = new Map(current.map((item) => [safeText(item.id), item]));
                derived.forEach((item) => { if (!merged.has(item.id)) merged.set(item.id, item); });
                return [...merged.values()];
              });
            });
          }

          const payrollSpecs = [['teacherEmail', email], ['teacherCode', code]];
          const payrollSeen = new Set();
          const payrollReferences = payrollSpecs
            .filter(([field, value]) => value && !payrollSeen.has(`${field}:${value}`) && payrollSeen.add(`${field}:${value}`))
            .map(([field, value]) => query(collection(db, 'payroll'), where(field, '==', value)));
          if (payrollReferences.length) unsubPay = subscribeMergedRecords(payrollReferences, (rows) => { if (!disposed) setPayRows(rows); });
        })().catch(() => {
          if (disposed) return;
          const fallback = mergeOwnTeacherProfile({}, session.profile || {}, session.firebaseUser || null, readLocalTeacherSessionFallback(), 'secure-login-fallback');
          setStaffRows(fallback.id ? [fallback] : []);
          if (fallback.id) setSelectedTeacherId(fallback.id);
        });
      } else {
        unsubStaff = onSnapshot(collection(db, 'staff'), (snap) => setStaffRows(snap.docs.map((item) => ({ id: item.id, ...item.data() }))), () => setStaffRows([]));
        unsubAttendance = subscribeMergedRecords(teacherAttendanceCollectionRefs(), (rows) => setAttendanceRows(rows));
        unsubPay = onSnapshot(collection(db, 'payroll'), (snap) => setPayRows(snap.docs.map((item) => ({ id: item.id, ...item.data() }))), () => setPayRows([]));
      }
      return () => { disposed = true; unsubSessions(); unsubStaff(); unsubAttendance(); unsubPay(); };
    }
    const localFallback = readLocalTeacherSessionFallback();
    const localSessions = JSON.parse(localStorage.getItem('toss:sessions') || '[]');
    setSessions(localFallback ? [localFallback, ...localSessions.filter((item) => safeText(item.id) !== safeText(localFallback.id))] : localSessions);
    setSessionLoading(false);
    const general = JSON.parse(localStorage.getItem('toss:settings') || '{}');
    const activeId = safeText(general.activeSessionId || localFallback?.id);
    const localStaff = JSON.parse(localStorage.getItem(`toss:staff:${activeId}`) || '[]');
    const localAttendance = JSON.parse(localStorage.getItem(localStoreKey(activeId)) || '[]');
    const allLocalPay = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index) || '';
      if (!key.startsWith('toss:payroll:')) continue;
      try {
        const rows = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(rows)) allLocalPay.push(...rows);
      } catch { /* ignore malformed legacy cache */ }
    }
    const localOwnTeacher = teacherSelfMode ? mergeOwnTeacherProfile(localStaff[0] || {}, session.profile || {}, session.firebaseUser || null, localFallback, localStaff.length ? 'local-staff-cache' : 'secure-login-fallback') : null;
    setStaffRows(teacherSelfMode ? (localOwnTeacher.id ? [localOwnTeacher] : []) : localStaff); setAttendanceRows(localAttendance); setPayRows(allLocalPay);
    return () => { disposed = true; };
  }, [session.demo, teacherSelfMode, session.firebaseUser?.uid, session.firebaseUser?.email, session.profile?.uid, session.profile?.email, session.profile?.displayName, session.profile?.designation, session.profile?.teacherId, session.profile?.linkedRecordId, session.profile?.staffCode, session.profile?.teacherCode]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { if (teacherSelfMode && activeTab !== 'attendance') setActiveTab('attendance'); }, [teacherSelfMode, activeTab]);

  const activeSession = useMemo(() => sessions.find((item) => safeText(item.status).toLowerCase() === 'active') || sessions[0] || null, [sessions]);
  useEffect(() => {
    const syncViewedSession = (event) => {
      const id = safeText(event?.detail?.id || event?.detail?.sessionId);
      if (teacherSelfMode) { void resolveTeacherActiveSession().then((fallback) => { if (fallback) { setSessions((current) => [fallback, ...current.filter((item) => safeText(item.id) !== safeText(fallback.id))]); setSelectedSessionId(fallback.id); } }); return; }
      if (id) setSelectedSessionId(id);
    };
    const viewed = (() => { try { return JSON.parse(localStorage.getItem('toss:viewSession') || 'null'); } catch { return null; } })();
    const fallback = readLocalTeacherSessionFallback();
    if (teacherSelfMode && fallback?.id) setSelectedSessionId(fallback.id);
    else if (safeText(viewed?.id)) setSelectedSessionId(safeText(viewed.id));
    window.addEventListener('toss:session-changed', syncViewedSession);
    return () => window.removeEventListener('toss:session-changed', syncViewedSession);
  }, [teacherSelfMode]);
  useEffect(() => {
    if (!selectedSessionId || !sessions.some((item) => item.id === selectedSessionId)) setSelectedSessionId(activeSession?.id || sessions[0]?.id || '');
  }, [sessions, activeSession?.id, selectedSessionId]);
  const selectedSession = sessions.find((item) => item.id === selectedSessionId) || activeSession;
  const selectedSessionIsActive = safeText(selectedSession?.id) === safeText(activeSession?.id) && safeText(selectedSession?.status, 'closed').toLowerCase() === 'active';
  const canManageSelectedSession = canManage && selectedSessionIsActive;
  const months = useMemo(() => monthTabs(selectedSession?.startDate, selectedSession?.endDate), [selectedSession?.id, selectedSession?.startDate, selectedSession?.endDate]);
  useEffect(() => {
    const liveMonthKey = dateKey(new Date()).slice(0, 7);
    const preferred = teacherSelfMode && months.some((item) => item.key === liveMonthKey) ? liveMonthKey : (months[0]?.key || '');
    if (!selectedMonthKey || !months.some((item) => item.key === selectedMonthKey)) setSelectedMonthKey(preferred);
  }, [months, selectedMonthKey, teacherSelfMode]);
  const selectedMonth = months.find((item) => item.key === selectedMonthKey) || months[0] || null;

  const sessionTeachers = useMemo(() => staffRows
    .filter((item) => teacherType(item) && staffLifecycleStatus(item) === 'active' && (teacherSelfMode || (item.profileIncomplete !== true && safeText(item.appointmentStage).toLowerCase() !== 'quick' && belongsToSession(item, selectedSession))))
    .filter((item) => !teacherSelfMode || item.__autoLinked === true || safeText(item.linkedUid) === safeText(session.firebaseUser?.uid || session.profile?.uid) || safeText(item.email).toLowerCase() === safeText(session.firebaseUser?.email || session.profile?.email).toLowerCase() || normalizeTeacherIdentifier(item.staffCode || item.teacherNo || item.teacherCode) === profileTeacherIdentifier(session.profile || {}))
    .sort((a, b) => safeText(a.staffCode || a.teacherNo || a.teacherCode).localeCompare(safeText(b.staffCode || b.teacherNo || b.teacherCode))), [staffRows, selectedSession?.id, teacherSelfMode, session.firebaseUser?.uid, session.firebaseUser?.email, session.profile?.uid, session.profile?.email, session.profile?.staffCode, session.profile?.teacherCode, session.profile?.teacherId, session.profile?.linkedRecordId]);
  const visibleTeachers = useMemo(() => {
    const term = teacherSearch.trim().toLowerCase();
    return term ? sessionTeachers.filter((item) => [item.staffCode, item.teacherNo, item.name, item.phone, item.designation].some((value) => safeText(value).toLowerCase().includes(term))) : sessionTeachers;
  }, [sessionTeachers, teacherSearch]);
  useEffect(() => {
    if (!selectedTeacherId || !sessionTeachers.some((item) => item.id === selectedTeacherId)) setSelectedTeacherId(sessionTeachers[0]?.id || '');
  }, [sessionTeachers, selectedTeacherId]);
  const selectedTeacher = sessionTeachers.find((item) => item.id === selectedTeacherId) || sessionTeachers[0] || null;
  const todayKey = dateKey(clockNow);
  const currentMonthKey = todayKey.slice(0, 7);
  const todayDay = { dateKey: todayKey, date: new Date(clockNow.getFullYear(), clockNow.getMonth(), clockNow.getDate()), dayNumber: clockNow.getDate(), weekday: clockNow.getDay() };
  const teacherDateEditable = (key) => Boolean(key && key <= todayKey && (key === todayKey || canCorrectHistoricalAttendance));

  const selectedTeacherAttendanceId = normalizeTeacherIdentifier(teacherSelfMode ? (selectedTeacher?.staffCode || selectedTeacher?.teacherNo || selectedTeacher?.teacherCode || selectedTeacher?.id) : (selectedTeacher?.staffCode || selectedTeacher?.teacherNo || selectedTeacher?.teacherCode || selectedTeacher?.id));
  const currentAttendance = useMemo(() => attendanceRows.find((item) => safeText(item.monthKey || item.month).slice(0, 7) === safeText(selectedMonth?.key) && recordMatchesTeacher(item, selectedTeacher, session.profile || {}, session.firebaseUser || null) && (recordMatchesSession(item, selectedSession, selectedMonth?.key) || teacherSelfMode)), [attendanceRows, selectedSession?.id, selectedMonth?.key, selectedTeacher?.id, selectedTeacher?.staffCode, selectedTeacher?.teacherNo, selectedTeacher?.teacherCode, teacherSelfMode, session.profile?.uid, session.profile?.email, session.profile?.linkedRecordId, session.firebaseUser?.uid, session.firebaseUser?.email]);
  const attendanceTeacherIdForWrite = normalizeTeacherIdentifier(selectedTeacher?.staffCode || selectedTeacher?.teacherNo || selectedTeacher?.teacherCode || selectedTeacherAttendanceId);

  // DIRECT TEACHER ATTENDANCE RECOVERY
  // Teacher portal reads ONLY teacherAttendance. Student/staff attendance is never used
  // as a source of teacher attendance. For historical Owner-created records we use both
  // deterministic document IDs and identity queries, then apply the same TCH identity
  // resolver before exposing the record to the UI.
  useEffect(() => {
    if (!db || session.demo || !teacherSelfMode || !selectedTeacher || !selectedSession || !months.length) return undefined;
    let cancelled = false;
    const canonicalCode = normalizeTeacherIdentifier(selectedTeacher.teacherCode || selectedTeacher.staffCode || selectedTeacher.teacherNo || session.profile?.teacherCode || session.profile?.staffCode || session.profile?.teacherId || session.profile?.linkedRecordId);
    const candidateTeacherIds = [...new Set([
      selectedTeacher.__documentId, selectedTeacher.id, selectedTeacher.teacherId,
      selectedTeacher.staffCode, selectedTeacher.teacherNo, selectedTeacher.teacherCode,
      session.profile?.teacherId, session.profile?.staffCode, session.profile?.teacherCode, session.profile?.linkedRecordId,
      canonicalCode
    ].map((value) => safeText(value)).filter(Boolean))];
    const canonicalCodes = [...new Set([
      selectedTeacher.staffCode, selectedTeacher.teacherNo, selectedTeacher.teacherCode,
      session.profile?.teacherId, session.profile?.staffCode, session.profile?.teacherCode, session.profile?.linkedRecordId
    ].map((value) => safeText(value)).filter(Boolean))];
    const uid = safeText(session.firebaseUser?.uid || session.profile?.uid);
    const email = safeText(session.profile?.email || session.firebaseUser?.email || selectedTeacher.email).toLowerCase();
    const load = async () => {
      const found = new Map();
      const accept = (row) => {
        if (!row || !row.id) return;
        if (!recordMatchesTeacher(row, selectedTeacher, session.profile || {}, session.firebaseUser || null)) return;
        const monthKey = safeText(row.monthKey || row.month).slice(0, 7);
        // Do not discard a valid Owner/Admin attendance record merely because the
        // currently selected session differs. Historical Teacher Attendance must remain
        // discoverable; sessionFromAttendanceRecord() below creates a selectable
        // historical session from the saved attendance metadata.
        if (!monthKey) return;
        found.set(row.id, row);
      };
      // 1) Direct deterministic IDs. Always try the canonical TCH1 ID first.
      // Also inspect the one legacy deterministic ID shape strictly as a migration
      // recovery path. It is never used as the live Teacher ID or as a write key.
      const directTeacherIds = [...new Set([
        canonicalCode,
        ...candidateTeacherIds.map((value) => normalizeTeacherIdentifier(value))
      ].filter(Boolean))];
      for (const month of months) {
        for (const teacherId of directTeacherIds) {
          if (cancelled) return;
          const id = attendanceDocId(selectedSession.id, month.key, teacherId);
          for (const attendanceRef of teacherAttendanceDocRefs(id)) {
            try {
              const snap = await getDoc(attendanceRef);
              if (snap.exists()) accept({ id: snap.id, ...snap.data() });
            } catch { /* Continue to the next school namespace / identity query. */ }
          }
          // One-time legacy recovery only. Canonical output remains TCH1.
          if (teacherId === canonicalCode) {
            const legacyId = attendanceDocId(selectedSession.id, month.key, `teacher_${canonicalCode}`);
            for (const attendanceRef of teacherAttendanceDocRefs(legacyId)) {
              try {
                const snap = await getDoc(attendanceRef);
                if (snap.exists()) accept({ id: snap.id, ...snap.data(), __legacyTeacherIdRecovery: true });
              } catch { /* Legacy recovery is best effort. */ }
            }
          }
        }
      }
      // 2) Identity queries. These are deliberately teacherAttendance-only.
      const specs = attendanceIdentitySpecs(uid, email, selectedTeacher, session.profile || {});
      const seen = new Set();
      for (const spec of specs) {
        if (cancelled || !spec?.field || !spec?.value || seen.has(spec.key)) continue;
        seen.add(spec.key);
        for (const attendanceCollection of teacherAttendanceCollectionRefs()) {
          try {
            const snap = await getDocs(query(attendanceCollection, where(spec.field, '==', spec.value)));
            snap.docs.forEach((item) => accept({ id: item.id, ...item.data() }));
          } catch { /* A denied namespace/query must not hide records found by another identity. */ }
        }
      }
      if (!cancelled && found.size) {
        const rows = [...found.values()];
        setAttendanceRows((current) => {
          const merged = new Map(current.map((row) => [safeText(row.id), row]));
          rows.forEach((row) => merged.set(safeText(row.id), { ...(merged.get(safeText(row.id)) || {}), ...row }));
          return [...merged.values()];
        });
        const derived = rows.map(sessionFromAttendanceRecord).filter(Boolean);
        if (derived.length) setSessions((current) => {
          const merged = new Map(current.map((item) => [safeText(item.id), item]));
          derived.forEach((item) => { if (!merged.has(item.id)) merged.set(item.id, item); });
          return [...merged.values()];
        });
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [teacherSelfMode, selectedTeacher?.id, selectedTeacher?.__documentId, selectedTeacher?.teacherId, selectedTeacher?.staffCode, selectedTeacher?.teacherNo, selectedTeacher?.teacherCode, selectedSession?.id, selectedSession?.startDate, selectedSession?.endDate, months.length, session.profile?.teacherId, session.profile?.staffCode, session.profile?.teacherCode, session.profile?.linkedRecordId, session.firebaseUser?.uid, session.firebaseUser?.email]);

  // If the active session has no attendance for this teacher, automatically open the
  // newest saved attendance session so the Teacher portal never appears blank when
  // Owner/Admin data already exists. A session that already contains attendance is
  // never overridden.
  useEffect(() => {
    if (!teacherSelfMode || !attendanceRows.length || !selectedSession) return;
    const selectedSessionHasRows = attendanceRows.some((row) => recordMatchesTeacher(row, selectedTeacher, session.profile || {}, session.firebaseUser || null) && recordMatchesSession(row, selectedSession, safeText(row.monthKey || row.month).slice(0, 7)));
    if (selectedSessionHasRows) return;
    const candidate = attendanceRows
      .filter((row) => recordMatchesTeacher(row, selectedTeacher, session.profile || {}, session.firebaseUser || null))
      .map((row) => ({ row, session: sessionFromAttendanceRecord(row) }))
      .filter((item) => item.session)
      .sort((a, b) => safeText(b.row.monthKey || b.row.month).localeCompare(safeText(a.row.monthKey || a.row.month)))[0];
    if (candidate?.session?.id && !sessions.some((item) => safeText(item.id) === safeText(candidate.session.id))) {
      setSessions((current) => [candidate.session, ...current.filter((item) => safeText(item.id) !== safeText(candidate.session.id))]);
    }
    if (candidate?.session?.id && safeText(selectedSessionId) !== safeText(candidate.session.id)) setSelectedSessionId(candidate.session.id);
  }, [teacherSelfMode, attendanceRows, selectedSession?.id, selectedSessionId, selectedTeacher?.id, selectedTeacher?.staffCode, selectedTeacher?.teacherNo, selectedTeacher?.teacherCode, session.profile?.uid, session.profile?.email, session.profile?.teacherId, session.profile?.staffCode, session.profile?.teacherCode, session.profile?.linkedRecordId, session.firebaseUser?.uid, session.firebaseUser?.email, sessions]);

  const selectedPayRecord = useMemo(() => payRows.find((item) => recordMatchesTeacher(item, selectedTeacher, session.profile || {}, session.firebaseUser || null) && safeText(item.month || item.monthKey) === safeText(selectedMonth?.key) && recordMatchesSession(item, selectedSession, selectedMonth?.key)) || null, [payRows, selectedSession?.id, selectedMonth?.key, selectedTeacher?.id, selectedTeacher?.staffCode, selectedTeacher?.teacherNo, selectedTeacher?.teacherCode, session.profile?.uid, session.profile?.email, session.profile?.linkedRecordId, session.firebaseUser?.uid, session.firebaseUser?.email]);
  const effectivePayRule = useMemo(() => {
    const savedSystem = safeText(selectedPayRecord?.teacherPaySystem).toLowerCase();
    if (savedSystem === 'day' || savedSystem === 'time') {
      const savedBonus = savedSystem === 'time' && safeText(selectedPayRecord?.bonusPayRule, selectedPayRecord?.bonusPayEnabled === true ? 'bonus' : 'basic').toLowerCase() === 'bonus' ? 'bonus' : 'basic';
      return { teacherPaySystem: savedSystem, bonusPayRule: savedBonus, source: 'saved-month' };
    }
    const monthKey = safeText(selectedMonth?.key);
    const history = Array.isArray(selectedTeacher?.payRuleHistory) ? selectedTeacher.payRuleHistory
      .filter((item) => safeText(item?.effectiveMonth) && safeText(item.effectiveMonth) <= monthKey)
      .sort((a, b) => safeText(b.effectiveMonth).localeCompare(safeText(a.effectiveMonth))) : [];
    const historical = history[0] || null;
    const system = safeText(historical?.teacherPaySystem, selectedTeacher?.teacherPaySystem || 'day').toLowerCase() === 'time' ? 'time' : 'day';
    const bonus = system === 'time' && safeText(historical?.bonusPayRule, selectedTeacher?.bonusPayRule || (selectedTeacher?.bonusPayEnabled === true ? 'bonus' : 'basic')).toLowerCase() === 'bonus' ? 'bonus' : 'basic';
    return { teacherPaySystem: system, bonusPayRule: bonus, source: historical ? 'agreement-history' : 'agreement-current' };
  }, [selectedPayRecord?.id, selectedPayRecord?.teacherPaySystem, selectedPayRecord?.bonusPayRule, selectedPayRecord?.bonusPayEnabled, selectedMonth?.key, selectedTeacher?.id, selectedTeacher?.teacherPaySystem, selectedTeacher?.bonusPayRule, selectedTeacher?.bonusPayEnabled, selectedTeacher?.payRuleHistory]);
  useEffect(() => {
    setDays(currentAttendance?.days && typeof currentAttendance.days === 'object' ? currentAttendance.days : {});
    setDirty(false); setDirtyTimeFields({}); setSavingTimeField(''); setMessage('');
  }, [currentAttendance?.id, selectedSession?.id, selectedMonth?.key, selectedTeacher?.id]);
  useEffect(() => {
    const record = selectedPayRecord || {};
    setBonusPayRule(effectivePayRule.teacherPaySystem === 'time' && effectivePayRule.bonusPayRule === 'bonus' ? 'bonus' : 'basic');
    setPayAdjustments({
      paid: record.paid === undefined || record.paid === null ? '' : String(record.paid),
      advance: record.advance === undefined || record.advance === null ? '' : String(record.advance),
      cut: record.cut === undefined || record.cut === null ? '' : String(record.cut),
      tax: record.tax === undefined || record.tax === null ? '' : String(record.tax),
      fine: record.fine === undefined || record.fine === null ? '' : String(record.fine),
      bonus: record.bonus === undefined || record.bonus === null ? '' : String(record.bonus),
      previous: record.previous === undefined || record.previous === null ? '' : String(record.previous),
      bonusPaid: record.bonusPaid === undefined || record.bonusPaid === null ? '' : String(record.bonusPaid)
    });
  }, [selectedSession?.id, selectedMonth?.key, selectedTeacher?.id, selectedPayRecord?.id, selectedPayRecord?.paid, selectedPayRecord?.advance, selectedPayRecord?.cut, selectedPayRecord?.tax, selectedPayRecord?.fine, selectedPayRecord?.bonus, selectedPayRecord?.previous, selectedPayRecord?.bonusPaid, effectivePayRule.teacherPaySystem, effectivePayRule.bonusPayRule, payRows]);

  const payMonthLocked = Boolean(selectedPayRecord && (selectedPayRecord.frozen === true || safeText(selectedPayRecord.status).toLowerCase() === 'paid') && selectedPayRecord.paymentUnlocked !== true);
  const teacherOtherMonthFrozen = Boolean(teacherSelfMode && selectedMonth?.key && selectedMonth.key !== currentMonthKey);
  const attendanceMonthLocked = payMonthLocked || teacherOtherMonthFrozen;
  const todayTimingForQr = timingForDate(selectedSession, todayDay.date);
  const todayLockForQr = holidayMeta(selectedSession, todayDay);
  const todayRecord = (days && days[todayKey]) || currentAttendance?.days?.[todayKey] || {};
  const qrNowMinutes = clockNow.getHours() * 60 + clockNow.getMinutes();
  const qrOpenMinutes = timeMinutes(todayTimingForQr.schoolOpen);
  const qrAssemblyMinutes = timeMinutes(todayTimingForQr.assemblyTime);
  const qrOffMinutes = timeMinutes(todayTimingForQr.schoolOff);
  const qrCloseMinutes = timeMinutes(todayTimingForQr.schoolClose);
  const qrOvertimeStartMinutes = qrCloseMinutes === null ? null : Math.max(qrOffMinutes ?? qrCloseMinutes, qrCloseMinutes - QR_OVERTIME_GRACE_MINUTES);
  const qrFinalFreezeMinutes = qrCloseMinutes === null ? null : qrCloseMinutes + QR_OVERTIME_GRACE_MINUTES;
  const qrWindowVisible = !todayLockForQr.locked && qrOpenMinutes !== null && qrFinalFreezeMinutes !== null && qrNowMinutes >= qrOpenMinutes && qrNowMinutes <= qrFinalFreezeMinutes;
  const qrDailyPhase = (() => {
    if (todayLockForQr.locked) return { state: 'frozen', label: `${todayLockForQr.label} — Attendance Frozen`, detail: 'Holiday/Sunday attendance is controlled by Owner/Admin.' };
    if (qrOpenMinutes === null || qrCloseMinutes === null || qrOffMinutes === null) return { state: 'frozen', label: 'School timing is incomplete', detail: 'Owner/Admin must save School Open, Off and Close timings.' };
    if (qrNowMinutes < qrOpenMinutes) return { state: 'waiting', label: `Opens at ${todayTimingForQr.schoolOpen}`, detail: 'Daily QR attendance becomes visible at School Open time.' };
    if (qrNowMinutes > qrFinalFreezeMinutes) return { state: 'frozen', label: 'Today Attendance Frozen', detail: `The final QR window closed at ${String(Math.floor(qrFinalFreezeMinutes / 60)).padStart(2,'0')}:${String(qrFinalFreezeMinutes % 60).padStart(2,'0')}.` };
    if (!safeText(todayRecord.checkIn)) return { state: 'open', label: 'Scan QR for Check-In', detail: `Check-In is open until School Close ${todayTimingForQr.schoolClose}.` };
    if (!safeText(todayRecord.checkOut)) return qrNowMinutes >= qrOffMinutes
      ? { state: 'open', label: 'Scan QR for Check-Out', detail: `School Off ${todayTimingForQr.schoolOff} · Close ${todayTimingForQr.schoolClose}.` }
      : { state: 'waiting', label: `Checked In at ${todayRecord.checkIn}`, detail: `Check-Out opens at School Off ${todayTimingForQr.schoolOff}.` };
    if (!safeText(todayRecord.overtimeIn)) {
      if (qrNowMinutes > qrCloseMinutes) return { state: 'frozen', label: 'Attendance Frozen — No Overtime Start', detail: 'Overtime was not started before School Close.' };
      if (qrOvertimeStartMinutes !== null && qrNowMinutes >= qrOvertimeStartMinutes) return { state: 'open', label: 'Scan QR to Start Overtime', detail: `Overtime start closes at ${todayTimingForQr.schoolClose}.` };
      return { state: 'waiting', label: 'Regular Attendance Complete', detail: `Overtime QR opens during the final ${QR_OVERTIME_GRACE_MINUTES} minutes before School Close.` };
    }
    if (!safeText(todayRecord.overtimeOut)) return { state: 'open', label: 'Scan QR to End Overtime', detail: `Overtime final scan closes ${QR_OVERTIME_GRACE_MINUTES} minutes after School Close.` };
    return { state: 'complete', label: 'Today Attendance Complete', detail: `In ${todayRecord.checkIn} · Out ${todayRecord.checkOut} · OT ${todayRecord.overtimeIn}–${todayRecord.overtimeOut}` };
  })();

  const clearAttendanceScanQuery = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('attendanceScan');
      url.searchParams.delete('station');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch { /* keep current URL when History API is unavailable */ }
  };

  async function persistUniversalQrAction(nextRecord, action) {
    const documentId = safeText(currentAttendance?.id, attendanceDocId(selectedSession.id, currentMonthKey, attendanceTeacherIdForWrite));
    const payloadMeta = {
      sessionId: selectedSession.id,
      sessionName: safeText(selectedSession.sessionName || selectedSession.name || selectedSession.id),
      monthKey: currentMonthKey,
      monthLabel: new Date(clockNow.getFullYear(), clockNow.getMonth(), 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      teacherId: attendanceTeacherIdForWrite,
      teacherCode: normalizeTeacherIdentifier(selectedTeacher.staffCode || selectedTeacher.teacherNo || selectedTeacher.teacherCode),
      teacherName: safeText(selectedTeacher.name),
      teacherUid: safeText(selectedTeacher.linkedUid || selectedTeacher.portalUid || selectedTeacher.portalUserUid || selectedTeacher.uid || session.firebaseUser?.uid || session.profile?.uid),
      linkedUid: safeText(selectedTeacher.linkedUid || selectedTeacher.portalUid || selectedTeacher.portalUserUid || selectedTeacher.uid || session.firebaseUser?.uid || session.profile?.uid),
      portalUid: safeText(selectedTeacher.portalUid || selectedTeacher.linkedUid || selectedTeacher.portalUserUid || selectedTeacher.uid || session.firebaseUser?.uid || session.profile?.uid),
      teacherEmail: safeText(selectedTeacher.email || session.firebaseUser?.email || session.profile?.email).toLowerCase(),
      designation: safeText(selectedTeacher.designation),
      updatedAt: serverTimestamp(),
      updatedByUid: safeText(session.firebaseUser?.uid || session.profile?.uid),
      updatedByRole: 'teacher',
      attendanceRevision: 'Anjum-6.13-DEEP-AUDITED-TEACHER-QR',
      lastQrAction: action,
      lastQrScanAtText: new Date().toISOString(),
      lastQrStation: 'main-notice-board'
    };
    if (db && !session.demo) {
      const ref = doc(db, 'teacherAttendance', documentId);
      const existing = await getDoc(ref);
      if (existing.exists()) await updateDoc(ref, { ...payloadMeta, [`days.${todayKey}`]: nextRecord });
      else await setDoc(ref, { ...payloadMeta, days: { [todayKey]: nextRecord }, createdAt: serverTimestamp() }, { merge: true });
    } else {
      const storageKey = localStoreKey(selectedSession.id);
      const rows = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const index = rows.findIndex((item) => safeText(item.id) === documentId);
      const item = index >= 0 ? { ...rows[index] } : { id: documentId, ...payloadMeta, days: {} };
      item.days = { ...(item.days || {}), [todayKey]: nextRecord };
      item.updatedAt = new Date().toISOString();
      if (index >= 0) rows[index] = item; else rows.push(item);
      localStorage.setItem(storageKey, JSON.stringify(rows));
      setAttendanceRows(rows);
    }
    setDays((current) => ({ ...current, [todayKey]: nextRecord }));
  }

  async function processUniversalQrScan() {
    if (!teacherSelfMode || !selectedSession || !selectedTeacher || !selectedMonth || selectedMonth.key !== currentMonthKey) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('attendanceScan') !== '1') return;
    if (qrProcessedRef.current) return;
    qrProcessedRef.current = true;
    setQrBusy(true); setQrResult(''); setMessage('');
    try {
      if (!selectedSessionIsActive) throw new Error('Attendance QR works only in the active Academic Session.');
      if (todayLockForQr.locked) throw new Error(`${todayLockForQr.label}: teacher attendance is frozen today.`);
      if (qrOpenMinutes === null || qrOffMinutes === null || qrCloseMinutes === null || qrFinalFreezeMinutes === null) throw new Error('School timing is incomplete. Ask Owner/Admin to save School Open, Off and Close times.');
      if (qrNowMinutes < qrOpenMinutes) throw new Error(`Attendance opens at School Open ${todayTimingForQr.schoolOpen}.`);
      if (qrNowMinutes > qrFinalFreezeMinutes) throw new Error(`Attendance is frozen. Final QR time was ${String(Math.floor(qrFinalFreezeMinutes / 60)).padStart(2,'0')}:${String(qrFinalFreezeMinutes % 60).padStart(2,'0')}.`);
      const base = { ...((currentAttendance?.days && currentAttendance.days[todayKey]) || days[todayKey] || {}) };
      const lastScan = Date.parse(safeText(base.lastQrScanAt));
      if (Number.isFinite(lastScan) && Date.now() - lastScan < 10000) throw new Error('This QR was already accepted a few seconds ago. Please wait before scanning again.');
      const nowText = `${String(clockNow.getHours()).padStart(2,'0')}:${String(clockNow.getMinutes()).padStart(2,'0')}`;
      const actor = safeText(session.profile?.displayName || selectedTeacher.name || session.profile?.email || 'Teacher');
      let action = '';
      let success = '';
      const next = { ...base, lastQrScanAt: new Date().toISOString(), lastQrStation: 'main-notice-board', lastActionBy: actor, scanSource: 'universal-school-qr' };
      if (!safeText(base.checkIn)) {
        if (qrNowMinutes > qrCloseMinutes) throw new Error('Check-In window is closed for today.');
        action = 'check-in';
        next.checkIn = nowText;
        next.status = qrAssemblyMinutes !== null && qrNowMinutes > qrAssemblyMinutes ? 'Late' : 'Present';
        next.lateCheckIn = next.status === 'Late';
        next.qrCheckIn = true;
        success = `${next.status} Check-In saved at ${nowText}.`;
      } else if (!safeText(base.checkOut)) {
        if (qrNowMinutes < qrOffMinutes) throw new Error(`You are already checked in at ${base.checkIn}. Check-Out opens at School Off ${todayTimingForQr.schoolOff}.`);
        if (qrNowMinutes > qrCloseMinutes) throw new Error(`Check-Out window closed at School Close ${todayTimingForQr.schoolClose}.`);
        action = 'check-out';
        next.checkOut = nowText;
        next.qrCheckOut = true;
        success = `Check-Out saved at ${nowText}.`;
      } else if (!safeText(base.overtimeIn)) {
        if (qrOvertimeStartMinutes === null || qrNowMinutes < qrOvertimeStartMinutes) throw new Error(`Regular attendance is complete. Overtime QR opens during the final ${QR_OVERTIME_GRACE_MINUTES} minutes before School Close.`);
        if (qrNowMinutes > qrCloseMinutes) throw new Error('Attendance froze because Overtime was not started before School Close.');
        action = 'overtime-in';
        next.overtimeIn = nowText;
        next.qrOvertimeIn = true;
        success = `Overtime started at ${nowText}. Scan again to end Overtime.`;
      } else if (!safeText(base.overtimeOut)) {
        if (qrNowMinutes > qrFinalFreezeMinutes) throw new Error(`Overtime froze ${QR_OVERTIME_GRACE_MINUTES} minutes after School Close.`);
        if (timeMinutes(base.overtimeIn) !== null && qrNowMinutes <= timeMinutes(base.overtimeIn)) throw new Error('Overtime Out must be later than Overtime In.');
        action = 'overtime-out';
        next.overtimeOut = nowText;
        next.qrOvertimeOut = true;
        success = `Overtime ended at ${nowText}. Today attendance is complete.`;
      } else {
        throw new Error(`Today attendance is already complete: ${base.checkIn}–${base.checkOut}, OT ${base.overtimeIn}–${base.overtimeOut}.`);
      }
      next.workedMinutes = dayMinutes(next);
      next.lastQrAction = action;
      await persistUniversalQrAction(next, action);
      setQrResult(success);
      setMessage(success);
    } catch (error) {
      const text = safeText(error?.message, 'QR attendance could not be saved.');
      setQrResult(text);
      setMessage(text);
    } finally {
      setQrBusy(false);
      clearAttendanceScanQuery();
    }
  }

  useEffect(() => {
    if (!teacherSelfMode || !selectedSession?.id || !selectedTeacher?.id || !selectedMonth?.key) return;
    void processUniversalQrScan();
  }, [teacherSelfMode, selectedSession?.id, selectedTeacher?.id, selectedMonth?.key, currentAttendance?.id]);

  const printUniversalAttendanceQr = () => {
    const popup = window.open('', '_blank', 'width=760,height=920');
    if (!popup) { setMessage('Popup was blocked. Allow popups, then press Print QR again.'); return; }
    const timing = timingForDate(selectedSession, new Date());
    popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Teacher Attendance QR</title><style>@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;background:#eef2f4;color:#10201a}.sheet{width:186mm;min-height:270mm;margin:auto;background:#fff;border:3px solid #0d5c43;padding:12mm;text-align:center}.head{border-bottom:3px double #c49b22;padding-bottom:7mm}.head h1{margin:0;color:#0d5c43;font-size:26px}.head p{margin:5px 0}.qr{width:112mm;height:112mm;object-fit:contain;margin:10mm auto 4mm;border:2px solid #111;padding:5mm}.title{font-size:28px;font-weight:900;margin:4mm 0}.rule{display:grid;grid-template-columns:repeat(2,1fr);gap:3mm;margin-top:7mm;text-align:left}.rule div{border:1px solid #b9c7c0;border-radius:8px;padding:4mm}.rule span{display:block;font-size:10px;text-transform:uppercase;color:#68766f;font-weight:800}.rule strong{display:block;margin-top:2mm}.steps{text-align:left;border:1px solid #c49b22;background:#fff9e5;padding:5mm;margin-top:7mm;line-height:1.6}.footer{margin-top:10mm;border-top:1px dashed #999;padding-top:4mm;font-size:11px}.no-print{margin:10px;padding:12px 18px;font-weight:800}@media print{body{background:#fff}.no-print{display:none}.sheet{border-width:2px}}</style></head><body><button class="no-print" onclick="print()">Print Notice Board QR</button><main class="sheet"><header class="head"><h1>THE ONE SCHOOL SYSTEM ZAFARWAL</h1><p>UNIVERSAL TEACHER ATTENDANCE QR</p><strong>One QR for all appointed teachers</strong></header><img class="qr" src="${UNIVERSAL_ATTENDANCE_QR_ASSET}" alt="Teacher Attendance QR"><div class="title">SCAN HERE FOR ATTENDANCE</div><section class="rule"><div><span>School Open</span><strong>${timing.schoolOpen}</strong></div><div><span>Assembly</span><strong>${timing.assemblyTime}</strong></div><div><span>School Off</span><strong>${timing.schoolOff}</strong></div><div><span>School Close</span><strong>${timing.schoolClose}</strong></div></section><section class="steps"><b>How it works</b><br>1. Teacher logs in on their own phone.<br>2. Scan this same QR for Check-In.<br>3. Scan again after School Off for Check-Out.<br>4. Overtime start is available during the final ${QR_OVERTIME_GRACE_MINUTES} minutes before School Close.<br>5. Overtime final scan closes ${QR_OVERTIME_GRACE_MINUTES} minutes after School Close.<br><b>Each scan is saved against the logged-in Teacher ID.</b></section><div class="footer">Generated by TOSS Anjum-6.13 · Main Notice Board Station</div></main></body></html>`);
    popup.document.close();
    popup.focus();
  };

  const updateDay = (key, patch) => {
    if (!canManage) return;
    if (teacherSelfMode) { setMessage('Teacher self-attendance is QR-only. Scan the universal notice-board QR.'); return; }
    if (key > todayKey) { setMessage('Future Teacher Attendance is frozen. It will open only on that date.'); return; }
    if (key < todayKey && !canCorrectHistoricalAttendance) { setMessage('Previous Teacher Attendance is frozen. Only the Owner or an Admin with Historical Correction permission may edit it.'); return; }
    if (attendanceMonthLocked) { setMessage('This month is Paid/Frozen. Unfreeze the Pay Record before changing Attendance, Holiday, Sunday, Leave or Overtime.'); return; }
    setDays((current) => ({ ...current, [key]: { ...(current[key] || {}), ...patch } }));
    setDirty(true); setMessage('Unsaved changes — press Save Month Attendance.');
  };
  const validateAttendanceTime = (day, field, value) => {
    const timing = timingForDate(selectedSession, day.date);
    const record = days[day.dateKey] || {};
    const entered = timeMinutes(value);
    const schoolOpen = timeMinutes(timing.schoolOpen);
    const schoolOff = timeMinutes(timing.schoolOff);
    const schoolClose = timeMinutes(timing.schoolClose);
    if (entered === null) return { ok: true };
    const overtimeField = field === 'overtimeIn' || field === 'overtimeOut';
    if (overtimeField) {
      if (schoolOff === null || schoolClose === null) return { ok: false, message: 'School Off or School Close time is not configured for this date.' };
      if (entered < schoolOff) return { ok: false, message: `Overtime is allowed only after School Off (${timing.schoolOff}).` };
      if (entered > schoolClose) return { ok: false, message: `Overtime cannot be entered after School Close (${timing.schoolClose}).` };
      const other = timeMinutes(field === 'overtimeIn' ? record.overtimeOut : record.overtimeIn);
      if (other !== null && ((field === 'overtimeIn' && entered >= other) || (field === 'overtimeOut' && entered <= other))) return { ok: false, message: 'Overtime Out must be later than Overtime In.' };
      return { ok: true };
    }
    if (schoolOpen === null || schoolClose === null) return { ok: false, message: 'School Open or School Close time is not configured for this date.' };
    if (entered < schoolOpen) return { ok: false, message: `Regular attendance is not allowed before School Open (${timing.schoolOpen}).` };
    if (entered > schoolClose) return { ok: false, message: `Regular attendance is not allowed after School Close (${timing.schoolClose}). Use Overtime after School Off.` };
    const checkIn = timeMinutes(field === 'checkIn' ? value : record.checkIn);
    const checkOut = timeMinutes(field === 'checkOut' ? value : record.checkOut);
    if (checkIn !== null && checkOut !== null && checkOut <= checkIn) return { ok: false, message: 'Check-Out must be later than Check-In.' };
    const leaveOut = timeMinutes(field === 'leaveOut' ? value : record.leaveOut);
    const leaveIn = timeMinutes(field === 'leaveIn' ? value : record.leaveIn);
    if (leaveOut !== null && leaveIn !== null && leaveIn <= leaveOut) return { ok: false, message: 'Leave In must be later than Leave Out.' };
    if ((field === 'leaveOut' || field === 'leaveIn') && checkIn !== null && checkOut !== null && entered !== null && (entered < checkIn || entered > checkOut)) return { ok: false, message: 'Leave time must be inside the saved Check-In and Check-Out interval.' };
    return { ok: true };
  };
  const timeFieldKey = (dayKey, field) => `${dayKey}::${field}`;
  const setValidatedTime = (day, field, value) => {
    const result = validateAttendanceTime(day, field, value);
    if (!result.ok) { setMessage(result.message); return; }
    updateDay(day.dateKey, { [field]: value });
    setDirtyTimeFields((current) => ({ ...current, [timeFieldKey(day.dateKey, field)]: true }));
  };
  const saveTimeField = async (day, field) => {
    if (!canManage || !selectedSession || !selectedMonth || !selectedTeacher) return;
    if (!teacherDateEditable(day.dateKey)) { setMessage(day.dateKey > todayKey ? 'Future Teacher Attendance is frozen.' : 'Previous Teacher Attendance requires Owner/Historical Correction permission.'); return; }
    if (attendanceMonthLocked) { setMessage('This month is Paid/Frozen. Unfreeze the Pay Record before saving Attendance.'); return; }
    const key = timeFieldKey(day.dateKey, field);
    const record = days[day.dateKey] || {};
    const result = validateAttendanceTime(day, field, record[field]);
    if (!result.ok) { setMessage(result.message); return; }
    setSavingTimeField(key); setMessage('');
    try {
      const documentId = safeText(currentAttendance?.id, attendanceDocId(selectedSession.id, selectedMonth.key, attendanceTeacherIdForWrite));
      const metadata = {
        sessionId: selectedSession.id,
        sessionName: safeText(selectedSession.sessionName || selectedSession.name || selectedSession.id),
        monthKey: selectedMonth.key,
        monthLabel: selectedMonth.label,
        teacherId: attendanceTeacherIdForWrite,
        teacherCode: safeText(selectedTeacher.staffCode || selectedTeacher.teacherNo || selectedTeacher.teacherCode),
        teacherName: safeText(selectedTeacher.name),
        teacherEmail: safeText(selectedTeacher.email).toLowerCase(),
        updatedAt: serverTimestamp(),
        updatedByUid: safeText(session.firebaseUser?.uid || session.profile?.uid),
        updatedByRole: safeText(session.profile?.role),
      };
      const savedDay = { ...record };
      if (db && !session.demo) {
        const ref = doc(db, 'teacherAttendance', documentId);
        const exists = (await getDoc(ref)).exists();
        if (exists) {
          await updateDoc(ref, { ...metadata, [`days.${day.dateKey}`]: savedDay });
        } else {
          await setDoc(ref, { ...metadata, days: { [day.dateKey]: savedDay }, createdAt: serverTimestamp() }, { merge: true });
        }
      } else {
        const storageKey = localStoreKey(selectedSession.id);
        const rows = JSON.parse(localStorage.getItem(storageKey) || '[]');
        const index = rows.findIndex((item) => safeText(item.id) === documentId);
        const nextRecord = index >= 0 ? { ...rows[index] } : { id: documentId, ...metadata, days: {} };
        nextRecord.days = { ...(nextRecord.days || {}), [day.dateKey]: savedDay };
        nextRecord.updatedAt = new Date().toISOString();
        if (index >= 0) rows[index] = nextRecord; else rows.push(nextRecord);
        localStorage.setItem(storageKey, JSON.stringify(rows));
        setAttendanceRows(rows);
      }
      setDirtyTimeFields((current) => { const next = { ...current }; delete next[key]; return next; });
      setMessage(`${day.dateKey} ${field.replace(/([A-Z])/g, ' $1')} saved.`);
    } catch (error) {
      setMessage(`Save failed: ${safeText(error?.message, 'Check Firebase permission.')}`);
    } finally { setSavingTimeField(''); }
  };
  const autoTime = (day, field) => {
    if (!teacherDateEditable(day.dateKey)) { setMessage(day.dateKey > todayKey ? 'Future Teacher Attendance is frozen.' : 'Previous Teacher Attendance requires Owner/Historical Correction permission.'); return; }
    const lock = holidayMeta(selectedSession, day);
    const overtimeField = field === 'overtimeIn' || field === 'overtimeOut';
    if (lock.locked && !overtimeField) return;
    const nowTime = currentTimeText();
    const timing = timingForDate(selectedSession, day.date);
    const nowMinutes = timeMinutes(nowTime);
    const assembly = timeMinutes(timing.assemblyTime);
    const open = timeMinutes(timing.schoolOpen);
    const off = timeMinutes(timing.schoolOff);
    const close = timeMinutes(timing.schoolClose);
    const isCheckIn = field === 'checkIn';
    const isCheckOut = field === 'checkOut';
    if (teacherSelfMode) {
      const todayKey = dateKey(new Date());
      if (day.dateKey !== todayKey) return setMessage('Teacher self attendance is available only for today. Owner/Admin may correct another date.');
    }
    if (!overtimeField && (open === null || close === null || nowMinutes < open || nowMinutes > close)) return setMessage(`Regular attendance is allowed only from School Open ${timing.schoolOpen} to School Close ${timing.schoolClose}.`);
    if (overtimeField && (off === null || nowMinutes < off)) return setMessage(`Overtime attendance is allowed only after School Off ${timing.schoolOff}.`);
    const patch = { [field]: nowTime, lastActionAt: new Date().toISOString(), lastActionBy: safeText(session.profile?.displayName || session.profile?.email || 'Authorised User') };
    if (isCheckIn) {
      patch.status = nowMinutes !== null && assembly !== null && nowMinutes > assembly ? 'Late' : 'Present';
      patch.lateCheckIn = patch.status === 'Late';
      patch.manualCheckIn = nowMinutes === null || assembly === null || nowMinutes < assembly - 30 || nowMinutes > assembly;
    }
    if (isCheckOut) {
      patch.lateCheckOut = nowMinutes !== null && close !== null && nowMinutes > close + 30;
      patch.manualCheckOut = nowMinutes === null || close === null || nowMinutes < close + 1 || nowMinutes > close + 30;
    }
    updateDay(day.dateKey, patch);
    setDirtyTimeFields((current) => ({ ...current, [timeFieldKey(day.dateKey, field)]: true }));
  };
  const saveMonth = async () => {
    if (!canManage || !selectedSession || !selectedMonth || !selectedTeacher) return;
    if (attendanceMonthLocked) { setMessage('This month is Paid/Frozen. Unfreeze the Pay Record before saving Attendance.'); return; }
    setBusy(true); setMessage('');
    const normalisedDays = Object.fromEntries(selectedMonth.days.flatMap((day) => {
      if (day.dateKey > todayKey) {
        const savedFuture = currentAttendance?.days?.[day.dateKey];
        return savedFuture ? [[day.dateKey, savedFuture]] : [];
      }
      const lock = holidayMeta(selectedSession, day);
      const record = { ...(days[day.dateKey] || {}) };
      if (lock.locked) {
        const overtimeMinutes = durationBetween(record.overtimeIn, record.overtimeOut);
        return [[day.dateKey, {
          ...record,
          checkIn: '',
          checkOut: '',
          leaveOut: '',
          leaveIn: '',
          status: '',
          lateCheckIn: false,
          lateCheckOut: false,
          manualCheckIn: false,
          manualCheckOut: false,
          calendarCode: lock.code,
          calendarLabel: lock.label,
          locked: true,
          overtimeOnly: true,
          workedMinutes: overtimeMinutes,
        }]];
      }
      return [[day.dateKey, { ...record, locked: false, overtimeOnly: false, workedMinutes: dayMinutes(record) }]];
    }));
    const totalMinutes = Object.values(normalisedDays).reduce((sum, item) => sum + Number(item.workedMinutes || 0), 0);
    const payload = {
      sessionId: selectedSession.id,
      sessionName: selectedSession.sessionName,
      monthKey: selectedMonth.key,
      monthLabel: selectedMonth.label,
      teacherId: attendanceTeacherIdForWrite,
      teacherCode: safeText(selectedTeacher.staffCode || selectedTeacher.teacherNo || selectedTeacher.teacherCode),
      teacherName: safeText(selectedTeacher.name),
      teacherUid: safeText(selectedTeacher.linkedUid || selectedTeacher.portalUid || selectedTeacher.portalUserUid || selectedTeacher.uid || (teacherSelfMode ? (session.firebaseUser?.uid || session.profile?.uid) : '')),
      linkedUid: safeText(selectedTeacher.linkedUid || selectedTeacher.portalUid || selectedTeacher.portalUserUid || selectedTeacher.uid || (teacherSelfMode ? (session.firebaseUser?.uid || session.profile?.uid) : '')),
      portalUid: safeText(selectedTeacher.portalUid || selectedTeacher.linkedUid || selectedTeacher.portalUserUid || selectedTeacher.uid || (teacherSelfMode ? (session.firebaseUser?.uid || session.profile?.uid) : '')),
      teacherEmail: safeText(selectedTeacher.email || (teacherSelfMode ? (session.firebaseUser?.email || session.profile?.email) : '')).toLowerCase(),
      designation: safeText(selectedTeacher.designation),
      days: normalisedDays,
      totalWorkedMinutes: totalMinutes,
      updatedBy: safeText(session.profile?.displayName || session.profile?.email || 'Authorised User'),
      updatedAt: serverTimestamp(),
      attendanceRevision: 'Anjum1.3.100',
    };
    try {
      const id = safeText(currentAttendance?.id, attendanceDocId(selectedSession.id, selectedMonth.key, attendanceTeacherIdForWrite));
      if (db && !session.demo) await setDoc(doc(db, 'teacherAttendance', id), payload, { merge: true });
      else {
        const next = [{ id, ...payload, updatedAt: new Date().toISOString() }, ...attendanceRows.filter((item) => item.id !== id)];
        localStorage.setItem(localStoreKey(selectedSession.id), JSON.stringify(next)); setAttendanceRows(next);
      }
      setDirty(false); setMessage(`Saved ${selectedTeacher.name} · ${selectedMonth.label}.`);
    } catch (error) { setMessage(`Save failed: ${safeText(error?.message, 'Check Firebase permission.')}`); }
    setBusy(false);
  };

  if (!canView) return h('section', { className: 'panel access-denied' }, h(ShieldCheck, { size: 42 }), h('h2', null, 'Teacher Attendance access not allowed'), h('p', null, 'Owner must enable Teacher Attendance — View in Admins & Permissions.'));
  if (sessionLoading && !selectedSession) return h('section', { className: 'panel empty-module' }, h(CalendarDays, { size: 42 }), h('h2', null, 'Loading Academic Session…'), h('p', null, 'Reading the Active Session from School Settings.'));
  if (!selectedSession) return h('section', { className: 'panel empty-module' }, h(CalendarDays, { size: 42 }), h('h2', null, 'No Active Academic Session'), h('p', null, sessionLoadNote || 'Owner/Admin must activate a Session in Academic Session Settings.'));

  const totalMinutes = selectedMonth ? selectedMonth.days.reduce((sum, day) => {
    const record = days[day.dateKey] || {};
    return sum + (holidayMeta(selectedSession, day).locked ? durationBetween(record.overtimeIn, record.overtimeOut) : dayMinutes(record));
  }, 0) : 0;
  const presentDays = selectedMonth ? selectedMonth.days.filter((day) => { const r = days[day.dateKey] || {}; return !holidayMeta(selectedSession, day).locked && timeMinutes(r.checkIn) !== null && timeMinutes(r.checkOut) !== null && durationBetween(r.checkIn, r.checkOut) > 0; }).length : 0;
  const lateDays = selectedMonth ? selectedMonth.days.filter((day) => !holidayMeta(selectedSession, day).locked && safeText(days[day.dateKey]?.status).toLowerCase() === 'late').length : 0;
  const totalLeave = selectedMonth ? selectedMonth.days.reduce((sum, day) => holidayMeta(selectedSession, day).locked ? sum : sum + durationBetween(days[day.dateKey]?.leaveOut, days[day.dateKey]?.leaveIn), 0) : 0;
  const totalOvertime = selectedMonth ? selectedMonth.days.reduce((sum, day) => sum + durationBetween(days[day.dateKey]?.overtimeIn, days[day.dateKey]?.overtimeOut), 0) : 0;
  const cutoff = selectedMonth?.days?.at(-1)?.dateKey || dateKey(new Date());
  const classTeach = safeText(selectedTeacher?.teachingClass || selectedTeacher?.classTeach || selectedTeacher?.experience?.[0]?.role || selectedTeacher?.duties, 'Not assigned');
  const teacherCode = safeText(selectedTeacher?.staffCode || selectedTeacher?.teacherNo, '—');
  const today = new Date();
  const todayTiming = timingForDate(selectedSession, today);
  const assemblyMinutes = timeMinutes(todayTiming.assemblyTime);
  const closeMinutes = timeMinutes(todayTiming.schoolClose);
  const nowMinutes = today.getHours() * 60 + today.getMinutes();
  const checkInWindow = assemblyMinutes === null ? 'Not configured' : nowMinutes < assemblyMinutes - 30 ? `Opens at ${String(Math.floor((assemblyMinutes - 30) / 60)).padStart(2, '0')}:${String((assemblyMinutes - 30) % 60).padStart(2, '0')}` : nowMinutes <= assemblyMinutes ? 'Teacher Check-In OPEN' : 'Teacher self Check-In CLOSED · Owner/Admin may mark Late';
  const checkOutWindow = closeMinutes === null ? 'Not configured' : nowMinutes < closeMinutes + 1 ? `Opens at ${String(Math.floor((closeMinutes + 1) / 60)).padStart(2, '0')}:${String((closeMinutes + 1) % 60).padStart(2, '0')}` : nowMinutes <= closeMinutes + 30 ? 'Teacher Check-Out OPEN' : 'Teacher self Check-Out CLOSED · Manual correction only';

  const timeInput = (day, record, field, label) => {
    const timing = timingForDate(selectedSession, day.date);
    const overtimeField = field === 'overtimeIn' || field === 'overtimeOut';
    const fieldKey = timeFieldKey(day.dateKey, field);
    const fieldDirty = Boolean(dirtyTimeFields[fieldKey]);
    const fieldSaving = savingTimeField === fieldKey;
    const hasValidTime = timeMinutes(record[field]) !== null;
    const savedTimeClass = hasValidTime && !fieldDirty ? ' is-saved-time' : '';
    return h('label', { className: `teacher-time-field teacher-time-${field}${hasValidTime ? ' has-time' : ''}${fieldDirty ? ' is-dirty' : ''}${savedTimeClass}` }, h('span', null, label), h('div', null,
      h('input', {
        type: 'time', value: safeText(record[field]), disabled: attendanceMonthLocked || !canManageSelectedSession || teacherSelfMode || !teacherDateEditable(day.dateKey),
        min: overtimeField ? timing.schoolOff : timing.schoolOpen,
        max: overtimeField ? timing.schoolClose : timing.schoolClose,
        onChange: (event) => setValidatedTime(day, field, event.target.value)
      }),
      h('div', { className: 'teacher-time-actions' },
        teacherSelfMode ? h('span', { className: 'teacher-qr-only-label' }, h(QrCode, { size: 13 }), ' QR Only') : null,
        !teacherSelfMode && fieldDirty ? h('button', { type: 'button', className: 'teacher-time-save-button', disabled: attendanceMonthLocked || fieldSaving || !canManageSelectedSession || !teacherDateEditable(day.dateKey), onClick: () => void saveTimeField(day, field), title: `Save only ${label}` }, h(Save, { size: 13 }), fieldSaving ? ' Saving…' : ' Save') : null,
        !teacherSelfMode ? h('button', { type: 'button', disabled: attendanceMonthLocked || !canManageSelectedSession || !teacherDateEditable(day.dateKey), onClick: () => autoTime(day, field), title: `Set current time for ${label}` }, h(Clock, { size: 14 }), ' Now') : null
      )
    ));
  };

  // Fixed monthly basic salary from the Teacher Agreement. This value never changes with Silver/Gold pay calculations.
  const monthlyPay = Number(selectedTeacher?.agreementPay || selectedTeacher?.monthlyPay || selectedTeacher?.pay || selectedTeacher?.salary || 0);
  const fixedMonthlyBasicPay = Math.max(0, monthlyPay);
  const paySystem = effectivePayRule.teacherPaySystem === 'time' ? 'time' : 'day';
  const studyDays = (selectedMonth?.days || []).filter((day) => !holidayMeta(selectedSession, day).locked);
  const workingDays = Math.max(1, studyDays.length);
  // Salary day rate must never jump to the full monthly salary just because a vacation month
  // has only one open study day. Use the month's normal non-Sunday school-day divisor for
  // Per Day, Sunday Full/Half Pay and Holiday Full/Half Pay. Actual Study Days remain visible
  // and continue to control attendance counts, but they no longer inflate the one-day rate.
  const standardSalaryDays = Math.max(1, (selectedMonth?.days || []).filter((day) => day.weekday !== 0).length);
  const absentDays = Math.max(0, workingDays - presentDays);
  const attendanceMinutesForDay = (day) => {
    const record = days[day.dateKey] || {};
    const timing = timingForDate(selectedSession, day.date);
    const assembly = timeMinutes(timing.assemblyTime);
    const schoolOff = timeMinutes(timing.schoolOff);
    const checkIn = timeMinutes(record.checkIn);
    const checkOut = timeMinutes(record.checkOut);
    const attended = ['present', 'late'].includes(safeText(record.status).toLowerCase()) || (checkIn !== null && checkOut !== null);
    if (!attended || assembly === null || schoolOff === null || checkIn === null || checkOut === null || schoolOff <= assembly) return 0;
    const paidStart = Math.max(assembly, checkIn);
    const paidEnd = Math.min(schoolOff, checkOut);
    if (paidEnd <= paidStart) return 0;
    const leaveOut = timeMinutes(record.leaveOut);
    const leaveIn = timeMinutes(record.leaveIn);
    const leaveMinutes = leaveOut !== null && leaveIn !== null ? Math.max(0, Math.min(paidEnd, leaveIn) - Math.max(paidStart, leaveOut)) : 0;
    return Math.max(0, paidEnd - paidStart - leaveMinutes);
  };
  const bonusMinutesForDay = (day) => {
    const record = days[day.dateKey] || {};
    const timing = timingForDate(selectedSession, day.date);
    const schoolOpen = timeMinutes(timing.schoolOpen);
    const assembly = timeMinutes(timing.assemblyTime);
    const schoolOff = timeMinutes(timing.schoolOff);
    const schoolClose = timeMinutes(timing.schoolClose);
    const checkIn = timeMinutes(record.checkIn);
    const checkOut = timeMinutes(record.checkOut);
    if (checkIn === null || checkOut === null) return { morning: 0, evening: 0, total: 0 };
    const morning = schoolOpen !== null && assembly !== null && assembly > schoolOpen
      ? Math.max(0, Math.min(checkOut, assembly) - Math.max(checkIn, schoolOpen)) : 0;
    const evening = schoolOff !== null && schoolClose !== null && schoolClose > schoolOff
      ? Math.max(0, Math.min(checkOut, schoolClose) - Math.max(checkIn, schoolOff)) : 0;
    return { morning, evening, total: morning + evening };
  };
  const regularPaidMinutesCalculated = selectedMonth ? studyDays.reduce((sum, day) => sum + attendanceMinutesForDay(day), 0) : 0;
  const overtimePaidMinutes = selectedMonth ? selectedMonth.days.reduce((sum, day) => {
    const record = days[day.dateKey] || {};
    const meta = holidayMeta(selectedSession, day);
    const dedicatedDayPay = (meta.code === 'S' && record.sundayBonusEnabled) || (meta.code === 'H' && record.holidayBonusEnabled);
    return dedicatedDayPay ? sum : sum + durationBetween(record.overtimeIn, record.overtimeOut);
  }, 0) : 0;
  const scheduledMinutesCalculated = selectedMonth ? studyDays.reduce((sum, day) => {
    const timing = timingForDate(selectedSession, day.date);
    const start = timeMinutes(timing.assemblyTime);
    const schoolOff = timeMinutes(timing.schoolOff);
    // Basic attendance runs from Assembly to School Off. Friday follows its own saved timing.
    const fallbackMinutes = day.weekday === 5 ? 240 : 360;
    const dayScheduledMinutes = start !== null && schoolOff !== null && schoolOff > start ? schoolOff - start : fallbackMinutes;
    return sum + (day.weekday === 5 ? Math.min(dayScheduledMinutes, 240) : dayScheduledMinutes);
  }, 0) : 0;
  // Keep the hourly rate stable when two months have the same Study Days and the same school timing.
  // The old calculation used the month's actual weekday mix, so a month with five Fridays produced
  // a different Per Hour rate from a month with four Fridays. Build one standard school-week average
  // (Monday-Saturday, with Friday's shorter timing) and multiply it by Study Days instead.
  const weekdayScheduleSamples = selectedMonth ? [1, 2, 3, 4, 5, 6].map((weekday) => {
    const sampleDay = (selectedMonth.days || []).find((day) => day.weekday === weekday);
    if (!sampleDay) return weekday === 5 ? 240 : 360;
    const timing = timingForDate(selectedSession, sampleDay.date);
    const start = timeMinutes(timing.assemblyTime);
    const schoolOff = timeMinutes(timing.schoolOff);
    const fallbackMinutes = weekday === 5 ? 240 : 360;
    const minutes = start !== null && schoolOff !== null && schoolOff > start ? schoolOff - start : fallbackMinutes;
    return weekday === 5 ? Math.min(minutes, 240) : minutes;
  }) : [];
  const standardDayMinutes = weekdayScheduleSamples.length
    ? weekdayScheduleSamples.reduce((sum, minutes) => sum + minutes, 0) / weekdayScheduleSamples.length
    : 0;
  const normalizedScheduledMinutes = Math.round(standardDayMinutes * workingDays);
  // A zero schedule must never turn the whole monthly basic salary into the hourly rate.
  const scheduledMinutesFallback = workingDays * 360;
  const scheduledMinutes = normalizedScheduledMinutes > 0
    ? normalizedScheduledMinutes
    : (scheduledMinutesCalculated > 0 ? scheduledMinutesCalculated : scheduledMinutesFallback);
  // Payable regular hours must follow the same monthly hour total visible in Attendance.
  // Prefer school-timing-capped minutes; safely fall back to recorded month hours (excluding OT) for legacy records.
  const regularPaidMinutes = regularPaidMinutesCalculated;
  const fullMonthPayableMinutes = regularPaidMinutes + overtimePaidMinutes;
  const perDay = fixedMonthlyBasicPay / standardSalaryDays;
  const perHour = fixedMonthlyBasicPay / Math.max(1, scheduledMinutes / 60);
  const overtimeMultiplier = safeText(selectedTeacher?.overtimeRateMode, 'same') === 'double' ? 2 : 1;
  const overtimePay = (overtimePaidMinutes / 60) * perHour * overtimeMultiplier;
  const leaveHourPay = totalLeave * (fixedMonthlyBasicPay / Math.max(1, scheduledMinutes));
  const sundayBonusDetails = (selectedMonth?.days || []).filter((day) => day.weekday === 0).map((day) => {
    const record = days[day.dateKey] || {};
    if (!record.sundayBonusEnabled) return { dateKey: day.dateKey, amount: 0, type: safeText(record.sundayBonusType, 'full') };
    const type = safeText(record.sundayBonusType, 'full').toLowerCase();
    const sundayMinutes = durationBetween(record.overtimeIn, record.overtimeOut);
    let amount = 0;
    if (type === 'half') amount = perDay / 2;
    else if (type === 'hourly') amount = (sundayMinutes / 60) * perHour;
    else if (type === 'fixed') amount = Number(record.sundayBonusFixedAmount || 0) || 0;
    else amount = perDay;
    return { dateKey: day.dateKey, amount: Math.max(0, amount), type, sundayMinutes };
  });
  const sundayBonus = sundayBonusDetails.reduce((sum, item) => sum + item.amount, 0);
  const holidayBonusDetails = (selectedMonth?.days || []).filter((day) => holidayMeta(selectedSession, day).code === 'H').map((day) => {
    const record = days[day.dateKey] || {};
    const type = safeText(record.holidayBonusType, 'full').toLowerCase();
    const holidayMinutes = durationBetween(record.overtimeIn, record.overtimeOut);
    if (!record.holidayBonusEnabled) return { dateKey: day.dateKey, amount: 0, type, holidayMinutes };
    let amount = 0;
    if (type === 'half') amount = perDay / 2;
    else if (type === 'hourly') amount = (holidayMinutes / 60) * perHour;
    else if (type === 'fixed') amount = Number(record.holidayBonusFixedAmount || 0) || 0;
    else amount = perDay;
    return { dateKey: day.dateKey, amount: Math.max(0, amount), type, holidayMinutes };
  });
  const holidayPay = holidayBonusDetails.reduce((sum, item) => sum + item.amount, 0);
  const paidHolidayDays = holidayBonusDetails.filter((item) => item.amount > 0).length;
  // New simplified payroll law:
  // 1) Silver Pay Rule = monthly basic / study days × present days.
  // 2) Gold Pay Rule = actual teacher input minutes clipped to Assembly → School Off.
  // Morning (School Open → Assembly) and evening (School Off → School Close) minutes are carried in a separate bonus ledger.
  const bonusMinuteSummary = selectedMonth ? studyDays.reduce((totals, day) => {
    const item = bonusMinutesForDay(day);
    totals.morning += item.morning;
    totals.evening += item.evening;
    totals.total += item.total;
    return totals;
  }, { morning: 0, evening: 0, total: 0 }) : { morning: 0, evening: 0, total: 0 };
  const perMinute = fixedMonthlyBasicPay / Math.max(1, scheduledMinutes);
  const currentBonusEarned = paySystem === 'time' && bonusPayRule === 'bonus' ? Math.max(0, bonusMinuteSummary.total * perMinute) : 0;
  const daySystemPay = presentDays * perDay;
  const hourSystemBasicPay = regularPaidMinutes * perMinute;
  const baseAttendancePay = paySystem === 'time' ? hourSystemBasicPay : daySystemPay;
  const calculatedBasicPay = baseAttendancePay + overtimePay + sundayBonus + holidayPay;
  const attendanceDeduction = Math.max(0, fixedMonthlyBasicPay - baseAttendancePay);
  const currentPay = selectedPayRecord;
  const adjustmentNumber = (key) => Number(payAdjustments[key] === '' ? currentPay?.[key] || 0 : payAdjustments[key]) || 0;
  const rawPaidAmount = Math.max(0, adjustmentNumber('paid'));
  const advance = Math.max(0, adjustmentNumber('advance'));
  const manualCut = Math.max(0, adjustmentNumber('cut'));
  const tax = Math.max(0, adjustmentNumber('tax'));
  const fine = Math.max(0, adjustmentNumber('fine'));
  const bonus = Math.max(0, adjustmentNumber('bonus'));
  const previous = Math.max(0, adjustmentNumber('previous'));
  const rawBonusPaid = Math.max(0, adjustmentNumber('bonusPaid'));
  const previousBonusRecord = payRows.filter((item) => safeText(item.teacherId || item.employeeId) === safeText(selectedTeacher?.id)
    && safeText(item.sessionId) === safeText(selectedSession?.id)
    && safeText(item.month || item.monthKey) < safeText(selectedMonth?.key))
    .sort((a, b) => safeText(b.month || b.monthKey).localeCompare(safeText(a.month || a.monthKey)))[0] || null;
  const bonusOpeningBalance = Number(previousBonusRecord?.bonusBalance || 0) || 0;
  const bonusTotal = Math.round(bonusOpeningBalance + currentBonusEarned);
  const bonusPaid = Math.min(rawBonusPaid, bonusTotal);
  const bonusBalance = Math.max(0, bonusTotal - bonusPaid);
  const grossPay = Math.max(0, calculatedBasicPay + bonus + previous);
  const netPay = Math.max(0, grossPay - advance - manualCut - tax - fine);
  const paidAmount = Math.min(rawPaidAmount, Math.round(netPay));
  const payFrozen = Boolean(currentPay?.frozen || ((safeText(currentPay?.status).toLowerCase() === 'paid' || (Number(currentPay?.net || currentPay?.total || 0) > 0 && Number(currentPay?.paid || 0) >= Number(currentPay?.net || currentPay?.total || 0))) && currentPay?.paymentUnlocked !== true));
  const teacherPayHistory = (() => {
    const teacherId = safeText(selectedTeacher?.id);
    const teacherCodeValue = safeText(selectedTeacher?.staffCode || selectedTeacher?.teacherNo).toLowerCase();
    return payRows.filter((item) => {
      const sameId = safeText(item.teacherId || item.employeeId) === teacherId;
      const sameCode = teacherCodeValue && safeText(item.teacherCode || item.employeeCode).toLowerCase() === teacherCodeValue;
      return sameId || sameCode;
    }).sort((a, b) => {
      const aSession = safeText(a.sessionName || a.sessionId);
      const bSession = safeText(b.sessionName || b.sessionId);
      const sessionCompare = bSession.localeCompare(aSession, undefined, { numeric: true });
      if (sessionCompare !== 0) return sessionCompare;
      return safeText(b.month || b.monthKey).localeCompare(safeText(a.month || a.monthKey));
    });
  })();
  const activeYear = safeText(selectedSession?.startDate).slice(0, 4) || safeText(selectedSession?.sessionName).match(/\d{4}/)?.[0] || '';
  const payHistoryTotals = teacherPayHistory.reduce((totals, item) => {
    const amount = Number(item.net ?? item.total ?? item.gross ?? 0) || 0;
    const sessionYear = safeText(item.sessionName || item.sessionId).match(/\d{4}/)?.[0] || safeText(item.month || item.monthKey).slice(0, 4);
    totals.total += amount;
    if (sessionYear && sessionYear === activeYear) totals.present += amount; else totals.previous += amount;
    return totals;
  }, { previous: 0, present: 0, total: 0 });
  const savePayRecord = async ({ freeze = false } = {}) => {
    if (!selectedTeacher || !selectedMonth || (payFrozen && !canUnfreezePay)) return;
    setBusy(true); setMessage('');
    const payload = {
      teacherId: selectedTeacherAttendanceId, teacherCode, teacherEmail: safeText(selectedTeacher.email).toLowerCase(), employee: safeText(selectedTeacher.name), designation: safeText(selectedTeacher.designation), phone: safeText(selectedTeacher.phone), joiningDate: safeText(selectedTeacher.joiningDate),
      teacherPaySystem: paySystem, bonusPayRule: paySystem === 'time' && bonusPayRule === 'bonus' ? 'bonus' : 'basic', bonusPayEnabled: paySystem === 'time' && bonusPayRule === 'bonus', payRuleSource: effectivePayRule.source, payRuleEffectiveMonth: safeText(selectedTeacher?.payRuleEffectiveMonth), payrollRuleVersion: 'silver-gold-v5-deep-audit-safe', overtimeRateMode: safeText(selectedTeacher?.overtimeRateMode, 'same'), month: selectedMonth.key, monthKey: selectedMonth.key, monthLabel: selectedMonth.label, payDate: dateKey(new Date()),
      basic: Math.round(fixedMonthlyBasicPay), monthlyBasicSalary: Math.round(fixedMonthlyBasicPay), perDay: Math.round(perDay), perHour: Number(perHour.toFixed(2)), workingDays, studyDays: workingDays, presentDays, absentDays, scheduledMinutes, regularPaidMinutes, leaveMinutes: totalLeave, leaveDeduction: Math.round(paySystem === 'time' ? leaveHourPay : 0), overtimeMinutes: overtimePaidMinutes,
      attendanceDeduction: Math.round(attendanceDeduction), cutting: Math.round(attendanceDeduction), calculatedBasicPay: Math.round(calculatedBasicPay), overtimePay: Math.round(overtimePay),
      sundayBonus: Math.round(sundayBonus), sundayBonusDetails, holidayPay: Math.round(holidayPay), holidayBonusDetails, bonusMorningMinutes: bonusMinuteSummary.morning, bonusEveningMinutes: bonusMinuteSummary.evening, bonusMinutes: bonusMinuteSummary.total, bonusOpeningBalance: Math.round(bonusOpeningBalance), currentBonusEarned: Math.round(currentBonusEarned), bonusTotal, bonusPaid, bonusBalance,
      bonus, previous, advance, cut: manualCut, tax, fine, gross: Math.round(grossPay), total: Math.round(netPay), paid: paidAmount, balance: Math.max(0, Math.round(netPay) - paidAmount), net: Math.round(netPay),
      status: paidAmount >= Math.round(netPay) && netPay > 0 ? 'Paid' : paidAmount > 0 ? 'Partial Paid' : 'Pending', frozen: freeze || (paidAmount >= Math.round(netPay) && netPay > 0), paymentUnlocked: false, frozenAt: freeze ? serverTimestamp() : currentPay?.frozenAt || null,
      sessionId: selectedSession?.id || '', sessionName: selectedSession?.sessionName || '', sessionStartDate: selectedSession?.startDate || '', sessionEndDate: selectedSession?.endDate || '', updatedAt: serverTimestamp()
    };
    try {
      const id = `${safeText(selectedSession?.id,'session')}_${safeText(selectedTeacher.id)}_${selectedMonth.key}`.replace(/[^a-zA-Z0-9_-]/g,'_');
      if (db && !session.demo) await setDoc(doc(db, 'payroll', id), payload, { merge: true });
      else { const next = [{ id, ...payload, updatedAt: new Date().toISOString() }, ...payRows.filter((item) => item.id !== id)]; localStorage.setItem(`toss:payroll:${selectedSession?.id}`, JSON.stringify(next)); setPayRows(next); }
      setMessage(freeze ? 'Pay record محفوظ اور Freeze ہو گیا ہے۔' : 'Pay record live update ہو گیا ہے۔');
    } catch (error) { setMessage(`Save failed: ${safeText(error?.message, 'Unknown error')}`); } finally { setBusy(false); }
  };
  const unfreezePayRecord = async () => {
    if (!currentPay || !canUnfreezePay) return;
    try {
      if (db && !session.demo) await setDoc(doc(db, 'payroll', currentPay.id), { frozen: false, paymentUnlocked: true, unfrozenAt: serverTimestamp(), unfrozenByRole: session.profile?.role || 'admin' }, { merge: true });
      else { const next = payRows.map((item) => item.id === currentPay.id ? { ...item, frozen: false, paymentUnlocked: true, unfrozenAt: new Date().toISOString() } : item); localStorage.setItem(`toss:payroll:${selectedSession?.id}`, JSON.stringify(next)); setPayRows(next); }
      setMessage('Pay record Unfreeze ہو گیا ہے۔ اب ترمیم کرکے دوبارہ Freeze کریں۔');
    } catch (error) { setMessage(`Unfreeze failed: ${safeText(error?.message)}`); }
  };

  const totalCalendarDays = selectedMonth?.days?.length || 0;
  const calendarHolidayDays = Math.max(0, totalCalendarDays - workingDays);
  const holyDays = paidHolidayDays;
  const unifiedStatus = paidAmount >= Math.round(netPay) && netPay > 0 ? 'Paid' : paidAmount > 0 ? 'Partial Paid' : 'Pending';
  const unifiedPayrollFields = [
    { label: 'Pay Month', value: selectedMonth?.label || '—' },
    { label: 'A.P', value: `PKR ${fixedMonthlyBasicPay.toLocaleString()}` },
    { label: 'Per Day', value: `PKR ${Math.round(perDay).toLocaleString()}` },
    { label: 'Basic Month Hours', value: minutesText(scheduledMinutes) },
    { label: 'Per Hour', value: `PKR ${Number(perHour.toFixed(2)).toLocaleString()}` },
    { label: 'Days', value: String(totalCalendarDays) },
    { label: 'Holiday Days', value: String(holyDays), key: 'holiday-days' },
    { label: 'Holiday Pay', value: `PKR ${Math.round(holidayPay).toLocaleString()}`, key: 'holiday-pay' },
    { label: 'Study Days', value: String(workingDays) },
    { label: 'Total Absend', value: String(absentDays) },
    { label: 'Present Days', value: String(presentDays) },
    { label: 'Basic Counted Hours', value: minutesText(regularPaidMinutes) },
    { label: 'Sunday Bouns', value: `PKR ${Math.round(sundayBonus).toLocaleString()}` },
    { label: 'Overtime Hours', value: minutesText(overtimePaidMinutes), key: 'ot-hours' },
    { label: 'Overtime Pay', value: `PKR ${Math.round(overtimePay).toLocaleString()}`, key: 'ot-pay' },
    { label: 'Leave Hours', value: minutesText(totalLeave), key: 'leave-hours' },
    { label: 'Leave Deduction', value: `PKR ${Math.round(leaveHourPay).toLocaleString()}`, key: 'leave-pay' },
    { label: paySystem === 'time' ? 'Hour Pay' : 'Attendance Pay', value: `PKR ${Math.round(calculatedBasicPay).toLocaleString()}` },
    { label: 'Bouns Pay', inputKey: 'bonus' },
    { label: 'Cutting', inputKey: 'cut' },
    { label: 'Advance', inputKey: 'advance' },
    { label: 'Previous', inputKey: 'previous' },
    { label: 'Total', value: `PKR ${Math.round(netPay).toLocaleString()}` },
    { label: 'Paid', inputKey: 'paid' },
    { label: 'Balance', value: `PKR ${Math.max(0, Math.round(netPay) - paidAmount).toLocaleString()}` },
    { label: 'Status', value: unifiedStatus, status: true }
  ];
  const renderBonusRuleSelector = (context) => h('section', { className: `bonus-rule-selector ${context} agreement-rule-readonly` },
    h('div', { className: 'bonus-rule-title' }, h('strong', null, 'Agreement Pay Rule'), h('span', null, 'This rule is fixed in the Teacher Agreement Form and cannot be changed from Pay Generator.')),
    h('div', { className: 'bonus-rule-buttons' },
      h('div', { className: paySystem === 'day' ? 'active readonly-rule' : 'readonly-rule' }, h('strong', null, paySystem === 'day' ? '✓ Silver Pay Rule' : 'Gold Pay Rule')),
      paySystem === 'time' ? h('div', { className: 'active readonly-rule' }, h('strong', null, bonusPayRule === 'bonus' ? '✓ Gold Bonus Time Pay' : '✓ Gold Basic Hour Pay')) : h('div', { className: 'locked readonly-rule' }, h('strong', null, 'Gold Hourly & Bonus Locked'))
    )
  );

  const renderBonusPaymentSummary = (context) => h('section', { className: `bonus-payment-summary ${context}` },
    h('article', null, h('span', null, 'Bonus Total'), h('strong', null, `PKR ${bonusTotal.toLocaleString()}`), h('small', null, bonusPayRule === 'bonus' ? `${minutesText(bonusMinuteSummary.total)} · Morning ${minutesText(bonusMinuteSummary.morning)} · Evening ${minutesText(bonusMinuteSummary.evening)} · Previous PKR ${Math.round(bonusOpeningBalance).toLocaleString()}` : 'Bonus disabled for this teacher/month. Attendance minutes remain visible but no new bonus amount is added.')),
    h('label', null, h('span', null, 'Bonus Paid'), h('input', { type: 'number', min: '0', max: String(bonusTotal), value: payAdjustments.bonusPaid === '' ? safeText(currentPay?.bonusPaid) : payAdjustments.bonusPaid, disabled: payFrozen || teacherSelfMode, onChange: (event) => setPayAdjustments((current) => ({ ...current, bonusPaid: event.target.value })) }), h('small', null, 'ادا شدہ Bonus رقم')),
    h('article', null, h('span', null, 'Bonus Balance'), h('strong', null, `PKR ${bonusBalance.toLocaleString()}`), h('small', null, 'اگلے مہینے منتقل ہونے والی رقم'))
  );

  const renderUnifiedPayrollGrid = (context) => h('section', { className: `unified-payroll-grid ${context}` },
    unifiedPayrollFields.map((field, index) => h(field.inputKey ? 'label' : 'article', { key: `${field.key || field.label}-${index}`, className: field.status ? `pay-field-status ${unifiedStatus.toLowerCase().replace(/\s+/g,'-')}` : '' },
      h('span', null, field.label),
      field.inputKey ? h('input', { type: 'number', min: '0', value: payAdjustments[field.inputKey] === '' ? safeText(currentPay?.[field.inputKey]) : payAdjustments[field.inputKey], disabled: payFrozen || teacherSelfMode, onChange: (event) => setPayAdjustments((current) => ({ ...current, [field.inputKey]: event.target.value })) }) : h('strong', null, field.value)
    ))
  );

  return h('div', { className: 'teacher-attendance-module' },
    h('div', { className: 'page-header teacher-attendance-header' },
      h('div', null, h('span', { className: 'section-label' }, 'SESSION-LINKED STAFF ATTENDANCE'), h('h1', null, 'Teacher Time Attendance'), h('p', null, 'Check-in, check-out, short leave, overtime and full-month working-hours calculation linked with Academic Calendar.')),
      teacherSelfMode ? h('span', { className: 'teacher-self-secure-badge' }, h(LockKeyhole, { size: 17 }), ' QR Managed · Current Month') : h('button', { type: 'button', className: 'primary-button', disabled: attendanceMonthLocked || !dirty || busy || !canManageSelectedSession, onClick: () => void saveMonth() }, h(Save, { size: 18 }), busy ? ' Saving…' : ' Save Month Attendance')
    ),
    h('div', { className: 'teacher-attendance-main-tabs' },
      h('button', { type: 'button', className: activeTab === 'attendance' ? 'active' : '', onClick: () => setActiveTab('attendance') }, h(ClipboardCheck, { size: 18 }), ' Attendance Record'),
      !teacherSelfMode ? h('button', { type: 'button', className: activeTab === 'pay' ? 'active' : '', onClick: () => setActiveTab('pay') }, h(BadgeDollarSign, { size: 18 }), ' Pay Generate Record') : h('span', { className: 'teacher-pay-preview-note' }, h(BadgeDollarSign, { size: 16 }), ' Pay Generate is shown below Attendance · Read Only')
    ),
    h('section', { className: 'panel teacher-attendance-control-panel' },
      h('div', { className: 'teacher-attendance-session-tabs' },
        h('span', { className: 'teacher-session-tabs-label' }, 'SESSION'),
        sessions.map((item) => {
          const yearLabel = safeText(item.startDate).slice(0, 4) || safeText(item.sessionName).match(/\d{4}/)?.[0] || safeText(item.id);
          return h('button', { type: 'button', key: item.id, className: safeText(item.id) === safeText(selectedSessionId) ? 'active' : '', disabled: sessionLoading, onClick: () => { setSelectedSessionId(item.id); setSelectedMonthKey(''); setMessage(''); setDirty(false); } }, yearLabel);
        })
      ),
      h('div', { className: 'teacher-attendance-session-line' },
        h('label', null, 'Select Academic Session', h('select', { value: selectedSessionId, disabled: sessionLoading || !sessions.length, onChange: (event) => { setSelectedSessionId(event.target.value); setSelectedMonthKey(''); setMessage(''); setDirty(false); } }, sessions.map((item) => h('option', { key: item.id, value: item.id }, `${safeText(item.startDate).slice(0, 4) || item.sessionName} · ${safeText(item.sessionName, item.id)} · ${safeText(item.startDate)} → ${safeText(item.endDate)} · ${safeText(item.status, 'closed')}`)))),
        h('article', null, h('span', null, 'Today Timing'), h('strong', null, `${todayTiming.season.toUpperCase()} · ${todayTiming.type === 'friday' ? 'Friday' : 'Regular'}`), h('small', null, `Open ${todayTiming.schoolOpen} · Assembly ${todayTiming.assemblyTime} · Off ${todayTiming.schoolOff} · Close ${todayTiming.schoolClose}`)),
        h('article', { className: checkInWindow.includes('OPEN') ? 'open' : 'closed' }, h('span', null, 'Check-In Window'), h('strong', null, checkInWindow)),
        h('article', { className: checkOutWindow.includes('OPEN') ? 'open' : 'closed' }, h('span', null, 'Check-Out Window'), h('strong', null, checkOutWindow))
      ),
      teacherSelfMode ? h('section', { className: `teacher-self-qr-panel ${qrDailyPhase.state}` },
        h('div', { className: 'teacher-self-qr-icon' }, qrBusy ? h(ScanLine, { size: 34 }) : qrDailyPhase.state === 'frozen' ? h(LockKeyhole, { size: 34 }) : h(QrCode, { size: 34 })),
        h('div', { className: 'teacher-self-qr-copy' }, h('span', null, `${todayKey} · ${clockNow.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`), h('strong', null, qrBusy ? 'Saving QR Attendance…' : qrDailyPhase.label), h('small', null, qrResult || qrDailyPhase.detail)),
        h('div', { className: 'teacher-self-qr-times' }, [['In', todayRecord.checkIn], ['Out', todayRecord.checkOut], ['OT In', todayRecord.overtimeIn], ['OT Out', todayRecord.overtimeOut]].map(([label,value]) => h('article', { key: label }, h('span', null, label), h('strong', null, safeText(value, '—'))))),
        h('p', null, qrWindowVisible ? 'Scan the printed universal QR on the school notice board. The logged-in Teacher ID is detected automatically.' : 'Daily self-attendance controls are hidden outside the authorised school timing. The full month remains visible as read-only history.')
      ) : h('section', { className: 'teacher-universal-qr-station' },
        h('img', { src: UNIVERSAL_ATTENDANCE_QR_ASSET, alt: 'Universal Teacher Attendance QR' }),
        h('div', null, h('span', { className: 'section-label' }, 'MAIN PC · OWNER / ADMIN'), h('h2', null, 'Universal Teacher Attendance QR'), h('p', null, 'Print one QR and place it on the school notice board. Every logged-in teacher scans the same QR; TOSS saves the attendance against that teacher’s own ID and current time.'), h('small', null, `Check-In: from ${todayTiming.schoolOpen} · Check-Out: after ${todayTiming.schoolOff} · OT Start: final ${QR_OVERTIME_GRACE_MINUTES} minutes before ${todayTiming.schoolClose} · Final freeze: ${QR_OVERTIME_GRACE_MINUTES} minutes after close.`)),
        h('div', { className: 'teacher-universal-qr-actions' }, h('button', { type: 'button', className: 'primary-button', onClick: printUniversalAttendanceQr }, h(Printer, { size: 18 }), ' Print Notice Board QR'), h('a', { className: 'secondary-button', href: UNIVERSAL_ATTENDANCE_QR_URL, target: '_blank', rel: 'noreferrer' }, h(ScanLine, { size: 18 }), ' Test QR Link'))
      ),
      h('div', { className: `teacher-session-view-note${selectedSessionIsActive ? '' : ' previous'}` }, h('strong', null, `Session ${safeText(selectedSession?.startDate).slice(0, 4) || safeText(selectedSession?.sessionName)}`), h('span', null, `${safeText(selectedSession?.startDate)} → ${safeText(selectedSession?.endDate)}`), h('em', null, teacherSelfMode ? (teacherOtherMonthFrozen ? 'Teacher · Frozen Month' : 'Teacher · Current Month QR Only') : (selectedSessionIsActive ? 'Current · Editable' : 'Previous · Read Only'))),
      h('div', { className: 'teacher-attendance-month-tabs' }, months.map((item) => {
        const frozen = teacherSelfMode && item.key !== currentMonthKey;
        return h('button', { type: 'button', key: item.key, className: `${item.key === selectedMonth?.key ? 'active' : ''}${frozen ? ' frozen-month' : ''}`, onClick: () => setSelectedMonthKey(item.key), title: frozen ? 'Teacher view: this month is frozen/read-only' : 'Current month' }, item.shortLabel, frozen ? h('small', null, 'Frozen') : null);
      })),
      teacherSelfMode ? h('div', { className: `teacher-self-linked-profile${selectedTeacher?.__profileLinkMissing ? ' login-only' : ''}` },
        h('div', { className: 'teacher-self-linked-avatar' }, selectedTeacher && profilePhoto(selectedTeacher) ? h('img', { src: profilePhoto(selectedTeacher), alt: safeText(selectedTeacher.name, 'Teacher') }) : h('span', null, selectedTeacher ? initials(selectedTeacher) : 'TC')),
        h('div', { className: 'teacher-self-linked-copy' },
          h('span', null, 'LOGGED-IN TEACHER · AUTO LINKED'),
          h('strong', null, selectedTeacher ? safeText(selectedTeacher.name, session.profile?.displayName || 'Teacher') : 'Linking teacher profile…'),
          h('small', null, selectedTeacher ? `${teacherFrozenCode(selectedTeacher)} · ${safeText(selectedTeacher.designation, 'Teacher')} · ${safeText(selectedTeacher.__linkSource, 'secure login')}` : 'TOSS is matching the secure login with the Staff appointment record.')
        ),
        h('div', { className: 'teacher-self-linked-status' },
          h(CheckCircle2, { size: 20 }),
          h('div', null, h('strong', null, selectedTeacher?.__profileLinkMissing ? 'Secure UID Link' : 'Teacher ID Linked'), h('small', null, selectedTeacher?.__profileLinkMissing ? 'Attendance remains bound to this Firebase login. Owner may add a TCH link later.' : 'Search and Teacher selection are locked in self mode.'))
        )
      ) : h('div', { className: 'teacher-admin-profile-picker' },
        h('div', { className: 'teacher-search-row' },
          h('label', null, h(Search, { size: 16 }), ' Search Teacher', h('input', { value: teacherSearch, onChange: (event) => setTeacherSearch(event.target.value), placeholder: 'Teacher ID, name, designation or phone' })),
          h('label', null, 'Teacher ID Select', h('select', { value: selectedTeacherId, onChange: (event) => setSelectedTeacherId(event.target.value) }, h('option', { value: '' }, 'Select Teacher ID'), visibleTeachers.map((item) => h('option', { key: item.id, value: item.id }, `${safeText(item.staffCode || item.teacherNo || item.teacherCode)} — ${safeText(item.name)}`))))
        ),
        h('div', { className: 'teacher-profile-tabs' }, visibleTeachers.map((item) => h('button', { type: 'button', key: item.id, className: item.id === selectedTeacher?.id ? 'active' : '', onClick: () => setSelectedTeacherId(item.id), title: `${teacherFrozenCode(item)} · ${safeText(item.name, 'Unnamed')}` },
          h('span', { className: 'teacher-tab-avatar' }, profilePhoto(item) ? h('img', { src: profilePhoto(item), alt: safeText(item.name, teacherFrozenCode(item)) }) : h('span', null, initials(item))),
          h('span', { className: 'teacher-tab-copy' },
            h('small', { className: 'teacher-tab-code' }, teacherFrozenCode(item)),
            h('strong', null, safeText(item.name, 'Unnamed')),
            h('em', null, safeText(item.designation, 'Teacher'))
          )
        )))
      )
    ),
    !selectedTeacher ? h('section', { className: 'panel empty-module' }, h(UserCog, { size: 42 }), h('h2', null, teacherSelfMode ? 'Teacher Login Could Not Be Linked' : 'No appointed Teacher in this Session'), h('p', null, teacherSelfMode ? 'Owner must open Parent & Teacher Dashboards, select this Teacher login and save its Linked Teacher ID once.' : 'Create a Teacher Appointment in Staff for the selected Academic Session.')) : activeTab === 'attendance' ? h('section', { className: 'teacher-attendance-teacher-group' },
      h('div', { className: 'teacher-profile-card' },
        h(TeacherProfileCompletion, { item: selectedTeacher }),
        h('div', { className: 'teacher-profile-photo' }, profilePhoto(selectedTeacher) ? h('img', { src: profilePhoto(selectedTeacher), alt: selectedTeacher.name }) : h('span', null, initials(selectedTeacher))),
        h('div', { className: 'teacher-profile-name' }, h('span', null, 'Teacher Profile'), h('h2', null, selectedTeacher.name), h('strong', null, teacherCode)),
        h('div', null, h('span', null, 'Phone'), h('strong', null, safeText(selectedTeacher.phone, '—'))),
        h('div', null, h('span', null, 'Designation'), h('strong', null, safeText(selectedTeacher.designation, 'Teacher'))),
        h('div', null, h('span', null, 'Class / Subject Teach'), h('strong', null, classTeach)),
        h('div', null, h('span', null, 'Job Type'), h('strong', null, safeText(selectedTeacher.workType, 'Temporary'))),
        h('div', null, h('span', null, 'Total Months in School'), h('strong', null, String(monthsInSchool(selectedTeacher.joiningDate, cutoff))))
      ),
      h('div', { className: 'teacher-attendance-table-wrap' },
        h('table', { className: 'teacher-attendance-table' },
          h('thead', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Calendar'), h('th', null, 'School Timing'), h('th', null, 'Check In'), h('th', null, 'Check Out'), h('th', null, 'Short Leave Out'), h('th', null, 'Short Leave In'), h('th', null, 'Overtime In'), h('th', null, 'Overtime Out'), h('th', null, 'Daily H.M'))),
          h('tbody', null, selectedMonth?.days.map((day) => {
            const lock = holidayMeta(selectedSession, day);
            const timing = timingForDate(selectedSession, day.date);
            const record = days[day.dateKey] || {};
            const teacherRowFrozen = !teacherDateEditable(day.dateKey) || (teacherSelfMode && (selectedMonth?.key !== currentMonthKey || day.dateKey !== todayKey || !qrWindowVisible));
            return h('tr', { key: day.dateKey, className: `${lock.locked ? `locked ${lock.code === 'S' ? 'sunday' : 'holiday'}` : safeText(record.status).toLowerCase() === 'late' ? 'late' : ''}${teacherRowFrozen ? ' teacher-self-frozen-row' : ''}` },
              h('th', null, h('strong', null, String(day.dayNumber)), h('span', null, day.date.toLocaleDateString('en-US', { weekday: 'short' })), h('small', null, day.dateKey)),
              h('td', null, lock.locked ? h('span', { className: `teacher-calendar-code code-${lock.code.toLowerCase()}` }, lock.code, h('small', null, lock.label)) : h('span', { className: 'teacher-calendar-code working' }, 'W', h('small', null, teacherRowFrozen ? 'Frozen' : day.dateKey === todayKey && teacherSelfMode ? 'QR Today' : 'Working'))),
              h('td', null, h('strong', null, `${timing.schoolOpen} → ${timing.schoolClose}`), h('small', null, `Assembly ${timing.assemblyTime} · Off ${timing.schoolOff} · ${timing.season} ${timing.type}`)),
              lock.locked ? [
                h('td', { key: 'closed', colSpan: 4, className: 'teacher-attendance-locked-row' },
                  lock.code === 'S' ? h('div', { className: 'sunday-bonus-controls' },
                    h('label', { className: 'sunday-bonus-check' },
                      h('input', { type: 'checkbox', checked: Boolean(record.sundayBonusEnabled), disabled: attendanceMonthLocked || !canManageSelectedSession || teacherSelfMode || !teacherDateEditable(day.dateKey), onChange: (event) => updateDay(day.dateKey, { sundayBonusEnabled: event.target.checked }) }),
                      h('span', null, 'Add Sunday Bonus')
                    ),
                    h('select', { value: safeText(record.sundayBonusType, 'full'), disabled: attendanceMonthLocked || !record.sundayBonusEnabled || !canManageSelectedSession || teacherSelfMode || !teacherDateEditable(day.dateKey), onChange: (event) => updateDay(day.dateKey, { sundayBonusType: event.target.value }) },
                      h('option', { value: 'full' }, 'Full Day Pay'),
                      h('option', { value: 'half' }, 'Half Day Pay'),
                      h('option', { value: 'hourly' }, 'Hourly Pay'),
                      h('option', { value: 'fixed' }, 'Fixed Amount')
                    ),
                    safeText(record.sundayBonusType, 'full') === 'fixed' ? h('input', { className: 'sunday-bonus-amount', type: 'number', min: '0', placeholder: 'PKR', value: safeText(record.sundayBonusFixedAmount), disabled: attendanceMonthLocked || !record.sundayBonusEnabled || !canManageSelectedSession || teacherSelfMode || !teacherDateEditable(day.dateKey), onChange: (event) => updateDay(day.dateKey, { sundayBonusFixedAmount: event.target.value }) }) : null,
                    h('small', null, record.sundayBonusEnabled ? `Bonus selected · ${safeText(record.sundayBonusType, 'full')}` : 'Sunday — regular attendance closed')
                  ) : h('div', { className: 'sunday-bonus-controls holiday-bonus-controls' },
                    h('label', { className: 'sunday-bonus-check holiday-bonus-check' },
                      h('input', { type: 'checkbox', checked: Boolean(record.holidayBonusEnabled), disabled: attendanceMonthLocked || !canManageSelectedSession || teacherSelfMode || !teacherDateEditable(day.dateKey), onChange: (event) => updateDay(day.dateKey, { holidayBonusEnabled: event.target.checked, holidayBonusType: safeText(record.holidayBonusType, 'full') }) }),
                      h('span', null, 'Add Holiday Pay')
                    ),
                    h('select', { value: safeText(record.holidayBonusType, 'full'), disabled: attendanceMonthLocked || !record.holidayBonusEnabled || !canManageSelectedSession || teacherSelfMode || !teacherDateEditable(day.dateKey), onChange: (event) => updateDay(day.dateKey, { holidayBonusType: event.target.value }) },
                      h('option', { value: 'full' }, 'Full Day Pay'),
                      h('option', { value: 'half' }, 'Half Day Pay'),
                      h('option', { value: 'hourly' }, 'Hourly Pay'),
                      h('option', { value: 'fixed' }, 'Fixed Amount')
                    ),
                    safeText(record.holidayBonusType, 'full') === 'fixed' ? h('input', { className: 'sunday-bonus-amount holiday-bonus-amount', type: 'number', min: '0', placeholder: 'PKR', value: safeText(record.holidayBonusFixedAmount), disabled: attendanceMonthLocked || !record.holidayBonusEnabled || !canManageSelectedSession || teacherSelfMode || !teacherDateEditable(day.dateKey), onChange: (event) => updateDay(day.dateKey, { holidayBonusFixedAmount: event.target.value }) }) : null,
                    h('small', null, record.holidayBonusEnabled ? `Holiday Pay selected · ${safeText(record.holidayBonusType, 'full')}` : `${lock.label} — regular attendance closed`)
                  )
                ),
                h('td', { key: 'otIn' }, timeInput(day, record, 'overtimeIn', lock.code === 'S' ? 'Work In' : 'OT In')),
                h('td', { key: 'otOut' }, timeInput(day, record, 'overtimeOut', lock.code === 'S' ? 'Work Out' : 'OT Out')),
              ] : [
                h('td', { key: 'in' }, timeInput(day, record, 'checkIn', safeText(record.status) === 'Late' ? 'Late In' : 'Check In')),
                h('td', { key: 'out' }, timeInput(day, record, 'checkOut', 'Check Out')),
                h('td', { key: 'leaveOut' }, timeInput(day, record, 'leaveOut', 'Leave Out')),
                h('td', { key: 'leaveIn' }, timeInput(day, record, 'leaveIn', 'Leave In')),
                h('td', { key: 'otIn' }, timeInput(day, record, 'overtimeIn', 'OT In')),
                h('td', { key: 'otOut' }, timeInput(day, record, 'overtimeOut', 'OT Out')),
              ],
              h('td', { className: 'teacher-daily-hours' }, h('strong', null, minutesText(lock.locked ? durationBetween(record.overtimeIn, record.overtimeOut) : dayMinutes(record))), lock.locked ? h('small', null, 'OT Only') : safeText(record.status) ? h('small', null, record.status) : null)
            );
          }))
        )
      ),
      h('footer', { className: 'teacher-month-footer teacher-month-footer-seven' },
        h('article', null, h(ClipboardCheck, { size: 20 }), h('span', null, 'Present Days'), h('strong', null, String(presentDays))),
        h('article', null, h(Clock, { size: 20 }), h('span', null, 'Full Month Hours'), h('strong', null, minutesText(fullMonthPayableMinutes))),
        h('article', null, h(UserCog, { size: 20 }), h('span', null, 'Late Days'), h('strong', null, String(lateDays))),
        h('article', null, h(CalendarDays, { size: 20 }), h('span', null, 'Short Leave'), h('strong', null, minutesText(totalLeave))),
        h('article', null, h(CheckCircle2, { size: 20 }), h('span', null, 'Overtime'), h('strong', null, minutesText(totalOvertime))),
        h('article', { className: 'holiday-summary-card holiday-days-card' }, h(CalendarDays, { size: 20 }), h('span', null, 'Holiday Days'), h('strong', null, String(paidHolidayDays))),
        h('article', { className: 'holiday-summary-card holiday-pay-card' }, h(BadgeDollarSign, { size: 20 }), h('span', null, 'Holiday Pay'), h('strong', null, `PKR ${Math.round(holidayPay).toLocaleString()}`))
      ),
      h('div', { className: `attendance-live-pay-block${teacherSelfMode ? ' teacher-frozen-pay-preview' : ''}` }, h('div', { className: 'attendance-live-pay-heading' }, h('strong', null, teacherSelfMode ? 'Frozen Monthly Pay Generate Preview' : 'Live Payroll Calculation'), h('span', null, teacherSelfMode ? 'Read-only teacher view. Present days, approved holidays, overtime, advance, deductions, paid amount and balance update from Owner/Admin records.' : 'Attendance changes update this pay instantly and the same values appear in Pay Generate Record.')), renderBonusRuleSelector('attendance-context'), renderUnifiedPayrollGrid('attendance-context'), renderBonusPaymentSummary('attendance-context')),
      message ? h('div', { className: message.startsWith('Save failed') ? 'error-message' : 'info-message' }, message) : null
    ) : h('section', { className: 'panel teacher-pay-generate-record premium-pay-ledger' },
      h('div', { className: 'pay-ledger-brandbar' },
        h('div', null, h(BadgeDollarSign, { size: 28 }), h('div', null, h('strong', null, 'THE ONE SCHOOL SYSTEM — ZAFARWAL'), h('span', null, 'Teacher Pay / Payroll Management'))),
        h('div', { className: 'pay-ledger-year' }, h(CalendarDays, { size: 20 }), activeYear || 'Session')
      ),
      h('div', { className: 'pay-teacher-hero' },
        h('div', { className: 'pay-teacher-photo' }, profilePhoto(selectedTeacher) ? h('img', { src: profilePhoto(selectedTeacher), alt: selectedTeacher.name }) : h('span', null, initials(selectedTeacher))),
        h('div', { className: 'pay-teacher-details' },
          [['Joining Date', safeText(selectedTeacher.joiningDate, '—')], ['Designation', safeText(selectedTeacher.designation, 'Teacher')], ['Session', safeText(selectedSession?.sessionName, activeYear || '—')], ['Name', safeText(selectedTeacher.name)], ['Phone No.', safeText(selectedTeacher.phone, '—')], ['Date of Birth', safeText(selectedTeacher.dateOfBirth || selectedTeacher.dob, '—')], ['Teacher ID', teacherCode], ['Qualification', safeText(selectedTeacher.qualification, '—')], ['Address', safeText(selectedTeacher.address || selectedTeacher.city, '—')]].map(([label,value]) => h('article', { key: label }, h('span', null, label), h('strong', null, value)))
        ),
        h('div', { className: 'pay-ledger-action' },
          h('strong', null, selectedMonth?.label || 'Select Month'),
          h('div', { className: 'pay-action-stack' },
            h('span', { className: `pay-system-badge ${paySystem}` }, paySystem === 'time' ? 'HOUR COUNT PAY' : 'ATTENDANCE DAY PAY'),
            payFrozen ? h('button', { type: 'button', className: 'secondary-button', disabled: !canUnfreezePay || busy, onClick: () => void unfreezePayRecord() }, 'Owner/Admin Unfreeze') : h('button', { type: 'button', className: 'primary-button', disabled: busy || !canManageSelectedSession, onClick: () => void savePayRecord({ freeze: true }) }, h(Save, { size: 18 }), busy ? ' Saving…' : 'Save & Freeze Pay')
          )
        )
      ),
      h('div', { className: 'pay-generator-unified-block' },
        h('div', { className: 'pay-generator-unified-heading' }, h('strong', null, 'Monthly Live Pay Generate'), h('span', null, 'Same fields, same order and same calculation source as Teacher Attendance.')),
        h('div', { className: 'pay-rule-summary' },
          h('strong', null, paySystem === 'time' ? 'Gold Pay Rule System' : 'Silver Pay Rule — Attendance Day Pay'),
          h('span', null, paySystem === 'time'
            ? 'Basic: Assembly → School Off actual input time · Bonus: School Open → Assembly and School Off → School Close'
            : 'Monthly Basic ÷ Study Days × Present Days')
        ),
        renderUnifiedPayrollGrid('generator-context'),
        renderBonusPaymentSummary('generator-context'),
        h('div', { className: 'unified-payroll-extra-adjustments' },
          [['tax','Tax'],['fine','Fine']].map(([key,label]) => h('label', { key }, h('span', null, label), h('input', { type: 'number', min: '0', value: payAdjustments[key], disabled: payFrozen, onChange: (event) => setPayAdjustments((current) => ({ ...current, [key]: event.target.value })) }))),
          h('button', { type: 'button', className: 'secondary-button', disabled: busy || payFrozen || !canManageSelectedSession, onClick: () => void savePayRecord({ freeze: false }) }, 'Live Update Pay')
        )
      ),
      h('div', { className: 'pay-history-summary pay-history-summary-under-profile' },
        [['Previous Years', payHistoryTotals.previous], ['Present Year', payHistoryTotals.present], ['All Years Total', payHistoryTotals.total]].map(([label,value]) => h('article', { key: label }, h('span', null, label), h('strong', null, `PKR ${Number(value).toLocaleString()}`)))
      ),
      h('section', { className: 'pay-history-shell' },
        h('div', { className: 'pay-history-title premium' },
          h('div', null,
            h('span', { className: 'section-label' }, 'ALL YEARS / ALL SESSIONS'),
            h('h2', null, 'Teacher Pay Record History'),
            h('p', null, 'ہر محفوظ ماہ کی Attendance، Hours، Earnings اور Deductions دو واضح لائنوں میں دکھائی جاتی ہیں۔')
          ),
          h('strong', null, `${teacherPayHistory.length} Records Found`)
        ),
        teacherPayHistory.length ? h('div', { className: 'pay-history-records premium' }, teacherPayHistory.map((item, index) => {
          const total = Number(item.net ?? item.total ?? item.gross ?? 0) || 0;
          const paid = Number(item.paid || 0) || 0;
          const balance = Number(item.balance ?? Math.max(0, total - paid)) || 0;
          const system = safeText(item.teacherPaySystem, 'day') === 'time' ? 'Gold Pay Rule' : 'Silver Pay Rule';
          const rate = Number(safeText(item.teacherPaySystem, 'day') === 'time' ? item.perHour : item.perDay || 0);
          const status = safeText(item.status, paid >= total && total > 0 ? 'Paid' : 'Pending');
          const sessionName = safeText(item.sessionName, item.sessionId || 'Legacy Session');
          const sessionDates = `${safeText(item.sessionStartDate)}${item.sessionEndDate ? ` to ${item.sessionEndDate}` : ''}`;
          const firstLine = [
            ['Pay Month', safeText(item.monthLabel, item.month || item.monthKey)],
            ['Pay Date', safeText(item.payDate, safeText(item.updatedAt?.toDate?.()?.toISOString?.()).slice(0,10) || '—')],
            ['System', system],
            ['Basic Pay', `PKR ${Number(item.monthlyBasicSalary ?? item.basic ?? 0).toLocaleString()}`],
            [safeText(item.teacherPaySystem, 'day') === 'time' ? 'Per Hour' : 'Per Day', `PKR ${rate.toLocaleString()}`],
            ['Study Days', String(Number(item.studyDays ?? item.workingDays ?? 0))],
            ['Present', String(Number(item.presentDays || 0))],
            ['Absent', String(Number(item.absentDays || 0))],
            ['Regular Hrs', minutesText(item.regularPaidMinutes || 0)],
            ['Leave Hrs', minutesText(item.leaveMinutes || 0)],
            ['OT Hrs', minutesText(item.overtimeMinutes || 0)]
          ];
          const secondLine = [
            ['Bonus Total', `PKR ${Number(item.bonusTotal || item.bonus || 0).toLocaleString()}`],
            ['Bonus Paid', `PKR ${Number(item.bonusPaid || 0).toLocaleString()}`],
            ['Bonus Balance', `PKR ${Number(item.bonusBalance || 0).toLocaleString()}`],
            ['Advance', `PKR ${Number(item.advance || 0).toLocaleString()}`],
            ['Cut', `PKR ${Number(item.cut || 0).toLocaleString()}`],
            ['Tax', `PKR ${Number(item.tax || 0).toLocaleString()}`],
            ['Fine', `PKR ${Number(item.fine || 0).toLocaleString()}`],
            ['Total Pay', `PKR ${total.toLocaleString()}`],
            ['Paid', `PKR ${paid.toLocaleString()}`],
            ['Balance', `PKR ${balance.toLocaleString()}`]
          ];
          return h('article', { className: 'pay-history-record-card premium', key: item.id || `${item.sessionId}-${item.month}-${index}` },
            h('aside', { className: 'pay-history-session-rail' },
              h('strong', null, String(Number(safeText(item.month || item.monthKey).slice(-2)) || (index + 1)).padStart(2,'0')),
              h('span', null, sessionName),
              h('small', null, sessionDates)
            ),
            h('div', { className: 'pay-history-record-content' },
              h('div', { className: 'pay-history-record-line pay-history-record-line-one premium' },
                firstLine.map(([label, value]) => h('div', { key: label }, h('span', null, label), h('strong', null, value)))
              ),
              h('div', { className: 'pay-history-record-line pay-history-record-line-two premium' },
                secondLine.map(([label, value]) => h('div', { key: label }, h('span', null, label), h('strong', null, value))),
                h('div', { className: 'pay-history-status-cell' }, h('span', null, 'Status'), h('strong', null, h('span', { className: `pay-status-badge ${status.toLowerCase().replace(/\s+/g,'-')}` }, status)))
              )
            )
          );
        })) : h('div', { className: 'pay-history-empty' }, 'اس Teacher کا Pay Record ابھی موجود نہیں ہے۔'),
        h('div', { className: 'pay-history-note' }, 'Records live update when attendance changes. Agreement decides the pay rule. Paid or frozen records lock automatically; Owner/Admin with permission can unfreeze them.')
      ),
      h('div', { className: 'teacher-pay-status' }, h('strong', null, currentPay ? 'Saved Record Available' : 'Not Generated Yet'), h('span', null, currentPay ? `Status: ${safeText(currentPay.status,'Generated')} · Net PKR ${Number(currentPay.net || 0).toLocaleString()}` : 'Generate کرنے سے record Session Name کے ساتھ Payroll & Finance میں محفوظ ہوگا۔')),
      message ? h('div', { className: message.startsWith('Save failed') ? 'error-message' : 'info-message' }, message) : null
    )
  );
}

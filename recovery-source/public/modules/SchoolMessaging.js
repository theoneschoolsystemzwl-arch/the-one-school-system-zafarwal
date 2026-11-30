import { createElement as h, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Archive, CheckCircle2, Clock, Inbox, Mail, MessageCircle, RefreshCw, Save, Search, Send, Star, Trash2, Users, X } from 'lucide-react';
import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where } from './schoolFirestore.js?v=V45-FIREBASE-DEEP-FIX';
import { db } from './firebase.js?v=V45-FIREBASE-DEEP-FIX';

function BodyPortal({ children }) {
  const portal = useState(() => ({ host: null, root: null }))[0];

  useEffect(() => {
    if (typeof document === 'undefined' || portal.root) return undefined;
    const host = document.createElement('div');
    host.setAttribute('data-toss-message-portal', 'true');
    document.body.appendChild(host);
    portal.host = host;
    portal.root = createRoot(host);
    portal.root.render(children);
    return () => {
      try { portal.root?.unmount(); } catch {}
      portal.root = null;
      portal.host = null;
      host.remove();
    };
  }, []);

  useEffect(() => {
    if (portal.root) portal.root.render(children);
  }, [children]);

  return null;
}

const folderList = [
  ['inbox', 'Inbox', Inbox], ['sent', 'Sent', Send], ['drafts', 'Drafts', Save],
  ['unread', 'Unread', Mail], ['archived', 'Archived', Archive], ['starred', 'Starred', Star],
  ['scheduled', 'Scheduled', Clock], ['failed', 'Failed', X],
];
const clean = (value) => String(value ?? '').trim();
const roleOf = (session) => clean(session?.profile?.role).toLowerCase();
const uidOf = (session) => clean(session?.firebaseUser?.uid || session?.profile?.uid || session?.profile?.id);
const accountOf = (profile) => clean(profile?.accountNo || profile?.parentAccountNo || profile?.linkedRecordId).toUpperCase();
const teacherOf = (profile) => clean(profile?.teacherId || profile?.staffCode || profile?.linkedRecordId).toUpperCase();
const formatDate = (value) => {
  try {
    const date = value?.toDate ? value.toDate() : new Date(value || Date.now());
    return date.toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' });
  } catch { return '—'; }
};
const mergeSources = (sources) => {
  const map = new Map();
  Object.values(sources).flat().forEach((row) => map.set(row.id, row));
  return [...map.values()].sort((a, b) => String(b.createdAtText || '').localeCompare(String(a.createdAtText || '')));
};

export default function SchoolMessagingCenter({ session }) {
  const profile = session?.profile || {};
  const role = roleOf(session);
  const uid = uidOf(session);
  const accountNo = accountOf(profile);
  const teacherId = teacherOf(profile);
  const privileged = role === 'owner' || role === 'admin';
  const [messages, setMessages] = useState([]);
  const [adminRecipients, setAdminRecipients] = useState([]);
  const [folder, setFolder] = useState('inbox');
  const [searchText, setSearchText] = useState('');
  const [selected, setSelected] = useState(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({ recipientRole: privileged ? 'parent' : 'owner', recipientUid: '', recipientAccountNo: '', recipientTeacherId: '', subject: '', body: '', status: 'sent', scheduledAt: '' });

  useEffect(() => {
    if (!db || !privileged || session?.demo) { setAdminRecipients([]); return undefined; }
    let cancelled = false;
    getDocs(collection(db, 'users')).then((snap) => {
      if (cancelled) return;
      const schoolId = clean(profile.schoolId || profile.primarySchoolId || 'SCH-001').toUpperCase();
      const currentUid = uid;
      const rows = snap.docs.map((item) => ({ id: item.id, ...item.data() }))
        .filter((row) => String(row.role || '').toLowerCase() === 'admin' && String(row.status || 'active').toLowerCase() === 'active')
        .filter((row) => !currentUid || String(row.uid || row.id) !== currentUid)
        .filter((row) => {
          const ids = Array.isArray(row.schoolIds) ? row.schoolIds.map((value) => String(value).toUpperCase()) : [];
          return !ids.length || ids.includes(schoolId) || String(row.primarySchoolId || '').toUpperCase() === schoolId;
        })
        .map((row) => ({ uid: String(row.uid || row.id), name: clean(row.displayName || row.name || 'Admin'), email: clean(row.email), designation: clean(row.designation || 'Admin') }))
        .sort((a, b) => a.name.localeCompare(b.name));
      setAdminRecipients(rows);
    }).catch(() => { if (!cancelled) setAdminRecipients([]); });
    return () => { cancelled = true; };
  }, [db, privileged, uid, profile.schoolId, profile.primarySchoolId, session?.demo]);

  useEffect(() => {
    if (!db || !uid || session?.demo) return undefined;
    const sources = {};
    const unsubs = [];
    const attach = (key, request) => unsubs.push(onSnapshot(request, (snap) => {
      sources[key] = snap.docs.map((row) => ({ id: row.id, ...row.data(), createdAtText: row.data()?.createdAt?.toDate?.()?.toISOString?.() || row.data()?.createdAtText || '' }));
      setMessages(mergeSources(sources));
    }, (error) => setNotice(`Error: ${String(error?.message || error)}`)));
    if (privileged) attach('all', collection(db, 'schoolMessages'));
    else {
      attach('sent', query(collection(db, 'schoolMessages'), where('senderUid', '==', uid)));
      attach('uid', query(collection(db, 'schoolMessages'), where('recipientUid', '==', uid)));
      attach('role', query(collection(db, 'schoolMessages'), where('recipientRole', '==', role)));
      if (role === 'parent' && accountNo) attach('account', query(collection(db, 'schoolMessages'), where('recipientAccountNo', '==', accountNo)));
      if (role === 'teacher' && teacherId) attach('teacher', query(collection(db, 'schoolMessages'), where('recipientTeacherId', '==', teacherId)));
    }
    return () => unsubs.forEach((unsub) => { try { unsub(); } catch {} });
  }, [uid, role, accountNo, teacherId, privileged, session?.demo]);

  const isRecipient = (row) => row.recipientUid === uid || row.recipientRole === role || row.recipientRole === 'all'
    || (role === 'parent' && accountNo && clean(row.recipientAccountNo).toUpperCase() === accountNo)
    || (role === 'teacher' && teacherId && clean(row.recipientTeacherId).toUpperCase() === teacherId);
  const now = Date.now();
  const folderRows = useMemo(() => messages.filter((row) => {
    const status = clean(row.status || 'sent').toLowerCase();
    const sentByMe = row.senderUid === uid;
    const incoming = isRecipient(row) && !sentByMe && (status === 'sent' || (status === 'scheduled' && (!row.scheduledAt || new Date(row.scheduledAt).getTime() <= now)));
    if (folder === 'inbox') return incoming && !(row.archivedBy || []).includes(uid);
    if (folder === 'sent') return sentByMe && status === 'sent';
    if (folder === 'drafts') return sentByMe && status === 'draft';
    if (folder === 'unread') return incoming && !(row.readBy || []).includes(uid);
    if (folder === 'archived') return (row.archivedBy || []).includes(uid);
    if (folder === 'starred') return (row.starredBy || []).includes(uid);
    if (folder === 'scheduled') return sentByMe && status === 'scheduled';
    if (folder === 'failed') return sentByMe && status === 'failed';
    return true;
  }).filter((row) => {
    const needle = searchText.trim().toLowerCase();
    if (!needle) return true;
    return [row.subject, row.body, row.senderName, row.senderEmail, row.recipientRole, row.recipientAccountNo, row.recipientTeacherId].some((value) => clean(value).toLowerCase().includes(needle));
  }), [messages, folder, searchText, uid, role, accountNo, teacherId]);

  const counts = Object.fromEntries(folderList.map(([key]) => [key, messages.filter((row) => {
    const status = clean(row.status || 'sent').toLowerCase();
    const sentByMe = row.senderUid === uid;
    const incoming = isRecipient(row) && !sentByMe && (status === 'sent' || (status === 'scheduled' && (!row.scheduledAt || new Date(row.scheduledAt).getTime() <= now)));
    if (key === 'inbox') return incoming && !(row.archivedBy || []).includes(uid);
    if (key === 'sent') return sentByMe && status === 'sent';
    if (key === 'drafts') return sentByMe && status === 'draft';
    if (key === 'unread') return incoming && !(row.readBy || []).includes(uid);
    if (key === 'archived') return (row.archivedBy || []).includes(uid);
    if (key === 'starred') return (row.starredBy || []).includes(uid);
    if (key === 'scheduled') return sentByMe && status === 'scheduled';
    if (key === 'failed') return sentByMe && status === 'failed';
    return false;
  }).length]));

  useEffect(() => {
    const open = Boolean(composeOpen || selected);
    document.body.classList.toggle('school-message-modal-open', open);
    return () => document.body.classList.remove('school-message-modal-open');
  }, [composeOpen, selected]);
  const resetComposer = () => setForm({ recipientRole: privileged ? 'parent' : 'owner', recipientUid: '', recipientAccountNo: '', recipientTeacherId: '', subject: '', body: '', status: 'sent', scheduledAt: '' });
  const startReply = (row) => {
    const targetRole = ['owner', 'admin', 'teacher', 'parent'].includes(clean(row?.senderRole).toLowerCase()) ? clean(row.senderRole).toLowerCase() : 'owner';
    setForm({
      recipientRole: targetRole,
      recipientUid: clean(row?.senderUid),
      recipientAccountNo: '',
      recipientTeacherId: '',
      subject: `Re: ${clean(row?.subject || 'School Message')}`.slice(0, 160),
      body: '',
      status: 'sent',
      scheduledAt: ''
    });
    setSelected(null);
    setComposeOpen(true);
  };
  const saveMessage = async (statusOverride = '') => {
    if (!db || session?.demo) return setNotice('Preview mode: message was not saved.');
    const status = statusOverride || form.status || 'sent';
    if (!clean(form.subject) || !clean(form.body)) return setNotice('Subject and message are required.');
    if (!privileged && !['owner', 'admin'].includes(form.recipientRole)) return setNotice('Parents and Teachers can send messages only to Owner or Admin.');
    setBusy(true); setNotice('');
    try {
      await addDoc(collection(db, 'schoolMessages'), {
        recordType: 'schoolMessage', sessionId: clean(profile.sessionId || profile.academicSessionId || ''),
        senderUid: uid, senderRole: role, senderName: clean(profile.displayName || profile.name || role), senderEmail: clean(profile.email),
        recipientRole: clean(form.recipientUid || form.recipientAccountNo || form.recipientTeacherId) ? 'specific' : clean(form.recipientRole).toLowerCase(),
        recipientChannelRole: clean(form.recipientRole).toLowerCase(), recipientUid: clean(form.recipientUid),
        recipientAccountNo: clean(form.recipientAccountNo).toUpperCase(), recipientTeacherId: clean(form.recipientTeacherId).toUpperCase(),
        subject: clean(form.subject).slice(0, 160), body: clean(form.body).slice(0, 6000),
        status, scheduledAt: status === 'scheduled' ? clean(form.scheduledAt) : '',
        readBy: [uid], starredBy: [], archivedBy: [], createdAtText: new Date().toISOString(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      setNotice(status === 'draft' ? 'Draft saved.' : status === 'scheduled' ? 'Message scheduled.' : 'Message sent.');
      resetComposer(); setComposeOpen(false); setFolder(status === 'draft' ? 'drafts' : status === 'scheduled' ? 'scheduled' : 'sent');
    } catch (error) { setNotice(`Error: ${String(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const openMessage = async (row) => {
    setSelected(row);
    if (db && uid && isRecipient(row) && !(row.readBy || []).includes(uid)) await updateDoc(doc(db, 'schoolMessages', row.id), { readBy: arrayUnion(uid), updatedAt: serverTimestamp() }).catch(() => undefined);
  };
  const toggleState = async (row, field) => {
    if (!db || !uid) return;
    const active = (row[field] || []).includes(uid);
    await updateDoc(doc(db, 'schoolMessages', row.id), { [field]: active ? arrayRemove(uid) : arrayUnion(uid), updatedAt: serverTimestamp() }).catch((error) => setNotice(`Error: ${String(error?.message || error)}`));
  };
  const remove = async (row) => {
    if (!privileged || !db || !window.confirm('Delete this message permanently?')) return;
    await deleteDoc(doc(db, 'schoolMessages', row.id)).catch((error) => setNotice(`Error: ${String(error?.message || error)}`));
    setSelected(null);
  };

  const composeView = composeOpen ? h('div', { className: 'school-message-portal-backdrop', role: 'presentation' },
    h('section', { className: 'panel school-message-compose' },
      h('div', { className: 'panel-heading' }, h('div', null, h('span', null, 'COMPOSE'), h('h2', null, 'New School Message')), h('button', { type: 'button', onClick: () => setComposeOpen(false) }, h(X, null))),
      h('div', { className: 'form-grid' },
        h('label', null, 'Recipient Channel', h('select', { value: form.recipientRole, onChange: (event) => setForm({ ...form, recipientRole: event.target.value, recipientUid: '', recipientAccountNo: '', recipientTeacherId: '' }) }, (privileged ? ['owner','admin','teacher','parent','all'] : ['owner','admin']).map((item) => h('option', { key: item, value: item }, item.toUpperCase())))),
        privileged && form.recipientRole === 'admin' ? h('label', null, 'Specific Admin (optional)', h('select', { value: adminRecipients.some((admin) => admin.uid === form.recipientUid) ? form.recipientUid : '', onChange: (event) => setForm({ ...form, recipientUid: event.target.value }) }, h('option', { value: '' }, 'All Admins'), adminRecipients.map((admin) => h('option', { key: admin.uid, value: admin.uid }, `${admin.name}${admin.designation ? ` · ${admin.designation}` : ''}${admin.email ? ` · ${admin.email}` : ''}`)))) : null,
        privileged && form.recipientRole === 'admin' ? h('label', null, 'Admin Firebase UID (optional)', h('input', { value: adminRecipients.some((admin) => admin.uid === form.recipientUid) ? '' : form.recipientUid, onChange: (event) => setForm({ ...form, recipientUid: event.target.value.trim() }), placeholder: 'Paste Admin UID for direct message' })) : null,
        privileged && form.recipientRole === 'parent' ? h('label', null, 'Specific Parent AC (optional)', h('input', { value: form.recipientAccountNo, onChange: (event) => setForm({ ...form, recipientAccountNo: event.target.value.toUpperCase(), recipientUid: '' }), placeholder: 'AC1' })) : null,
        privileged && form.recipientRole === 'teacher' ? h('label', null, 'Specific Teacher ID (optional)', h('input', { value: form.recipientTeacherId, onChange: (event) => setForm({ ...form, recipientTeacherId: event.target.value.toUpperCase(), recipientUid: '' }), placeholder: 'TCH1' })) : null,
        h('label', { className: 'full-field' }, 'Subject', h('input', { value: form.subject, onChange: (event) => setForm({ ...form, subject: event.target.value }), maxLength: 160 })),
        h('label', { className: 'full-field' }, 'Message', h('textarea', { value: form.body, onChange: (event) => setForm({ ...form, body: event.target.value }), rows: 7, maxLength: 6000 })),
        h('label', null, 'Delivery', h('select', { value: form.status, onChange: (event) => setForm({ ...form, status: event.target.value }) }, h('option', { value: 'sent' }, 'Send Now'), h('option', { value: 'draft' }, 'Save Draft'), h('option', { value: 'scheduled' }, 'Schedule'))),
        form.status === 'scheduled' ? h('label', null, 'Schedule Date & Time', h('input', { type: 'datetime-local', value: form.scheduledAt, onChange: (event) => setForm({ ...form, scheduledAt: event.target.value }) })) : null
      ),
      h('div', { className: 'row-actions' }, h('button', { type: 'button', className: 'secondary-button', disabled: busy, onClick: () => void saveMessage('draft') }, h(Save, { size: 16 }), ' Save Draft'), h('button', { type: 'button', className: 'primary-button', disabled: busy, onClick: () => void saveMessage() }, h(Send, { size: 16 }), busy ? ' Saving…' : form.status === 'scheduled' ? ' Schedule' : ' Send'))
    )
  ) : null;

  const readerView = selected ? h('div', { className: 'school-message-portal-backdrop', role: 'presentation' },
    h('section', { className: 'panel school-message-reader' },
      h('div', { className: 'panel-heading' }, h('div', null, h('span', null, `${clean(selected.senderRole).toUpperCase()} MESSAGE`), h('h2', null, selected.subject || 'No subject')), h('button', { type: 'button', onClick: () => setSelected(null) }, h(X, null))),
      h('div', { className: 'school-message-meta' }, h('strong', null, selected.senderName || selected.senderEmail || 'School'), h('span', null, formatDate(selected.createdAt || selected.createdAtText)), h('em', null, `To: ${selected.recipientAccountNo || selected.recipientTeacherId || selected.recipientRole || 'Channel'}`)),
      h('div', { className: 'school-message-body' }, selected.body || '—'),
      h('div', { className: 'row-actions' }, h('button', { type: 'button', className: 'primary-button', onClick: () => startReply(selected) }, h(Send, { size: 16 }), ' Reply'), h('button', { type: 'button', className: 'secondary-button', onClick: () => void toggleState(selected, 'starredBy') }, h(Star, { size: 16 }), ' Star'), h('button', { type: 'button', className: 'secondary-button', onClick: () => void toggleState(selected, 'archivedBy') }, h(Archive, { size: 16 }), ' Archive'), privileged ? h('button', { type: 'button', className: 'danger-button', onClick: () => void remove(selected) }, h(Trash2, { size: 16 }), ' Delete') : null)
    )
  ) : null;

  return h('div', { className: 'school-messaging-page' },
    h('section', { className: 'panel school-message-header' },
      h('div', null, h('span', { className: 'section-label' }, 'SCHOOL MESSAGING DASHBOARD'), h('h1', null, 'Messages, Notices & Role Channels'), h('p', null, 'Session-wise internal messaging for Owner, Admins, Teachers and Parents.')),
      h('button', { type: 'button', className: 'primary-button', onClick: () => setComposeOpen(true) }, h(MessageCircle, { size: 18 }), ' New Message')
    ),
    notice ? h('div', { className: notice.startsWith('Error:') ? 'error-message' : 'info-message' }, notice) : null,
    h('div', { className: 'school-message-layout' },
      h('aside', { className: 'panel school-message-folders' }, folderList.map(([key, label, Icon]) => h('button', { key, type: 'button', className: folder === key ? 'active' : '', onClick: () => setFolder(key) }, h(Icon, { size: 17 }), h('span', null, label), h('em', null, counts[key] || 0)))),
      h('section', { className: 'panel school-message-list-panel' },
        h('div', { className: 'school-message-toolbar' }, h('label', null, h(Search, { size: 17 }), h('input', { value: searchText, onChange: (event) => setSearchText(event.target.value), placeholder: 'Search subject, sender or message…' })), h('button', { type: 'button', className: 'secondary-button', onClick: () => window.location.reload() }, h(RefreshCw, { size: 16 }), ' Refresh')),
        folderRows.length ? h('div', { className: 'school-message-list' }, folderRows.map((row) => h('article', { key: row.id, className: (row.readBy || []).includes(uid) ? '' : 'unread' },
          h('button', { type: 'button', className: 'school-message-open', onClick: () => void openMessage(row) },
            h('div', { className: 'school-message-avatar' }, clean(row.senderName || row.senderRole || 'M').slice(0, 2).toUpperCase()),
            h('div', null, h('strong', null, row.subject || 'No subject'), h('span', null, row.senderName || row.senderRole || 'School'), h('p', null, clean(row.body).slice(0, 150))),
            h('time', null, formatDate(row.createdAt || row.createdAtText))
          ),
          h('div', { className: 'school-message-inline-actions' }, h('button', { type: 'button', title: 'Star', onClick: () => void toggleState(row, 'starredBy') }, h(Star, { size: 16, fill: (row.starredBy || []).includes(uid) ? 'currentColor' : 'none' })), h('button', { type: 'button', title: 'Archive', onClick: () => void toggleState(row, 'archivedBy') }, h(Archive, { size: 16 })))
        ))) : h('div', { className: 'empty-row' }, `No ${folder} messages.`)
      )
    ),
    composeView ? h(BodyPortal, { children: composeView }) : null,
    readerView ? h(BodyPortal, { children: readerView }) : null
  );
}

import { createElement as h, useEffect, useMemo, useState } from 'react';
import { BadgeDollarSign, CheckCircle2, Clock, Image, RefreshCw, Search, ShieldCheck, Upload, WalletCards, X } from 'lucide-react';
import { addDoc, collection, doc, getDoc, onSnapshot, query, runTransaction, serverTimestamp, setDoc, updateDoc, where } from './schoolFirestore.js?v=V45-FIREBASE-DEEP-FIX';
import { db } from './firebase.js?v=V45-FIREBASE-DEEP-FIX';

const clean = (value) => String(value ?? '').trim();
const num = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const money = (value) => `PKR ${num(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const ledgerId = (sessionId, accountNo) => `${clean(sessionId).replace(/[^A-Za-z0-9_-]/g, '_')}__${clean(accountNo).toUpperCase().replace(/[^A-Z0-9_-]/g, '_')}`;
const statusFor = (total, totalPaid, discount, balance) => num(total) <= 0 ? 'clear' : num(balance) <= 0 ? 'paid' : num(totalPaid) <= 0 && num(discount) <= 0 ? 'unpaid' : 'partial';
const formatDate = (value) => { try { return (value?.toDate ? value.toDate() : new Date(value || Date.now())).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return '—'; } };
const fileToDataUrl = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.onerror = reject; reader.readAsDataURL(file); });
async function compressReceipt(file) {
  if (!file || !String(file.type || '').startsWith('image/')) throw new Error('Select a JPG, PNG or WEBP receipt image.');
  const source = await fileToDataUrl(file);
  const image = await new Promise((resolve, reject) => { const item = new window.Image(); item.onload = () => resolve(item); item.onerror = reject; item.src = source; });
  let scale = Math.min(1, 1100 / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
  let quality = 0.82;
  let result = '';
  for (let attempt = 0; attempt < 18; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0, canvas.width, canvas.height);
    result = canvas.toDataURL('image/jpeg', quality);
    const bytes = Math.floor(((result.split(',')[1] || '').length * 3) / 4);
    if (bytes <= 430 * 1024) return result;
    if (quality > 0.48) quality -= 0.08; else { scale *= 0.82; quality = 0.78; }
  }
  throw new Error('Receipt image could not be reduced below 430 KB. Crop the image and try again.');
}
function recalculateMonths(sourceMonths, selectedKey, amount, requestRow, openingBalance = 0) {
  const months = JSON.parse(JSON.stringify(sourceMonths || {}));
  if (!months[selectedKey]) months[selectedKey] = { monthKey: selectedKey, monthLabel: selectedKey };
  months[selectedKey].otherPaid = num(months[selectedKey].otherPaid) + num(amount);
  months[selectedKey].paymentMethod = 'JazzCash'; months[selectedKey].paymentDate = clean(requestRow.paymentDate);
  months[selectedKey].transactionId = clean(requestRow.transactionId); months[selectedKey].receiptVerified = true;
  months[selectedKey].jazzCashPayments = [...(Array.isArray(months[selectedKey].jazzCashPayments) ? months[selectedKey].jazzCashPayments : []), { requestId: requestRow.id, amount: num(amount), transactionId: clean(requestRow.transactionId), senderPhone: clean(requestRow.senderPhone), paymentDate: clean(requestRow.paymentDate), verifiedAtText: new Date().toISOString() }].slice(-30);
  let carry = num(openingBalance);
  Object.keys(months).sort().forEach((key) => {
    const row = months[key] || {};
    row.previousDue = carry;
    const charges = ['tuitionFee','academyFee','testFund','fridayFund','books','generatorFund','uniform','transport','canteen','shop','other'].reduce((sum, field) => sum + num(row[field]), 0);
    row.total = num(row.previousDue) + charges;
    row.totalPaid = ['previousPaid','tuitionFeePaid','academyFeePaid','testFundPaid','fridayFundPaid','booksPaid','generatorFundPaid','uniformPaid','transportPaid','canteenPaid','shopPaid','otherPaid'].reduce((sum, field) => sum + num(row[field]), 0);
    row.balance = row.total - row.totalPaid - num(row.discount);
    row.status = statusFor(row.total, row.totalPaid, row.discount, row.balance);
    months[key] = row; carry = row.balance;
  });
  return { months, closingBalance: carry };
}

export function ParentJazzCashSubmission({ session, accountNo, sessionId, sessionName }) {
  const uid = clean(session?.firebaseUser?.uid || session?.profile?.uid || session?.profile?.id);
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ monthKey: new Date().toISOString().slice(0, 7), amount: '', transactionId: '', senderPhone: '', paymentDate: new Date().toISOString().slice(0, 10), note: '' });
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!db || !uid || session?.demo) return undefined;
    return onSnapshot(query(collection(db, 'feePaymentRequests'), where('parentUid', '==', uid)), (snap) => setRows(snap.docs.map((row) => ({ id: row.id, ...row.data() })).sort((a,b) => clean(b.createdAtText).localeCompare(clean(a.createdAtText)))), (error) => setNotice(`Error: ${String(error?.message || error)}`));
  }, [uid, session?.demo]);
  const upload = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    setBusy(true); setNotice('');
    try { setReceiptDataUrl(await compressReceipt(file)); setNotice('Receipt image is ready.'); }
    catch (error) { setNotice(`Error: ${String(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    if (!db || session?.demo) return setNotice('Preview mode: request was not submitted.');
    if (!uid || !clean(accountNo)) return setNotice('Parent UID or AC link is missing.');
    if (num(form.amount) <= 0 || !clean(form.transactionId) || !clean(form.senderPhone) || !receiptDataUrl) return setNotice('Amount, JazzCash transaction ID, sender phone and receipt image are required.');
    setBusy(true); setNotice('');
    try {
      const requestRef = await addDoc(collection(db, 'feePaymentRequests'), {
        recordType: 'jazzCashFeeRequest', parentUid: uid, parentName: clean(session?.profile?.displayName || session?.profile?.name || 'Parent'),
        parentEmail: clean(session?.profile?.email), accountNo: clean(accountNo).toUpperCase(), sessionId: clean(sessionId), sessionName: clean(sessionName),
        monthKey: clean(form.monthKey), amount: num(form.amount), transactionId: clean(form.transactionId).toUpperCase(), senderPhone: clean(form.senderPhone), paymentDate: clean(form.paymentDate),
        note: clean(form.note).slice(0, 500), receiptDataUrl, status: 'pending', createdAtText: new Date().toISOString(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      const messageBase = {
        recordType: 'schoolMessage', sessionId: clean(sessionId), senderUid: uid, senderRole: 'parent',
        senderName: clean(session?.profile?.displayName || session?.profile?.name || accountNo), senderEmail: clean(session?.profile?.email),
        recipientUid: '', recipientAccountNo: '', recipientTeacherId: '', recipientChannelRole: '',
        subject: `JazzCash Fee Receipt · ${clean(accountNo).toUpperCase()} · ${clean(form.monthKey)}`,
        body: `Parent ${clean(session?.profile?.displayName || accountNo)} submitted ${money(form.amount)} for ${clean(form.monthKey)}. Transaction ID: ${clean(form.transactionId).toUpperCase()}. Open JazzCash Fee Verification and review request ${requestRef.id}.`,
        status: 'sent', feeRequestId: requestRef.id, readBy: [uid], starredBy: [], archivedBy: [], createdAtText: new Date().toISOString(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      };
      await Promise.all([
        addDoc(collection(db, 'schoolMessages'), { ...messageBase, recipientRole: 'owner', recipientChannelRole: 'owner' }),
        addDoc(collection(db, 'schoolMessages'), { ...messageBase, recipientRole: 'admin', recipientChannelRole: 'admin' }),
      ]).catch(() => undefined);
      setForm({ monthKey: new Date().toISOString().slice(0, 7), amount: '', transactionId: '', senderPhone: '', paymentDate: new Date().toISOString().slice(0, 10), note: '' });
      setReceiptDataUrl(''); setNotice('JazzCash receipt sent to Owner/Admin for verification. Fee will be added only after approval.');
    } catch (error) { setNotice(`Error: ${String(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  return h('section', { className: 'panel jazzcash-parent-panel role-wide-card' },
    h('div', { className: 'panel-heading' }, h('div', null, h('span', { className: 'section-label' }, 'JAZZCASH FEE PAYMENT'), h('h2', null, 'Send Receipt for Verification'), h('p', null, 'Upload the receipt. Owner/Admin verifies it before adding payment to the fee ledger.')), h(WalletCards, { size: 28 })),
    h('div', { className: 'form-grid' },
      h('label', null, 'Fee Month', h('input', { type: 'month', value: form.monthKey, onChange: (event) => setForm({ ...form, monthKey: event.target.value }) })),
      h('label', null, 'Amount (PKR)', h('input', { type: 'number', min: '1', value: form.amount, onChange: (event) => setForm({ ...form, amount: event.target.value }) })),
      h('label', null, 'JazzCash Transaction ID', h('input', { value: form.transactionId, onChange: (event) => setForm({ ...form, transactionId: event.target.value }), placeholder: 'Transaction / TID' })),
      h('label', null, 'Sender Mobile Number', h('input', { value: form.senderPhone, onChange: (event) => setForm({ ...form, senderPhone: event.target.value }), placeholder: '03XXXXXXXXX' })),
      h('label', null, 'Payment Date', h('input', { type: 'date', value: form.paymentDate, onChange: (event) => setForm({ ...form, paymentDate: event.target.value }) })),
      h('label', { className: 'full-field' }, 'Remarks (optional)', h('input', { value: form.note, onChange: (event) => setForm({ ...form, note: event.target.value }) })),
      h('label', { className: 'full-field jazzcash-upload' }, h(Upload, { size: 22 }), 'Upload JazzCash Receipt', h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onChange: (event) => void upload(event) }))
    ),
    receiptDataUrl ? h('img', { className: 'jazzcash-receipt-preview', src: receiptDataUrl, alt: 'JazzCash receipt preview' }) : null,
    notice ? h('div', { className: notice.startsWith('Error:') ? 'error-message' : 'info-message' }, notice) : null,
    h('button', { type: 'button', className: 'primary-button', disabled: busy, onClick: () => void submit() }, h(ShieldCheck, { size: 17 }), busy ? ' Submitting…' : ' Submit Receipt for Verification'),
    rows.length ? h('div', { className: 'jazzcash-request-history' }, rows.slice(0, 8).map((row) => h('article', { key: row.id }, h('div', null, h('strong', null, `${row.monthKey} · ${money(row.amount)}`), h('span', null, `TID: ${row.transactionId}`)), h('em', { className: `status-pill ${row.status}` }, row.status), h('small', null, row.status === 'rejected' ? row.rejectionReason || 'Rejected' : formatDate(row.createdAt || row.createdAtText))))) : null
  );
}

export function FeeVerificationCenter({ session }) {
  const role = clean(session?.profile?.role).toLowerCase();
  const canManage = role === 'owner' || session?.profile?.permissions?.all === true || session?.profile?.permissions?.['feeVerification.manage'] === true || session?.profile?.permissions?.['academic.fees.manage'] === true;
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState('pending');
  const [searchText, setSearchText] = useState('');
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!db || session?.demo || !canManage) return undefined;
    return onSnapshot(collection(db, 'feePaymentRequests'), (snap) => setRows(snap.docs.map((row) => ({ id: row.id, ...row.data() })).sort((a,b) => clean(b.createdAtText).localeCompare(clean(a.createdAtText)))), (error) => setNotice(`Error: ${String(error?.message || error)}`));
  }, [session?.demo, canManage]);
  const visible = useMemo(() => rows.filter((row) => filter === 'all' || clean(row.status) === filter).filter((row) => {
    const needle = searchText.trim().toLowerCase(); if (!needle) return true;
    return [row.accountNo,row.parentName,row.transactionId,row.senderPhone,row.monthKey].some((value) => clean(value).toLowerCase().includes(needle));
  }), [rows, filter, searchText]);
  const approve = async (row) => {
    if (!canManage || !db) return;
    setBusy(true); setNotice('');
    try {
      let updatedLedger = null;
      await runTransaction(db, async (transaction) => {
        const requestRef = doc(db, 'feePaymentRequests', row.id);
        const fresh = await transaction.get(requestRef);
        if (!fresh.exists() || clean(fresh.data()?.status) !== 'pending') throw new Error('This request is no longer pending.');
        const ledgerRef = doc(db, 'feeLedgers', ledgerId(row.sessionId, row.accountNo));
        const ledgerSnap = await transaction.get(ledgerRef);
        if (!ledgerSnap.exists()) throw new Error(`Fee ledger for ${row.accountNo} and ${row.sessionName || row.sessionId} was not found.`);
        const ledger = { id: ledgerSnap.id, ...ledgerSnap.data() };
        const recalculated = recalculateMonths(ledger.months || {}, row.monthKey, row.amount, row, ledger.openingBalance);
        updatedLedger = { ...ledger, months: recalculated.months, closingBalance: recalculated.closingBalance, lastPaymentMethod: 'JazzCash', lastPaymentDate: row.paymentDate, lastTransactionId: row.transactionId, updatedAtText: new Date().toISOString() };
        transaction.set(ledgerRef, { ...updatedLedger, updatedAt: serverTimestamp() }, { merge: true });
        transaction.update(requestRef, { status: 'approved', verifiedByUid: clean(session?.firebaseUser?.uid || session?.profile?.uid), verifiedByName: clean(session?.profile?.displayName || session?.profile?.email || role), verifiedAt: serverTimestamp(), verifiedAtText: new Date().toISOString(), updatedAt: serverTimestamp() });
      });
      if (row.parentUid && updatedLedger) await setDoc(doc(db, 'parentDashboardSnapshots', row.parentUid), { ledger: updatedLedger, syncedAtText: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
      if (row.parentUid) await addDoc(collection(db, 'schoolMessages'), {
        recordType: 'schoolMessage', sessionId: clean(row.sessionId), senderUid: clean(session?.firebaseUser?.uid || session?.profile?.uid), senderRole: role,
        senderName: clean(session?.profile?.displayName || session?.profile?.email || role), senderEmail: clean(session?.profile?.email),
        recipientRole: 'specific', recipientChannelRole: 'parent', recipientUid: row.parentUid, recipientAccountNo: clean(row.accountNo).toUpperCase(), recipientTeacherId: '',
        subject: `JazzCash Payment Approved · ${row.accountNo} · ${row.monthKey}`,
        body: `${money(row.amount)} has been verified and added to the fee ledger. Transaction ID: ${row.transactionId}.`,
        status: 'sent', feeRequestId: row.id, readBy: [clean(session?.firebaseUser?.uid || session?.profile?.uid)], starredBy: [], archivedBy: [], createdAtText: new Date().toISOString(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      setNotice(`${row.accountNo} ${row.monthKey} JazzCash payment verified and added to the fee ledger.`); setSelected(null);
    } catch (error) { setNotice(`Error: ${String(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const reject = async (row) => {
    if (!canManage || !db) return;
    const reason = window.prompt('Reason for rejection:', 'Receipt or transaction details could not be verified.');
    if (reason === null) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'feePaymentRequests', row.id), { status: 'rejected', rejectionReason: clean(reason), verifiedByUid: clean(session?.firebaseUser?.uid || session?.profile?.uid), verifiedAt: serverTimestamp(), verifiedAtText: new Date().toISOString(), updatedAt: serverTimestamp() });
      if (row.parentUid) await addDoc(collection(db, 'schoolMessages'), {
        recordType: 'schoolMessage', sessionId: clean(row.sessionId), senderUid: clean(session?.firebaseUser?.uid || session?.profile?.uid), senderRole: role,
        senderName: clean(session?.profile?.displayName || session?.profile?.email || role), senderEmail: clean(session?.profile?.email),
        recipientRole: 'specific', recipientChannelRole: 'parent', recipientUid: row.parentUid, recipientAccountNo: clean(row.accountNo).toUpperCase(), recipientTeacherId: '',
        subject: `JazzCash Payment Rejected · ${row.accountNo} · ${row.monthKey}`,
        body: `${money(row.amount)} was not added to the fee ledger. Reason: ${clean(reason)}`,
        status: 'sent', feeRequestId: row.id, readBy: [clean(session?.firebaseUser?.uid || session?.profile?.uid)], starredBy: [], archivedBy: [], createdAtText: new Date().toISOString(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      setSelected(null); setNotice('Request rejected. Parent can see the reason.');
    }
    catch (error) { setNotice(`Error: ${String(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  if (!canManage) return h('section', { className: 'panel' }, h('h2', null, 'Fee Verification Access Required'), h('p', null, 'Owner must enable Fee Verification permission for this Admin.'));
  return h('div', { className: 'fee-verification-page' },
    h('section', { className: 'panel school-message-header' }, h('div', null, h('span', { className: 'section-label' }, 'OWNER / ADMIN VERIFICATION'), h('h1', null, 'JazzCash Fee Receipt Verification'), h('p', null, 'Verify the receipt and transaction before adding payment to the Parent Fee Ledger.')), h(BadgeDollarSign, { size: 34 })),
    notice ? h('div', { className: notice.startsWith('Error:') ? 'error-message' : 'info-message' }, notice) : null,
    h('section', { className: 'panel fee-verification-toolbar' }, h('label', null, h(Search, { size: 17 }), h('input', { value: searchText, onChange: (event) => setSearchText(event.target.value), placeholder: 'Search AC, Parent, TID, phone or month…' })), h('select', { value: filter, onChange: (event) => setFilter(event.target.value) }, ['pending','approved','rejected','all'].map((item) => h('option', { key: item, value: item }, item.toUpperCase()))), h('button', { type: 'button', className: 'secondary-button', onClick: () => window.location.reload() }, h(RefreshCw, { size: 16 }), ' Refresh')),
    h('section', { className: 'panel' }, visible.length ? h('div', { className: 'fee-verification-grid' }, visible.map((row) => h('article', { key: row.id },
      row.receiptDataUrl ? h('img', { src: row.receiptDataUrl, alt: 'JazzCash receipt' }) : h('div', { className: 'fee-no-receipt' }, h(Image, null), 'No receipt'),
      h('div', null, h('span', null, `${row.accountNo} · ${row.monthKey}`), h('h3', null, money(row.amount)), h('p', null, row.parentName || row.parentEmail || 'Parent'), h('small', null, `TID ${row.transactionId} · ${row.senderPhone}`)),
      h('em', { className: `status-pill ${row.status}` }, row.status),
      h('button', { type: 'button', className: 'secondary-button', onClick: () => setSelected(row) }, 'Review')
    ))) : h('div', { className: 'empty-row' }, 'No JazzCash fee requests found.')),
    selected ? h('section', { className: 'panel fee-verification-review' },
      h('div', { className: 'panel-heading' }, h('div', null, h('span', null, 'VERIFY REQUEST'), h('h2', null, `${selected.accountNo} · ${money(selected.amount)}`)), h('button', { type: 'button', onClick: () => setSelected(null) }, h(X, null))),
      selected.receiptDataUrl ? h('img', { src: selected.receiptDataUrl, alt: 'Receipt full preview' }) : null,
      h('div', { className: 'role-detail-grid' }, h('div', null, h('span', null, 'Parent'), h('strong', null, selected.parentName || '—')), h('div', null, h('span', null, 'Month'), h('strong', null, selected.monthKey)), h('div', null, h('span', null, 'Transaction ID'), h('strong', null, selected.transactionId)), h('div', null, h('span', null, 'Sender Phone'), h('strong', null, selected.senderPhone)), h('div', null, h('span', null, 'Payment Date'), h('strong', null, selected.paymentDate)), h('div', null, h('span', null, 'Status'), h('strong', null, selected.status))),
      selected.note ? h('p', null, selected.note) : null,
      selected.status === 'pending' ? h('div', { className: 'row-actions' }, h('button', { type: 'button', className: 'danger-button', disabled: busy, onClick: () => void reject(selected) }, h(X, { size: 16 }), ' Reject'), h('button', { type: 'button', className: 'primary-button', disabled: busy, onClick: () => void approve(selected) }, h(CheckCircle2, { size: 17 }), busy ? ' Verifying…' : ' Verify & Add Fee')) : null
    ) : null
  );
}

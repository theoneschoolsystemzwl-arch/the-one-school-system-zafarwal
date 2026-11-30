// AUG-01.4.6.9-PARENT-SHOP-PICKUP-LINK-FIX
import { createElement as h, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, runTransaction, serverTimestamp, setDoc, updateDoc, where } from './schoolFirestore.js?v=V45-FIREBASE-DEEP-FIX';
import { BookOpen, CheckCircle2, ChevronRight, Clock, Image, Package, Plus, Save, Search, ShoppingBag, Trash2, Upload, Utensils, WalletCards, X } from 'lucide-react';
import { db } from './firebase.js?v=V45-FIREBASE-DEEP-FIX';

const SHOP_SETTINGS_ID = 'SHOP_SETTINGS';
const clean = (value) => String(value ?? '').trim();
const num = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const money = (value) => `PKR ${num(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const roleOf = (session) => clean(session?.profile?.role).toLowerCase();
const uidOf = (session) => clean(session?.firebaseUser?.uid || session?.profile?.uid || session?.profile?.id);
const canManageShop = (session) => roleOf(session) === 'owner' || session?.profile?.permissions?.all === true || session?.profile?.permissions?.['shop.manage'] === true;
const currentPakistanMonth = () => {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${map.year}-${map.month}`;
  } catch { return new Date().toISOString().slice(0, 7); }
};
const orderNumber = () => `SHOP-${new Date().toISOString().slice(2,10).replace(/-/g,'')}-${String(Date.now()).slice(-6)}`;
const statusLabel = (status) => ({
  'payment-review': 'Payment Review', 'account-review': 'Account Review', approved: 'Approved', ready: 'Ready for Pickup', delivered: 'Delivered', rejected: 'Rejected'
}[clean(status)] || clean(status || 'Pending'));
const paymentLabel = (row) => row?.paymentMode === 'wallet' ? `${row.walletProvider || 'Wallet'} Payment` : (row?.buyerRole === 'teacher' ? 'Teacher Pay → Advance' : 'Parent Fee Card → School Shop');

const DEFAULT_SETTINGS = {
  id: SHOP_SETTINGS_ID,
  recordType: 'shopSettings',
  status: 'active',
  shopEnabled: true,
  shopTitle: 'THE ONE SCHOOL SHOP',
  jazzCashNumber: '',
  easypaisaNumber: '',
  accountTitle: 'THE ONE SCHOOL SYSTEM',
  pickupNote: 'Approved orders can be collected from school the same day or next school day.',
  orderCutoff: '12:00',
  allowSchoolAccount: true,
  allowWallet: true,
};

const STARTER_CATEGORIES = [
  ['SHOP_CATEGORY_BOOKS', 'Books & Copies', 'Books, class copies and notebooks', BookOpen],
  ['SHOP_CATEGORY_STATIONERY', 'Stationery & Colours', 'Pencils, colours and different quality options', Package],
  ['SHOP_CATEGORY_BAGS', 'School Bags', 'School bags in standard and premium quality', ShoppingBag],
  ['SHOP_CATEGORY_GEOMETRY', 'Geometry & Accessories', 'Geometry boxes and school accessories', Package],
  ['SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'Burger, naan tikki, pakora, samosa, biscuits and nimko', Utensils],
  ['SHOP_CATEGORY_DRINKS', 'Drinks & Bottles', 'Water bottles and school drinks', Package],
];

const STARTER_PRODUCTS = [
  ['SHOP_PRODUCT_ONE_COPY', 'One Book Copy', 'SHOP_CATEGORY_BOOKS', 'Books & Copies', 'One', 'Standard', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_PLAY_COPY', 'Play Copy', 'SHOP_CATEGORY_BOOKS', 'Books & Copies', 'Play', 'Standard', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_NURSERY_COPY', 'Nursery Copy', 'SHOP_CATEGORY_BOOKS', 'Books & Copies', 'Nursery', 'Standard', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_PENCIL_ECONOMY', 'Pencil', 'SHOP_CATEGORY_STATIONERY', 'Stationery & Colours', 'All Classes', 'Economy', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_PENCIL_PREMIUM', 'Pencil', 'SHOP_CATEGORY_STATIONERY', 'Stationery & Colours', 'All Classes', 'Premium', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_COLOUR_12', 'Colour Pencils 12', 'SHOP_CATEGORY_STATIONERY', 'Stationery & Colours', 'All Classes', 'Standard', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_COLOUR_24', 'Colour Pencils 24', 'SHOP_CATEGORY_STATIONERY', 'Stationery & Colours', 'All Classes', 'Premium', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_BAG_STANDARD', 'School Bag', 'SHOP_CATEGORY_BAGS', 'School Bags', 'All Classes', 'Standard', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_BAG_PREMIUM', 'School Bag', 'SHOP_CATEGORY_BAGS', 'School Bags', 'All Classes', 'Premium', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_GEOMETRY_BASIC', 'Geometry Box', 'SHOP_CATEGORY_GEOMETRY', 'Geometry & Accessories', 'All Classes', 'Basic', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_GEOMETRY_PREMIUM', 'Geometry Box', 'SHOP_CATEGORY_GEOMETRY', 'Geometry & Accessories', 'All Classes', 'Premium', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_BOTTLE', 'Water Bottle', 'SHOP_CATEGORY_DRINKS', 'Drinks & Bottles', 'All Classes', 'Standard', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_BURGER', 'Burger', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Fresh', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_NAAN_TIKKI', 'Naan Tikki', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Fresh', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_PAKORA', 'Pakora Pack', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Fresh', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_SAMOSA', 'Samosa', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Fresh', 0, 0, 'inactive'],
  ['SHOP_PRODUCT_BISCUIT_5', 'Biscuit Pack', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Rs 5 Pack', 5, 50, 'active'],
  ['SHOP_PRODUCT_BISCUIT_10', 'Biscuit Pack', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Rs 10 Pack', 10, 50, 'active'],
  ['SHOP_PRODUCT_BISCUIT_15', 'Biscuit Pack', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Rs 15 Pack', 15, 50, 'active'],
  ['SHOP_PRODUCT_BISCUIT_20', 'Biscuit Pack', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Rs 20 Pack', 20, 50, 'active'],
  ['SHOP_PRODUCT_NIMKO_5', 'Nimko Pack', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Rs 5 Pack', 5, 50, 'active'],
  ['SHOP_PRODUCT_NIMKO_10', 'Nimko Pack', 'SHOP_CATEGORY_CANTEEN', 'Canteen & Snacks', 'All Classes', 'Rs 10 Pack', 10, 50, 'active'],
];


const CANTEEN_CATEGORY_ID = 'SHOP_CATEGORY_CANTEEN';
const CANTEEN_CATEGORY = {
  id: CANTEEN_CATEGORY_ID,
  recordType: 'shopCategory',
  name: 'Canteen & Snacks',
  description: 'Fresh meals, snacks, biscuits, nimko and drinks from the school canteen',
  order: 50,
  status: 'active',
  synthetic: true,
};
const canteenProductId = (id) => `CANTEEN_ITEM__${clean(id).replace(/[^A-Za-z0-9_-]/g, '_')}`;
const canteenSourceId = (productId) => clean(productId).startsWith('CANTEEN_ITEM__') ? clean(productId).slice('CANTEEN_ITEM__'.length) : '';
function normalizeCanteenProduct(row = {}) {
  const sourceId = clean(row.id || row.sourceId);
  const hasManagedStock = row.stock !== undefined && row.stock !== null && clean(row.stock) !== '' && Number.isFinite(Number(row.stock));
  return {
    id: canteenProductId(sourceId),
    sourceCollection: 'canteenItems',
    sourceId,
    recordType: 'shopProduct',
    title: clean(row.name || row.title || 'Canteen Item'),
    categoryId: CANTEEN_CATEGORY_ID,
    categoryName: 'Canteen & Snacks',
    category: 'Canteen & Snacks',
    classGroup: 'All Classes',
    quality: clean(row.category || 'Fresh'),
    price: num(row.price),
    stock: hasManagedStock ? Math.max(0, num(row.stock)) : 999999,
    unlimitedStock: !hasManagedStock,
    status: clean(row.status || 'inactive').toLowerCase(),
    sku: clean(row.sku || `CANTEEN-${sourceId}`),
    description: clean(row.description),
    imageDataUrl: clean(row.imageDataUrl || row.photoDataUrl),
    imageFileName: clean(row.imageFileName),
    updatedAtText: clean(row.updatedAtText || row.updatedDate || row.createdAtText || row.createdDate),
  };
}

function useLiveShop(session, management = false) {
  const [records, setRecords] = useState([]);
  const [canteenRecords, setCanteenRecords] = useState([]);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const uid = uidOf(session);
  useEffect(() => {
    setError('');
    if (!db || session?.demo) {
      try { setRecords(JSON.parse(localStorage.getItem('toss:advancedShop:products') || '[]')); } catch { setRecords([]); }
      try { setCanteenRecords(JSON.parse(localStorage.getItem('toss:canteenItems') || '[]')); } catch { setCanteenRecords([]); }
      try { setOrders(JSON.parse(localStorage.getItem('toss:advancedShop:orders') || '[]')); } catch { setOrders([]); }
      return undefined;
    }
    const productRef = management ? collection(db, 'products') : query(collection(db, 'products'), where('status', '==', 'active'));
    const canteenRef = management ? collection(db, 'canteenItems') : query(collection(db, 'canteenItems'), where('status', '==', 'active'));
    const stopProducts = onSnapshot(productRef, (snap) => setRecords(snap.docs.map((row) => ({ id: row.id, ...row.data() }))), (err) => setError(`Shop products: ${clean(err?.message || err)}`));
    const stopCanteen = onSnapshot(canteenRef, (snap) => setCanteenRecords(snap.docs.map((row) => ({ id: row.id, ...row.data() }))), (err) => setError(`Canteen products: ${clean(err?.message || err)}`));
    let stopOrders = () => undefined;
    if (management) stopOrders = onSnapshot(collection(db, 'orders'), (snap) => setOrders(snap.docs.map((row) => ({ id: row.id, ...row.data() }))), (err) => setError(`Shop orders: ${clean(err?.message || err)}`));
    else if (uid) stopOrders = onSnapshot(query(collection(db, 'orders'), where('parentUid', '==', uid)), (snap) => setOrders(snap.docs.map((row) => ({ id: row.id, ...row.data() }))), (err) => setError(`Your shop orders: ${clean(err?.message || err)}`));
    return () => { stopProducts(); stopCanteen(); stopOrders(); };
  }, [management, session?.demo, uid]);
  const mappedCanteenProducts = useMemo(() => canteenRecords.map(normalizeCanteenProduct), [canteenRecords]);
  const categories = useMemo(() => {
    const rows = records.filter((row) => row.recordType === 'shopCategory');
    if (mappedCanteenProducts.some((row) => management || row.status === 'active') && !rows.some((row) => row.id === CANTEEN_CATEGORY_ID)) rows.push(CANTEEN_CATEGORY);
    return rows.sort((a,b) => num(a.order) - num(b.order) || clean(a.name).localeCompare(clean(b.name)));
  }, [records, mappedCanteenProducts, management]);
  const products = useMemo(() => {
    const regular = records.filter((row) => !['shopCategory','shopSettings'].includes(clean(row.recordType)));
    const mirroredCanteenIds = new Set(regular.map((row) => clean(row.sourceCanteenId || row.sourceId)).filter(Boolean));
    const canteen = mappedCanteenProducts.filter((row) => !mirroredCanteenIds.has(clean(row.sourceId)));
    return [...regular, ...canteen].sort((a,b) => clean(a.categoryName || a.category).localeCompare(clean(b.categoryName || b.category)) || clean(a.title).localeCompare(clean(b.title)));
  }, [records, mappedCanteenProducts]);
  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...(records.find((row) => row.recordType === 'shopSettings' || row.id === SHOP_SETTINGS_ID) || {}) }), [records]);
  const sortedOrders = useMemo(() => [...orders].sort((a,b) => clean(b.createdAtText).localeCompare(clean(a.createdAtText))), [orders]);
  return { records, categories, products, settings, orders: sortedOrders, error, canteenRecords };
}

function storeLocal(key, updater) {
  const rows = JSON.parse(localStorage.getItem(key) || '[]');
  const next = updater(Array.isArray(rows) ? rows : []);
  localStorage.setItem(key, JSON.stringify(next));
  window.dispatchEvent(new StorageEvent('storage', { key }));
  return next;
}

async function compressImage(file, maxBytes = 380 * 1024) {
  if (!file || !clean(file.type).startsWith('image/')) throw new Error('Select a JPG, PNG or WEBP image.');
  const source = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(clean(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });
  const image = await new Promise((resolve, reject) => { const item = new window.Image(); item.onload = () => resolve(item); item.onerror = reject; item.src = source; });
  let scale = Math.min(1, 1100 / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
  let quality = 0.82;
  for (let attempt = 0; attempt < 18; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/jpeg', quality);
    const bytes = Math.floor(((result.split(',')[1] || '').length * 3) / 4);
    if (bytes <= maxBytes) return result;
    if (quality > 0.5) quality -= 0.08; else { scale *= 0.82; quality = 0.78; }
  }
  throw new Error('Image is too large. Crop it and try again.');
}

function ProductVisual({ product }) {
  return product?.imageDataUrl ? h('img', { src: product.imageDataUrl, alt: clean(product.title) }) : h(Package, { size: 42 });
}

function ShopProductGrid({ products, categories, cart, setCart, managementPreview = false, onBuyNow = null }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const filtered = products.filter((row) => {
    const text = `${row.title} ${row.quality} ${row.categoryName || row.category} ${row.classGroup} ${row.sku}`.toLowerCase();
    return (!search || text.includes(search.toLowerCase())) && (category === 'all' || clean(row.categoryId) === category || clean(row.categoryName || row.category) === category);
  });
  return h('section', { className: 'adv-shop-catalog' },
    h('div', { className: 'adv-shop-filterbar' },
      h('label', null, h(Search, { size: 17 }), h('input', { value: search, onChange: (e) => setSearch(e.target.value), placeholder: 'Search product, class, quality or SKU' })),
      h('select', { value: category, onChange: (e) => setCategory(e.target.value) }, h('option', { value: 'all' }, 'All Categories'), ...categories.map((row) => h('option', { key: row.id, value: row.id }, clean(row.name))))
    ),
    h('div', { className: 'adv-shop-product-grid' }, ...filtered.map((item) => {
      const quantity = num(cart?.[item.id]);
      const unavailable = item.unlimitedStock !== true && num(item.stock) <= 0;
      return h('article', { className: 'adv-shop-product-card adv-shop-product-card-v467', key: item.id },
        h('div', { className: 'adv-shop-product-image' },
          h(ProductVisual, { product: item }),
          item.quality ? h('span', null, clean(item.quality)) : null,
          !managementPreview && onBuyNow ? h('button', {
            type: 'button',
            className: 'adv-shop-image-order',
            disabled: unavailable,
            onClick: (event) => { event.preventDefault(); event.stopPropagation(); onBuyNow(item); }
          }, h(ShoppingBag, { size: 17 }), unavailable ? 'OUT OF STOCK' : 'ORDER NOW') : null
        ),
        h('div', { className: 'adv-shop-product-copy' },
          h('small', null, `${clean(item.categoryName || item.category || 'Other')} · ${clean(item.classGroup || 'All Classes')}`),
          h('h3', null, clean(item.title)),
          item.description ? h('p', null, clean(item.description)) : null,
          h('div', { className: 'adv-shop-price-row' }, h('strong', null, money(item.price)), h('span', null, item.unlimitedStock === true ? 'Available' : `${num(item.stock)} in stock`))
        ),
        managementPreview ? null : h('div', { className: 'adv-shop-cart-actions' },
          quantity > 0 ? h('button', { type: 'button', className: 'adv-shop-qty-button', onClick: () => setCart((current) => ({ ...current, [item.id]: Math.max(0, num(current[item.id]) - 1) })) }, '−') : null,
          quantity > 0 ? h('strong', { className: 'adv-shop-cart-quantity' }, quantity) : null,
          h('button', { type: 'button', className: 'adv-shop-add-cart', disabled: unavailable || (item.unlimitedStock !== true && quantity >= num(item.stock)), onClick: () => setCart((current) => ({ ...current, [item.id]: num(current[item.id]) + 1 })) }, quantity ? 'Add More' : 'Add to Cart', h(ShoppingBag, { size: 16 })),
          onBuyNow ? h('button', { type: 'button', className: 'adv-shop-buy-now', disabled: unavailable, onClick: () => onBuyNow(item) }, 'Order Now', h(ChevronRight, { size: 16 })) : null
        )
      );
    })),
    !filtered.length ? h('div', { className: 'adv-shop-empty' }, 'No matching active products.') : null
  );
}

async function loadBuyerStudents(session) {
  const role = roleOf(session);
  if (role !== 'parent' || !db || session?.demo) return [];
  const accountNo = clean(session?.profile?.accountNo || session?.profile?.parentAccountNo || session?.profile?.linkedRecordId).toUpperCase();
  const idSet = new Set(Array.isArray(session?.profile?.studentIds) ? session.profile.studentIds.map(clean).filter(Boolean) : []);
  const rows = [];
  const seen = new Set();
  const addRow = (id, data = {}) => {
    const key = clean(data.studentId || data.admissionNo || id);
    if (!key || seen.has(key)) return;
    seen.add(key);
    rows.push({ id, ...data });
  };

  // The permanent Parent AC record is the primary source of linked children.
  if (accountNo) {
    const parentSnap = await getDoc(doc(db, 'parents', accountNo)).catch(() => null);
    if (parentSnap?.exists()) {
      const parent = parentSnap.data() || {};
      const linkedIds = [
        ...(Array.isArray(parent.childIds) ? parent.childIds : []),
        ...(Array.isArray(parent.studentIds) ? parent.studentIds : []),
        ...(Array.isArray(parent.children) ? parent.children.map((row) => typeof row === 'string' ? row : row?.studentId || row?.id) : []),
      ];
      linkedIds.map(clean).filter(Boolean).forEach((id) => idSet.add(id));
    }
  }

  for (const id of [...idSet].slice(0, 12)) {
    const snap = await getDoc(doc(db, 'students', id)).catch(() => null);
    if (snap?.exists()) addRow(snap.id, snap.data());
  }

  // Compatibility with older admissions that used different parent-link field names.
  if (!rows.length && accountNo) {
    for (const field of ['parentAccountNo', 'accountNo', 'parentAC']) {
      const snap = await getDocs(query(collection(db, 'students'), where(field, '==', accountNo))).catch(() => null);
      snap?.docs?.forEach((row) => addRow(row.id, row.data()));
      if (rows.length) break;
    }
  }
  return rows;
}

function CheckoutPanel({ session, products, cart, settings, onClose, onPlaced }) {
  const role = roleOf(session);
  const uid = uidOf(session);
  const [paymentMode, setPaymentMode] = useState(settings.allowSchoolAccount !== false ? 'school-account' : 'wallet');
  const [walletProvider, setWalletProvider] = useState('JazzCash');
  const [transactionId, setTransactionId] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [pickupDay, setPickupDay] = useState('next-school-day');
  const [note, setNote] = useState('');
  const [students, setStudents] = useState([]);
  const [studentId, setStudentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const items = products.filter((row) => num(cart[row.id]) > 0).map((row) => ({ productId: row.id, sourceCollection: clean(row.sourceCollection || 'products'), sourceId: clean(row.sourceId || row.id), unlimitedStock: row.unlimitedStock === true, title: clean(row.title), categoryId: clean(row.categoryId), categoryName: clean(row.categoryName || row.category), quality: clean(row.quality), sku: clean(row.sku), price: num(row.price), quantity: num(cart[row.id]), lineTotal: num(row.price) * num(cart[row.id]) }));
  const total = items.reduce((sum, row) => sum + row.lineTotal, 0);
  useEffect(() => { void loadBuyerStudents(session).then((rows) => { setStudents(rows); if (rows[0]) setStudentId(clean(rows[0].studentId || rows[0].id)); }); }, []);
  const upload = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    setBusy(true); setMessage('');
    try { setReceiptDataUrl(await compressImage(file, 420 * 1024)); setMessage('Payment slip is ready.'); }
    catch (error) { setMessage(`Error: ${clean(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const selectWallet = (provider) => { setPaymentMode('wallet'); setWalletProvider(provider); setMessage(''); };
  const placeOrder = async () => {
    setMessage('');
    if (!uid || !['parent','teacher'].includes(role)) return setMessage('Error: Parent or Teacher login is required.');
    if (!items.length || total <= 0) return setMessage('Error: Add at least one priced item.');
    const selectedStudent = students.find((row) => clean(row.studentId || row.id) === studentId) || null;
    const accountNo = clean(session?.profile?.accountNo || session?.profile?.parentAccountNo || session?.profile?.linkedRecordId).toUpperCase();
    const teacherCode = clean(session?.profile?.teacherId || session?.profile?.staffCode || session?.profile?.teacherNo || session?.profile?.linkedRecordId).toUpperCase();
    const teacherRecordId = clean(session?.profile?.teacherRecordId || session?.profile?.recordId || session?.profile?.linkedRecordId || session?.profile?.teacherId || session?.profile?.staffCode);
    if (role === 'parent' && !selectedStudent && !accountNo) return setMessage('Error: Parent Fee Account or linked student is missing.');
    if (paymentMode === 'school-account' && role === 'parent' && !accountNo) return setMessage('Error: Parent Fee Account number is missing.');
    if (paymentMode === 'school-account' && role === 'teacher' && !teacherRecordId && !teacherCode) return setMessage('Error: Teacher record is not linked with this login.');
    const walletNumber = walletProvider === 'JazzCash' ? clean(settings.jazzCashNumber) : clean(settings.easypaisaNumber);
    if (paymentMode === 'wallet' && !walletNumber) return setMessage(`Error: ${walletProvider} number is not configured by Owner/Admin.`);
    if (paymentMode === 'wallet' && (!receiptDataUrl || !clean(transactionId) || !clean(senderPhone))) return setMessage('Error: Transaction ID, sender phone and payment slip are required.');
    const payload = {
      recordType: 'schoolShopOrder', orderNumber: orderNumber(), parentUid: uid, buyerUid: uid, buyerRole: role,
      buyerName: clean(session?.profile?.displayName || session?.profile?.name || role), buyerEmail: clean(session?.profile?.email),
      accountNo: role === 'parent' ? accountNo : '', teacherId: role === 'teacher' ? teacherCode : '', teacherCode: role === 'teacher' ? teacherCode : '', teacherRecordId: role === 'teacher' ? teacherRecordId : '',
      studentId: clean(selectedStudent?.studentId || selectedStudent?.id || studentId), studentName: clean(selectedStudent?.name || selectedStudent?.studentName || (role === 'parent' ? `Parent Account ${accountNo}` : '')), studentClass: clean(selectedStudent?.className || selectedStudent?.classApplied || (role === 'parent' ? 'School Office Pickup' : '')),
      items, total, paymentMode, walletProvider: paymentMode === 'wallet' ? walletProvider : '', transactionId: paymentMode === 'wallet' ? clean(transactionId) : '', senderPhone: paymentMode === 'wallet' ? clean(senderPhone) : '', receiptDataUrl: paymentMode === 'wallet' ? receiptDataUrl : '',
      requestedPickup: pickupDay, pickupNote: pickupDay === 'same-day' ? 'Same day pickup requested' : 'Next school day pickup requested', note: clean(note),
      status: paymentMode === 'wallet' ? 'payment-review' : 'account-review', paymentStatus: 'pending', fulfillmentStatus: 'pending', settlementStatus: paymentMode === 'school-account' && role === 'teacher' ? 'pending' : '',
      accountPostingType: paymentMode === 'school-account' ? (role === 'teacher' ? 'teacher-pay-advance' : 'parent-fee-shop') : '',
      createdAtText: new Date().toISOString(), updatedAtText: new Date().toISOString(),
    };
    setBusy(true);
    try {
      if (db && !session?.demo) await addDoc(collection(db, 'orders'), { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      else storeLocal('toss:advancedShop:orders', (rows) => [{ id: `order-${Date.now()}`, ...payload }, ...rows]);
      onPlaced();
    } catch (error) { setMessage(`Error: ${clean(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const schoolAccountTitle = role === 'teacher' ? 'Add to Teacher Pay Advance' : 'Add to Parent Fee Card';
  const schoolAccountHelp = role === 'teacher' ? 'After Owner/Admin approval, this amount is added to the current month Teacher Pay → Advance.' : 'After Owner/Admin approval, this amount appears in Fee Card → School Shop.';
  return h('div', { className: 'adv-shop-modal-backdrop' },
    h('section', { className: 'adv-shop-checkout' },
      h('header', null, h('div', null, h('span', null, 'SECURE SCHOOL ORDER'), h('h2', null, 'Place Your Order')), h('button', { type: 'button', onClick: onClose }, h(X, null))),
      h('div', { className: 'adv-shop-checkout-items' }, ...items.map((row) => h('div', { key: row.productId }, h('span', null, `${row.title}${row.quality ? ` · ${row.quality}` : ''} × ${row.quantity}`), h('strong', null, money(row.lineTotal))))),
      h('div', { className: 'adv-shop-checkout-total' }, h('span', null, 'Order Total'), h('strong', null, money(total))),
      role === 'parent' && students.length ? h('label', null, 'Receive for Student', h('select', { value: studentId, onChange: (e) => setStudentId(e.target.value) }, ...students.map((row) => h('option', { key: row.id, value: clean(row.studentId || row.id) }, `${clean(row.name || row.studentName)} · ${clean(row.className || row.classApplied)} · ${clean(row.studentId || row.id)}`)))) : null,
      h('div', { className: 'adv-shop-payment-heading' }, h('strong', null, 'Choose Payment Method'), h('small', null, 'Select one option before placing the order.')),
      h('div', { className: 'adv-shop-payment-options adv-shop-payment-options-three' },
        settings.allowSchoolAccount !== false ? h('button', { type: 'button', className: paymentMode === 'school-account' ? 'active' : '', onClick: () => { setPaymentMode('school-account'); setMessage(''); } }, h(BadgeIcon, { type: role === 'teacher' ? 'teacher' : 'parent' }), h('span', null, h('strong', null, schoolAccountTitle), h('small', null, schoolAccountHelp))) : null,
        settings.allowWallet !== false ? h('button', { type: 'button', className: paymentMode === 'wallet' && walletProvider === 'JazzCash' ? 'active' : '', onClick: () => selectWallet('JazzCash') }, h(WalletCards, null), h('span', null, h('strong', null, 'Pay with JazzCash'), h('small', null, 'Send payment and upload the JazzCash slip.'))) : null,
        settings.allowWallet !== false ? h('button', { type: 'button', className: paymentMode === 'wallet' && walletProvider === 'Easypaisa' ? 'active' : '', onClick: () => selectWallet('Easypaisa') }, h(WalletCards, null), h('span', null, h('strong', null, 'Pay with Easypaisa'), h('small', null, 'Send payment and upload the Easypaisa slip.'))) : null
      ),
      paymentMode === 'school-account' ? h('div', { className: 'adv-shop-account-posting-note' }, h(CheckCircle2, { size: 19 }), h('div', null, h('strong', null, schoolAccountTitle), h('small', null, schoolAccountHelp))) : null,
      paymentMode === 'wallet' ? h('div', { className: 'adv-shop-wallet-box' },
        h('div', { className: 'adv-shop-wallet-number' }, h('span', null, walletProvider), h('strong', null, walletProvider === 'JazzCash' ? clean(settings.jazzCashNumber || 'Set number in Shop Setup') : clean(settings.easypaisaNumber || 'Set number in Shop Setup')), h('small', null, clean(settings.accountTitle))),
        h('label', null, 'Transaction ID', h('input', { value: transactionId, onChange: (e) => setTransactionId(e.target.value), placeholder: 'Transaction / TID' })),
        h('label', null, 'Sender Phone', h('input', { value: senderPhone, onChange: (e) => setSenderPhone(e.target.value), placeholder: '03xx xxxxxxx' })),
        h('label', { className: 'adv-shop-upload' }, h(Upload, { size: 20 }), receiptDataUrl ? 'Slip Uploaded — Change' : `Upload ${walletProvider} Slip`, h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onChange: upload })),
        receiptDataUrl ? h('img', { src: receiptDataUrl, alt: `${walletProvider} payment slip preview` }) : null
      ) : null,
      h('div', { className: 'adv-shop-pickup-options' },
        h('label', null, h('input', { type: 'radio', checked: pickupDay === 'same-day', onChange: () => setPickupDay('same-day') }), ' Same Day'),
        h('label', null, h('input', { type: 'radio', checked: pickupDay === 'next-school-day', onChange: () => setPickupDay('next-school-day') }), ' Next School Day')
      ),
      h('label', null, 'Order Note', h('textarea', { value: note, onChange: (e) => setNote(e.target.value), placeholder: 'Size, colour or special instruction' })),
      message ? h('div', { className: message.startsWith('Error:') ? 'adv-shop-error' : 'adv-shop-info' }, message) : null,
      h('button', { type: 'button', className: 'adv-shop-primary adv-shop-place-order', disabled: busy, onClick: placeOrder }, busy ? 'Placing Order…' : `Place Order · ${money(total)}`, h(ChevronRight, { size: 18 }))
    )
  );
}

function BadgeIcon({ type }) { return type === 'teacher' ? h(BookOpen, null) : h(WalletCards, null); }

function OrderHistory({ orders, role }) {
  const teacherAdvancePosted = role === 'teacher' ? orders.filter((row) => row.paymentMode === 'school-account' && row.teacherAccountPosted === true).reduce((sum,row) => sum + num(row.total), 0) : 0;
  return h('section', { className: 'adv-shop-order-history' },
    h('div', { className: 'adv-shop-section-heading' }, h('div', null, h('span', null, 'MY ORDERS'), h('h2', null, 'Order Status & Pickup')), role === 'teacher' ? h('strong', null, `Posted in Teacher Pay Advance: ${money(teacherAdvancePosted)}`) : null),
    orders.length ? h('div', { className: 'adv-shop-order-list' }, ...orders.map((row) => h('article', { key: row.id },
      h('div', null, h('strong', null, clean(row.orderNumber || row.id)), h('span', { className: `adv-shop-status ${clean(row.status)}` }, statusLabel(row.status))),
      h('p', null, (Array.isArray(row.items) ? row.items : []).map((item) => `${item.title} × ${item.quantity}`).join(' · ')),
      h('div', null, h('span', null, paymentLabel(row)), h('strong', null, money(row.total))),
      h('small', null, `${row.requestedPickup === 'same-day' ? 'Same Day' : 'Next School Day'} · ${clean(row.updatedAtText || row.createdAtText).slice(0,16).replace('T',' ')}`),
      row.rejectionReason ? h('em', null, `Reason: ${clean(row.rejectionReason)}`) : null,
      row.buyerRole === 'parent' && row.feeLedgerPosted ? h('em', { className: 'good' }, 'Posted to Parent Fee Account') : null,
      row.buyerRole === 'teacher' && row.paymentMode === 'school-account' ? h('em', { className: row.teacherAccountPosted ? 'good' : '' }, row.teacherAccountPosted ? 'Posted to Teacher Pay → Advance' : 'Waiting for approval to post in Teacher Pay → Advance') : null
    ))) : h('div', { className: 'adv-shop-empty' }, 'No shop orders yet.')
  );
}

export function ShopPortal({ session }) {
  const { categories, products, settings, orders, error } = useLiveShop(session, false);
  const [cart, setCart] = useState({});
  const [checkout, setCheckout] = useState(false);
  const [notice, setNotice] = useState('');
  const [quickBuyHandled, setQuickBuyHandled] = useState(false);
  const activeCategories = categories.filter((row) => clean(row.status) === 'active');
  const activeCategoryIds = new Set(activeCategories.map((row) => row.id));
  const visibleProducts = products.filter((row) => clean(row.status) === 'active' && (!clean(row.categoryId) || activeCategoryIds.has(clean(row.categoryId))));
  const total = visibleProducts.reduce((sum, row) => sum + num(cart[row.id]) * num(row.price), 0);
  const itemCount = Object.values(cart).reduce((sum, value) => sum + num(value), 0);
  const buyNow = (item) => {
    if (!item) return;
    setCart((current) => ({ ...current, [item.id]: Math.max(1, num(current[item.id])) }));
    setCheckout(true);
  };
  useEffect(() => {
    if (quickBuyHandled || !visibleProducts.length) return;
    const requestedId = clean(new URLSearchParams(window.location.search).get('buy'));
    if (!requestedId) { setQuickBuyHandled(true); return; }
    const item = visibleProducts.find((row) => clean(row.id) === requestedId);
    if (item) {
      setCart((current) => ({ ...current, [item.id]: Math.max(1, num(current[item.id])) }));
      setCheckout(true);
      setNotice(`${clean(item.title)} is ready to buy.`);
    }
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('buy');
      window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
    } catch {}
    setQuickBuyHandled(true);
  }, [quickBuyHandled, visibleProducts.map((row) => clean(row.id)).join('|')]);
  if (settings.shopEnabled === false) return h('section', { className: 'panel adv-shop-closed' }, h(ShoppingBag, { size: 46 }), h('h2', null, 'School Shop is temporarily closed'), h('p', null, 'Owner/Admin will reopen it when ordering is available.'));
  return h('div', { className: 'adv-shop-portal' },
    h('section', { className: 'adv-shop-portal-hero' },
      h('div', null, h('span', null, `${roleOf(session).toUpperCase()} SCHOOL SHOP`), h('h1', null, clean(settings.shopTitle)), h('p', null, clean(settings.pickupNote))),
      h('button', { type: 'button', disabled: !itemCount, onClick: () => setCheckout(true) }, h(ShoppingBag, null), h('span', null, `${itemCount} Items · Checkout`), h('strong', null, money(total)))
    ),
    error ? h('div', { className: 'adv-shop-error' }, error) : null,
    notice ? h('div', { className: 'adv-shop-info' }, notice) : null,
    h(ShopProductGrid, { products: visibleProducts, categories: activeCategories, cart, setCart, onBuyNow: buyNow }),
    h(OrderHistory, { orders: orders.filter((row) => row.recordType === 'schoolShopOrder' || Array.isArray(row.items)), role: roleOf(session) }),
    checkout ? h(CheckoutPanel, { session, products: visibleProducts, cart, settings, onClose: () => setCheckout(false), onPlaced: () => { setCart({}); setNotice('Order submitted successfully.'); setCheckout(false); } }) : null
  );
}

export function ShopDashboardBanner({ session }) {
  const { categories, products, orders, settings, error } = useLiveShop(session, false);
  const pending = orders.filter((row) => !['delivered','rejected'].includes(clean(row.status))).length;
  const activeCategoryIds = new Set(categories.filter((row) => clean(row.status) === 'active').map((row) => row.id));
  const activeProducts = products.filter((row) => clean(row.status) === 'active' && (!clean(row.categoryId) || activeCategoryIds.has(clean(row.categoryId))));
  const previewProducts = activeProducts.slice(0, 6);
  return h('section', { className: 'panel adv-shop-dashboard-banner' },
    h('div', { className: 'adv-shop-dashboard-head' },
      h('div', { className: 'adv-shop-dashboard-icon' }, h(ShoppingBag, { size: 30 })),
      h('div', { className: 'adv-shop-dashboard-copy' }, h('span', null, 'SCHOOL SHOP'), h('h2', null, settings.shopEnabled === false ? 'Shop temporarily closed' : 'Books, stationery, bags and canteen items'), h('p', null, `${activeProducts.length} active products (including Canteen) · ${pending} current orders · Fee Account or JazzCash/Easypaisa`)),
      h(Link, { to: '/portal/shop', className: 'primary-button' }, 'Open Full Shop', h(ChevronRight, { size: 18 }))
    ),
    error ? h('div', { className: 'adv-shop-error' }, error) : null,
    settings.shopEnabled !== false && previewProducts.length ? h('div', { className: 'adv-shop-dashboard-products' }, ...previewProducts.map((item) => h(Link, { key: item.id, to: `/portal/shop?buy=${encodeURIComponent(item.id)}`, className: 'adv-shop-dashboard-product', title: `Buy ${clean(item.title)}` },
      h('div', { className: 'adv-shop-dashboard-product-image' }, h(ProductVisual, { product: item })),
      h('div', null, h('small', null, clean(item.categoryName || item.category || 'School Shop')), h('strong', null, clean(item.title)), h('span', null, money(item.price)), h('b', { className: 'adv-shop-dashboard-buy-label' }, 'BUY NOW'))
    ))) : settings.shopEnabled === false ? null : h('div', { className: 'adv-shop-empty' }, 'No Active Shop products yet. Owner/Admin can activate products or Canteen items.')
  );
}

export function AdvancedPublicShop({ session }) {
  const { categories, products, settings } = useLiveShop(session || {}, false);
  const [cart, setCart] = useState({});
  const activeCategories = categories.filter((row) => clean(row.status) === 'active');
  const activeCategoryIds = new Set(activeCategories.map((row) => row.id));
  const visibleProducts = products.filter((row) => clean(row.status) === 'active' && (!clean(row.categoryId) || activeCategoryIds.has(clean(row.categoryId))));
  return h('div', { className: 'shop-page adv-shop-public' },
    h('header', { className: 'shop-header' }, h(Link, { to: '/', className: 'public-brand' }, h(ShoppingBag, { size: 34 }), h('div', null, h('strong', null, clean(settings.shopTitle)), h('span', null, 'ZAFARWAL'))), h('div', null, h(Link, { to: '/login?role=parent', className: 'outline-button' }, 'Parent Login'), h(Link, { to: '/login?role=teacher', className: 'outline-button' }, 'Teacher Login'))),
    h('main', { className: 'shop-main' },
      h('section', { className: 'shop-hero' }, h('span', { className: 'eyebrow' }, 'ONLINE SCHOOL SHOP'), h('h1', null, 'School essentials and canteen orders'), h('p', null, clean(settings.pickupNote))),
      h(ShopProductGrid, { products: visibleProducts, categories: activeCategories, cart, setCart }),
      Object.values(cart).some((value) => num(value) > 0) ? h('div', { className: 'adv-shop-public-login' }, h('strong', null, 'Login required for checkout'), h('span', null, 'Parents and Teachers can place orders from their secure dashboard.'), h(Link, { to: '/login?role=parent', className: 'primary-button' }, 'Login & Buy')) : null
    )
  );
}

function recalculateFeeMonths(sourceMonths, openingBalance = 0) {
  const months = JSON.parse(JSON.stringify(sourceMonths || {}));
  let carry = num(openingBalance);
  Object.keys(months).sort().forEach((key) => {
    const row = months[key] || {};
    row.previousDue = carry;
    const charges = ['tuitionFee','academyFee','testFund','books','generatorFund','uniform','transport','canteen','shop'].reduce((sum, field) => sum + num(row[field]), 0);
    row.total = num(row.previousDue) + charges;
    row.totalPaid = ['previousPaid','tuitionFeePaid','academyFeePaid','testFundPaid','booksPaid','generatorFundPaid','uniformPaid','transportPaid','canteenPaid','shopPaid','otherPaid'].reduce((sum, field) => sum + num(row[field]), 0);
    row.balance = row.total - row.totalPaid - num(row.discount);
    row.status = num(row.total) <= 0 ? 'clear' : row.balance <= 0 ? 'paid' : row.totalPaid <= 0 && num(row.discount) <= 0 ? 'unpaid' : 'partial';
    months[key] = row; carry = row.balance;
  });
  return { months, closingBalance: carry };
}

async function activeSessionInfo() {
  if (!db) return { id: '', name: '' };
  const snap = await getDoc(doc(db, 'publicContent', 'activeSession')).catch(() => null);
  const data = snap?.exists() ? snap.data() : {};
  return { id: clean(data.activeSessionId || data.session?.id), name: clean(data.activeSessionName || data.session?.name) };
}

const safeDocId = (value, fallback = 'record') => clean(value || fallback).replace(/[^A-Za-z0-9_-]/g, '_');
const pakistanMonthLabel = (monthKey) => {
  try {
    const [year, month] = clean(monthKey).split('-').map(Number);
    return new Intl.DateTimeFormat('en-PK', { timeZone: 'Asia/Karachi', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(year, Math.max(0, month - 1), 1)));
  } catch { return clean(monthKey); }
};

function ManagementProductForm({ categories, editing, onClose, onSaved, session }) {
  const [form, setForm] = useState({
    title: clean(editing?.title), sku: clean(editing?.sku), categoryId: clean(editing?.categoryId || categories[0]?.id), classGroup: clean(editing?.classGroup || 'All Classes'), quality: clean(editing?.quality || 'Standard'), price: editing?.price ?? '', stock: editing?.stock ?? '', status: clean(editing?.status || 'inactive'), description: clean(editing?.description), imageDataUrl: clean(editing?.imageDataUrl),
  });
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const upload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const imageDataUrl = await compressImage(file);
      setForm((current) => ({ ...current, imageDataUrl }));
    } catch (error) {
      setMessage(`Error: ${clean(error?.message || error)}`);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const category = categories.find((row) => row.id === form.categoryId);
    if (!clean(form.title) || !category) return setMessage('Error: Product name and category are required.');
    if (num(form.price) < 0 || num(form.stock) < 0) return setMessage('Error: Price and stock cannot be negative.');
    const payload = { recordType: 'shopProduct', title: clean(form.title), sku: clean(form.sku) || `SKU-${String(Date.now()).slice(-6)}`, categoryId: category.id, categoryName: clean(category.name), category: clean(category.name), classGroup: clean(form.classGroup || 'All Classes'), quality: clean(form.quality || 'Standard'), price: num(form.price), stock: num(form.stock), status: clean(form.status), description: clean(form.description), imageDataUrl: clean(form.imageDataUrl), updatedAtText: new Date().toISOString() };
    setBusy(true); setMessage('');
    try {
      if (db && !session?.demo) {
        if (editing?.id) await updateDoc(doc(db, 'products', editing.id), { ...payload, updatedAt: serverTimestamp() });
        else await addDoc(collection(db, 'products'), { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      } else storeLocal('toss:advancedShop:products', (rows) => editing?.id ? rows.map((row) => row.id === editing.id ? { ...row, ...payload } : row) : [{ id: `product-${Date.now()}`, ...payload }, ...rows]);
      onSaved(); onClose();
    } catch (error) { setMessage(`Error: ${clean(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  return h('div', { className: 'adv-shop-modal-backdrop' }, h('section', { className: 'adv-shop-admin-form' },
    h('header', null, h('h2', null, editing ? 'Edit Product' : 'Add Product'), h('button', { type: 'button', onClick: onClose }, h(X, null))),
    h('div', { className: 'adv-shop-form-grid' },
      h('label', null, 'Product Name', h('input', { value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }) })),
      h('label', null, 'SKU', h('input', { value: form.sku, onChange: (e) => setForm({ ...form, sku: e.target.value }), placeholder: 'Blank = automatic' })),
      h('label', null, 'Category', h('select', { value: form.categoryId, onChange: (e) => setForm({ ...form, categoryId: e.target.value }) }, ...categories.map((row) => h('option', { key: row.id, value: row.id }, clean(row.name))))),
      h('label', null, 'Class / Group', h('input', { value: form.classGroup, onChange: (e) => setForm({ ...form, classGroup: e.target.value }), placeholder: 'Play, Nursery, One or All Classes' })),
      h('label', null, 'Quality / Size', h('input', { value: form.quality, onChange: (e) => setForm({ ...form, quality: e.target.value }), placeholder: 'Economy, Standard, Premium, Rs 5 Pack' })),
      h('label', null, 'Price', h('input', { type: 'number', min: '0', value: form.price, onChange: (e) => setForm({ ...form, price: e.target.value }) })),
      h('label', null, 'Stock', h('input', { type: 'number', min: '0', value: form.stock, onChange: (e) => setForm({ ...form, stock: e.target.value }) })),
      h('label', null, 'Status', h('select', { value: form.status, onChange: (e) => setForm({ ...form, status: e.target.value }) }, h('option', { value: 'active' }, 'Active — Show to Buyers'), h('option', { value: 'inactive' }, 'Draft / Inactive'), h('option', { value: 'out-of-stock' }, 'Out of Stock'))),
      h('label', { className: 'full' }, 'Description', h('textarea', { value: form.description, onChange: (e) => setForm({ ...form, description: e.target.value }) })),
      h('label', { className: 'full adv-shop-upload' }, h(Upload, { size: 20 }), form.imageDataUrl ? 'Product Image Ready — Change' : 'Upload Product Image', h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onChange: upload })),
      form.imageDataUrl ? h('img', { className: 'adv-shop-form-image', src: form.imageDataUrl, alt: 'Product' }) : null
    ),
    message ? h('div', { className: message.startsWith('Error:') ? 'adv-shop-error' : 'adv-shop-info' }, message) : null,
    h('button', { type: 'button', className: 'adv-shop-primary', disabled: busy, onClick: save }, h(Save, { size: 18 }), busy ? 'Saving…' : 'Save Product')
  ));
}

export function AdvancedShopManagement({ session }) {
  const { categories, products, settings, orders, error } = useLiveShop(session, true);
  const [tab, setTab] = useState('products');
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categoryDescription, setCategoryDescription] = useState('');
  const [settingsForm, setSettingsForm] = useState(settings);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setSettingsForm(settings), [settings.id, settings.updatedAtText]);
  const role = roleOf(session);
  const canDelete = role === 'owner' || session?.profile?.permissions?.all === true;
  if (!canManageShop(session)) return h('section', { className: 'panel adv-shop-closed' }, h(ShoppingBag, { size: 46 }), h('h2', null, 'Shop management permission is not enabled'), h('p', null, 'Owner must enable School Shop — Data Entry for this Admin.'));
  const loadStarter = async () => {
    setBusy(true); setMessage('');
    try {
      const settingsPayload = { ...DEFAULT_SETTINGS, updatedAtText: new Date().toISOString() };
      if (db && !session?.demo) {
        await setDoc(doc(db, 'products', SHOP_SETTINGS_ID), { ...settingsPayload, updatedAt: serverTimestamp() }, { merge: true });
        for (let index = 0; index < STARTER_CATEGORIES.length; index += 1) {
          const [id, name, description] = STARTER_CATEGORIES[index];
          await setDoc(doc(db, 'products', id), { recordType: 'shopCategory', name, description, order: index + 1, status: 'active', updatedAtText: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
        }
        for (const [id,title,categoryId,categoryName,classGroup,quality,price,stock,status] of STARTER_PRODUCTS) {
          await setDoc(doc(db, 'products', id), { recordType: 'shopProduct', title, categoryId, categoryName, category: categoryName, classGroup, quality, price, stock, status, sku: id.replace('SHOP_PRODUCT_',''), description: '', updatedAtText: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
        }
      } else {
        const rows = [settingsPayload, ...STARTER_CATEGORIES.map(([id,name,description], index) => ({ id, recordType:'shopCategory', name, description, order:index+1, status:'active' })), ...STARTER_PRODUCTS.map(([id,title,categoryId,categoryName,classGroup,quality,price,stock,status]) => ({ id, recordType:'shopProduct', title, categoryId, categoryName, category:categoryName, classGroup, quality, price, stock, status, sku:id.replace('SHOP_PRODUCT_','') }))];
        localStorage.setItem('toss:advancedShop:products', JSON.stringify(rows));
      }
      setMessage('Starter categories and products are ready. Set prices/stock for draft products, then activate them.');
    } catch (error) { setMessage(`Error: ${clean(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const addCategory = async () => {
    if (!clean(categoryName)) return setMessage('Error: Category name is required.');
    setBusy(true); setMessage('');
    const payload = { recordType: 'shopCategory', name: clean(categoryName), description: clean(categoryDescription), order: categories.length + 1, status: 'active', updatedAtText: new Date().toISOString() };
    try {
      if (db && !session?.demo) await addDoc(collection(db, 'products'), { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      else storeLocal('toss:advancedShop:products', (rows) => [{ id:`category-${Date.now()}`, ...payload }, ...rows]);
      setCategoryName(''); setCategoryDescription(''); setMessage('New category added.');
    } catch (error) { setMessage(`Error: ${clean(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const toggleCategory = async (row) => {
    const status = clean(row.status) === 'active' ? 'inactive' : 'active';
    if (db && !session?.demo) await updateDoc(doc(db, 'products', row.id), { status, updatedAt: serverTimestamp(), updatedAtText: new Date().toISOString() });
    else storeLocal('toss:advancedShop:products', (rows) => rows.map((item) => item.id === row.id ? { ...item, status } : item));
  };
  const deleteRecord = async (row) => {
    if (!canDelete || !window.confirm(`Delete ${clean(row.title || row.name)} permanently?`)) return;
    if (db && !session?.demo) await deleteDoc(doc(db, 'products', row.id));
    else storeLocal('toss:advancedShop:products', (rows) => rows.filter((item) => item.id !== row.id));
  };
  const saveSettings = async () => {
    setBusy(true); setMessage('');
    const payload = { ...DEFAULT_SETTINGS, ...settingsForm, id: undefined, recordType:'shopSettings', status:'active', shopEnabled: settingsForm.shopEnabled !== false, allowSchoolAccount: settingsForm.allowSchoolAccount !== false, allowWallet: settingsForm.allowWallet !== false, updatedAtText:new Date().toISOString() };
    delete payload.id;
    try {
      if (db && !session?.demo) await setDoc(doc(db, 'products', SHOP_SETTINGS_ID), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
      else storeLocal('toss:advancedShop:products', (rows) => [{ id:SHOP_SETTINGS_ID, ...payload }, ...rows.filter((row) => row.id !== SHOP_SETTINGS_ID && row.recordType !== 'shopSettings')]);
      setMessage('Shop payment and pickup settings saved.');
    } catch (error) { setMessage(`Error: ${clean(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const sendBuyerOrderNotification = async (row, subject, body, status) => {
    if (!db || session?.demo || !clean(row?.buyerUid || row?.parentUid)) return;
    const buyerUid = clean(row.buyerUid || row.parentUid);
    const buyerRole = clean(row.buyerRole || 'parent').toLowerCase();
    await addDoc(collection(db, 'schoolMessages'), {
      recordType: 'schoolMessage',
      sessionId: clean(row.sessionId),
      senderUid: uidOf(session),
      senderRole: roleOf(session),
      senderName: clean(session?.profile?.displayName || session?.profile?.email || roleOf(session)),
      senderEmail: clean(session?.profile?.email),
      recipientRole: 'specific',
      recipientChannelRole: buyerRole,
      recipientUid: buyerUid,
      recipientAccountNo: clean(row.accountNo).toUpperCase(),
      recipientTeacherId: clean(row.teacherId || row.teacherCode),
      subject,
      body,
      status: 'sent',
      shopOrderId: clean(row.id),
      shopOrderNumber: clean(row.orderNumber),
      shopOrderStatus: clean(status),
      readBy: [uidOf(session)], starredBy: [], archivedBy: [],
      createdAtText: new Date().toISOString(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  };

  const approveOrder = async (row) => {
    if (!db || session?.demo) return setMessage('Error: Live Firebase is required to approve an order.');
    setBusy(true); setMessage('');
    try {
      const active = await activeSessionInfo();
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, 'orders', row.id);
        const orderSnap = await transaction.get(orderRef);
        if (!orderSnap.exists()) throw new Error('Order no longer exists.');
        const order = { id: row.id, ...orderSnap.data() };
        if (order.paymentMode === 'wallet') {
          const provider = clean(order.walletProvider);
          if (!['JazzCash', 'Easypaisa'].includes(provider)) throw new Error('Select a valid JazzCash or Easypaisa payment provider.');
          if (!clean(order.transactionId) || !clean(order.senderPhone) || !clean(order.receiptDataUrl)) {
            throw new Error(`${provider} receipt, Transaction ID and sender phone must be checked before approval.`);
          }
        }
        const itemRows = Array.isArray(order.items) ? order.items : [];
        if (!itemRows.length) throw new Error('Order has no products.');
        const productSnaps = [];
        let approvedItems = itemRows;
        let approvedTotal = num(order.total);
        if (order.stockDeducted !== true) {
          for (const item of itemRows) {
            const productId = clean(item.productId);
            const quantity = Math.floor(num(item.quantity));
            if (!productId || quantity < 1 || quantity > 100) throw new Error('Order contains an invalid product quantity.');
            const sourceCollection = clean(item.sourceCollection) === 'canteenItems' || productId.startsWith('CANTEEN_ITEM__') ? 'canteenItems' : 'products';
            const sourceId = sourceCollection === 'canteenItems' ? clean(item.sourceId || canteenSourceId(productId)) : clean(item.sourceId || productId);
            if (!sourceId) throw new Error('Order contains an invalid source product.');
            productSnaps.push([item, quantity, sourceCollection, sourceId, await transaction.get(doc(db, sourceCollection, sourceId))]);
          }
        }
        let ledgerRef = null; let ledgerSnap = null;
        let payrollRef = null; let payrollSnap = null;
        const parentAccountCharge = order.paymentMode === 'school-account' && order.buyerRole === 'parent' && order.feeLedgerPosted !== true;
        const teacherAccountCharge = order.paymentMode === 'school-account' && order.buyerRole === 'teacher' && order.teacherAccountPosted !== true;
        if (parentAccountCharge) {
          if (!active.id || !clean(order.accountNo)) throw new Error('Active Session or Parent AC is missing.');
          const ledgerId = `${safeDocId(active.id)}__${safeDocId(clean(order.accountNo).toUpperCase())}`;
          ledgerRef = doc(db, 'feeLedgers', ledgerId); ledgerSnap = await transaction.get(ledgerRef);
        }
        if (teacherAccountCharge) {
          const teacherRecordId = clean(order.teacherRecordId || order.teacherId || order.teacherCode);
          if (!active.id || !teacherRecordId) throw new Error('Active Session or linked Teacher record is missing.');
          const monthKey = currentPakistanMonth();
          const payrollId = `${safeDocId(active.id, 'session')}_${safeDocId(teacherRecordId, 'teacher')}_${safeDocId(monthKey, 'month')}`;
          payrollRef = doc(db, 'payroll', payrollId); payrollSnap = await transaction.get(payrollRef);
        }
        if (productSnaps.length) {
          approvedItems = productSnaps.map(([item, quantity, sourceCollection, sourceId, snap]) => {
            if (!snap.exists()) throw new Error(`${clean(item.title || 'Product')} was deleted.`);
            const source = snap.data() || {};
            const canteen = sourceCollection === 'canteenItems';
            const title = clean(canteen ? (source.name || source.title || item.title) : (source.title || item.title));
            const status = clean(source.status || 'inactive').toLowerCase();
            const price = num(source.price);
            const hasManagedStock = !canteen || (source.stock !== undefined && source.stock !== null && clean(source.stock) !== '' && Number.isFinite(Number(source.stock)));
            const stock = hasManagedStock ? num(source.stock) : 999999;
            if (status !== 'active') throw new Error(`${title || 'Product'} is not active now.`);
            if (price <= 0) throw new Error(`${title || 'Product'} does not have a valid price.`);
            if (hasManagedStock && stock < quantity) throw new Error(`${title || 'Product'} has only ${stock} in stock.`);
            return {
              productId: canteen ? canteenProductId(sourceId) : snap.id,
              sourceCollection,
              sourceId,
              unlimitedStock: !hasManagedStock,
              title,
              categoryId: canteen ? CANTEEN_CATEGORY_ID : clean(source.categoryId || item.categoryId),
              categoryName: canteen ? 'Canteen & Snacks' : clean(source.categoryName || source.category || item.categoryName),
              quality: canteen ? clean(source.category || item.quality || 'Fresh') : clean(source.quality || item.quality),
              sku: clean(source.sku || item.sku || (canteen ? `CANTEEN-${sourceId}` : '')),
              price,
              quantity,
              lineTotal: price * quantity,
            };
          });
          approvedTotal = approvedItems.reduce((sum, item) => sum + num(item.lineTotal), 0);
          if (approvedTotal <= 0) throw new Error('Order total is invalid.');
        }
        for (const [, quantity, sourceCollection, , snap] of productSnaps) {
          const source = snap.data() || {};
          const hasManagedStock = sourceCollection !== 'canteenItems' || (source.stock !== undefined && source.stock !== null && clean(source.stock) !== '' && Number.isFinite(Number(source.stock)));
          if (hasManagedStock) transaction.update(snap.ref, { stock: num(source.stock) - quantity, updatedAt: serverTimestamp(), updatedAtText: new Date().toISOString() });
        }
        let feeLedgerPosted = order.feeLedgerPosted === true;
        let teacherAccountPosted = order.teacherAccountPosted === true;
        let accountPostingReference = clean(order.accountPostingReference);
        if (parentAccountCharge) {
          const source = ledgerSnap?.exists() ? ledgerSnap.data() : {};
          const monthKey = currentPakistanMonth();
          const months = JSON.parse(JSON.stringify(source.months || {}));
          const month = months[monthKey] || { monthKey, monthLabel: pakistanMonthLabel(monthKey), monthOrder: Object.keys(months).length + 1 };
          // Shop purchases are charges. Never post them into Discount or Other/Adjustment payment.
          month.discount = num(month.discount);
          month.otherPaid = num(month.otherPaid);
          month.shop = num(month.shop) + approvedTotal;
          month.shopOrderCharges = [...(Array.isArray(month.shopOrderCharges) ? month.shopOrderCharges : []), { orderId: order.id, orderNumber: clean(order.orderNumber), amount: approvedTotal, postedAtText: new Date().toISOString() }].slice(-60);
          months[monthKey] = month;
          const recalculated = recalculateFeeMonths(months, num(source.openingBalance));
          transaction.set(ledgerRef, { sessionId: active.id, sessionName: active.name, accountNo: clean(order.accountNo).toUpperCase(), months: recalculated.months, closingBalance: recalculated.closingBalance, lastShopOrderId: order.id, lastShopOrderNumber: clean(order.orderNumber), updatedAt: serverTimestamp(), updatedAtText: new Date().toISOString() }, { merge: true });
          feeLedgerPosted = true; accountPostingReference = ledgerRef.id;
        }
        if (teacherAccountCharge) {
          const source = payrollSnap?.exists() ? payrollSnap.data() : {};
          const monthKey = currentPakistanMonth();
          const currentAdvance = num(source.advance);
          const currentShopAdvance = num(source.shopAdvance);
          const shopOrderCharges = [...(Array.isArray(source.shopOrderCharges) ? source.shopOrderCharges : []), { orderId: order.id, orderNumber: clean(order.orderNumber), amount: approvedTotal, postedAtText: new Date().toISOString() }].slice(-60);
          const patch = {
            recordType: clean(source.recordType || 'teacherShopAdvanceLedger'),
            teacherId: clean(source.teacherId || order.teacherRecordId || order.teacherId || order.teacherCode),
            teacherCode: clean(source.teacherCode || order.teacherCode || order.teacherId),
            employee: clean(source.employee || order.buyerName),
            sessionId: active.id,
            sessionName: active.name,
            month: monthKey,
            monthKey,
            monthLabel: clean(source.monthLabel || pakistanMonthLabel(monthKey)),
            advance: currentAdvance + approvedTotal,
            shopAdvance: currentShopAdvance + approvedTotal,
            shopOrderCharges,
            lastShopOrderId: order.id,
            lastShopOrderNumber: clean(order.orderNumber),
            updatedAt: serverTimestamp(),
            updatedAtText: new Date().toISOString(),
          };
          if (payrollSnap?.exists() && (source.net !== undefined || source.total !== undefined)) {
            const previousNet = num(source.net !== undefined ? source.net : source.total);
            const nextNet = Math.max(0, previousNet - approvedTotal);
            patch.net = nextNet;
            patch.total = nextNet;
            patch.balance = Math.max(0, nextNet - num(source.paid));
            patch.status = num(source.paid) >= nextNet && nextNet > 0 ? 'Paid' : num(source.paid) > 0 ? 'Partial Paid' : 'Pending';
          }
          transaction.set(payrollRef, patch, { merge: true });
          teacherAccountPosted = true; accountPostingReference = payrollRef.id;
        }
        transaction.update(orderRef, {
          items: approvedItems, total: approvedTotal,
          status: 'approved', fulfillmentStatus: 'approved', paymentStatus: order.paymentMode === 'wallet' ? 'verified' : 'account-posted',
          stockDeducted: true, feeLedgerPosted, teacherAccountPosted, accountPostingReference,
          accountPostingTarget: parentAccountCharge ? 'parent-fee-ledger-shop-charge' : teacherAccountCharge ? 'teacher-payroll-advance' : 'wallet-receipt-verified',
          discountChangedByShopOrder: false, otherAdjustmentChangedByShopOrder: false,
          settlementStatus: teacherAccountCharge ? 'deducted-from-pay-advance' : clean(order.settlementStatus),
          approvedByUid: uidOf(session), approvedByName: clean(session?.profile?.displayName), approvedAt: serverTimestamp(), approvedAtText: new Date().toISOString(), updatedAt: serverTimestamp(), updatedAtText: new Date().toISOString(),
        });
      });
      const postingText = row.paymentMode === 'school-account' && row.buyerRole === 'parent'
        ? ' Amount added to Parent Fee Card → School Shop.'
        : row.paymentMode === 'school-account' && row.buyerRole === 'teacher'
          ? ' Amount added to Teacher Pay → Advance.'
          : ' Wallet payment verified.';
      setMessage(`${clean(row.orderNumber)} approved.${postingText}`);
      await sendBuyerOrderNotification(
        row,
        `Shop Order Approved · ${clean(row.orderNumber)}`,
        `${money(row.total)} order has been approved.${postingText} School will now prepare the items for pickup.`,
        'approved'
      );
    } catch (error) { setMessage(`Error: ${clean(error?.message || error)}`); }
    finally { setBusy(false); }
  };

  const updateOrder = async (row, patch, success) => {
    setBusy(true); setMessage('');
    try {
      await updateDoc(doc(db, 'orders', row.id), { ...patch, updatedAt: serverTimestamp(), updatedAtText: new Date().toISOString() });
      setMessage(success);
      const nextStatus = clean(patch.status || row.status);
      const statusMessage = nextStatus === 'ready'
        ? `Your order ${clean(row.orderNumber)} is ready for pickup.`
        : nextStatus === 'delivered'
          ? `Your order ${clean(row.orderNumber)} has been marked delivered.`
          : nextStatus === 'rejected'
            ? `Your order ${clean(row.orderNumber)} was rejected. Reason: ${clean(patch.rejectionReason || 'Contact school office.')}`
            : '';
      if (statusMessage) await sendBuyerOrderNotification(row, `Shop Order ${statusLabel(nextStatus)} · ${clean(row.orderNumber)}`, statusMessage, nextStatus);
    }
    catch (error) { setMessage(`Error: ${clean(error?.message || error)}`); }
    finally { setBusy(false); }
  };
  const rejectOrder = async (row) => { const reason = window.prompt('Reason for rejection:'); if (reason === null) return; await updateOrder(row, { status:'rejected', fulfillmentStatus:'rejected', paymentStatus:'rejected', rejectionReason:clean(reason) }, `${clean(row.orderNumber)} rejected.`); };
  const orderRows = orders.filter((row) => row.recordType === 'schoolShopOrder' || Array.isArray(row.items));
  const approvalOrders = orderRows.filter((row) => ['payment-review','account-review'].includes(clean(row.status)));
  const walletApprovals = approvalOrders.filter((row) => row.paymentMode === 'wallet').length;
  const accountApprovals = approvalOrders.filter((row) => row.paymentMode === 'school-account').length;
  return h('div', { className: 'adv-shop-admin' },
    h('section', { className: 'adv-shop-admin-hero' }, h('div', null, h('span', null, 'OWNER / ADMIN COMMERCE'), h('h1', null, 'Advanced School Shop Setup'), h('p', null, 'Manage categories, products, stock, payment slips, fee-account orders and same/next-day pickup.')), h('button', { type:'button', disabled:busy, onClick:loadStarter }, h(Plus,{size:18}), busy ? 'Working…' : 'Load Starter Shop')),
    h('div', { className: 'adv-shop-metrics' },
      h('article', null, h(Package,null), h('strong', null, products.length), h('span', null, 'Products')),
      h('article', null, h(ShoppingBag,null), h('strong', null, categories.length), h('span', null, 'Categories')),
      h('article', null, h(Clock,null), h('strong', null, orderRows.filter((row) => !['delivered','rejected'].includes(clean(row.status))).length), h('span', null, 'Open Orders')),
      h('article', null, h(CheckCircle2,null), h('strong', null, orderRows.filter((row) => clean(row.status) === 'delivered').length), h('span', null, 'Delivered'))
    ),
    approvalOrders.length ? h('button', { type:'button', className:'adv-shop-order-alert', onClick:()=>setTab('orders') }, h(Clock,{size:20}), h('span',null,h('strong',null,`${approvalOrders.length} Purchase Approval${approvalOrders.length===1?'':'s'} Waiting`),h('small',null,`${walletApprovals} JazzCash/Easypaisa receipt · ${accountApprovals} school account`)), h(ChevronRight,{size:20})) : null,
    h('nav', { className:'adv-shop-tabs' }, ...[['products','Products'],['categories','Categories'],['orders',`Orders & Verification${approvalOrders.length ? ` (${approvalOrders.length})` : ''}`],['settings','Payment & Pickup Setup']].map(([key,label]) => h('button',{key,type:'button',className:tab===key?'active':'',onClick:()=>setTab(key)},label))),
    error ? h('div',{className:'adv-shop-error'},error) : null,
    message ? h('div',{className:message.startsWith('Error:')?'adv-shop-error':'adv-shop-info'},message) : null,
    tab === 'products' ? h('section',{className:'adv-shop-admin-section'},
      h('div',{className:'adv-shop-section-heading'},h('div',null,h('span',null,'PRODUCT CATALOG'),h('h2',null,'Products, quality, price and stock')),h('button',{type:'button',className:'adv-shop-primary',onClick:()=>{setEditingProduct(null);setProductForm(true);}},h(Plus,{size:18}),'Add Product')),
      h('div',{className:'adv-shop-admin-product-list'},...products.map((row)=>h('article',{key:row.id},h('div',{className:'adv-shop-admin-product-image'},h(ProductVisual,{product:row})),h('div',null,h('small',null,`${clean(row.categoryName||row.category)} · ${clean(row.classGroup)} · ${clean(row.quality)}`),h('h3',null,clean(row.title)),h('span',null,`${money(row.price)} · ${row.unlimitedStock===true?'Available':`Stock ${num(row.stock)}`} · ${clean(row.status)}`)),h('div',{className:'adv-shop-row-actions'},row.sourceCollection==='canteenItems'?h(Link,{to:role==='owner'?'/owner/canteen':'/portal/canteen',className:'table-button'},'Edit in Canteen'):h('button',{type:'button',onClick:()=>{setEditingProduct(row);setProductForm(true);}},'Edit'),canDelete&&row.sourceCollection!=='canteenItems'?h('button',{type:'button',className:'danger',onClick:()=>void deleteRecord(row)},h(Trash2,{size:16})):null))))
    ) : null,
    tab === 'categories' ? h('section',{className:'adv-shop-admin-section'},
      h('div',{className:'adv-shop-section-heading'},h('div',null,h('span',null,'CATEGORY SETUP'),h('h2',null,'Add unlimited shop categories'))),
      h('div',{className:'adv-shop-category-create'},h('input',{value:categoryName,onChange:(e)=>setCategoryName(e.target.value),placeholder:'New category name'}),h('input',{value:categoryDescription,onChange:(e)=>setCategoryDescription(e.target.value),placeholder:'Short description'}),h('button',{type:'button',className:'adv-shop-primary',disabled:busy,onClick:addCategory},h(Plus,{size:18}),'Add Category')),
      h('div',{className:'adv-shop-category-list'},...categories.map((row)=>h('article',{key:row.id},h('div',null,h('strong',null,clean(row.name)),h('span',null,clean(row.description))),h('div',{className:'adv-shop-row-actions'},h('button',{type:'button',onClick:()=>void toggleCategory(row)},clean(row.status)==='active'?'Hide':'Show'),canDelete?h('button',{type:'button',className:'danger',onClick:()=>void deleteRecord(row)},h(Trash2,{size:16})):null))))
    ) : null,
    tab === 'orders' ? h('section',{className:'adv-shop-admin-section'},
      h('div',{className:'adv-shop-section-heading'},h('div',null,h('span',null,'ORDER CONTROL'),h('h2',null,'Verify, approve, prepare and deliver'))),
      orderRows.length ? h('div',{className:'adv-shop-admin-orders'},...orderRows.map((row)=>h('article',{key:row.id},
        h('header',null,h('div',null,h('strong',null,clean(row.orderNumber||row.id)),h('small',null,`${clean(row.buyerName)} · ${clean(row.buyerRole).toUpperCase()} ${row.accountNo?`· ${row.accountNo}`:''}${row.teacherId?`· ${row.teacherId}`:''}`)),h('span',{className:`adv-shop-status ${clean(row.status)}`},statusLabel(row.status))),
        h('p',null,(Array.isArray(row.items)?row.items:[]).map((item)=>`${item.title}${item.quality?` (${item.quality})`:''} × ${item.quantity}`).join(' · ')),
        h('div',{className:'adv-shop-order-meta'},h('span',null,paymentLabel(row)),h('span',null,row.requestedPickup==='same-day'?'Same Day':'Next School Day'),h('strong',null,money(row.total))),
        row.receiptDataUrl ? h('a',{href:row.receiptDataUrl,target:'_blank',rel:'noreferrer',className:'adv-shop-slip-link'},h(Image,{size:18}),`Open ${clean(row.walletProvider)} Slip · TID ${clean(row.transactionId)}`) : null,
        h('div',{className:'adv-shop-order-actions'},
          ['payment-review','account-review'].includes(clean(row.status)) ? h('button',{type:'button',className:'approve',disabled:busy,onClick:()=>void approveOrder(row)},h(CheckCircle2,{size:17}),'Approve') : null,
          !['delivered','rejected'].includes(clean(row.status)) && !['payment-review','account-review'].includes(clean(row.status)) ? h('button',{type:'button',onClick:()=>void updateOrder(row,{status:'ready',fulfillmentStatus:'ready',readyAt:serverTimestamp(),readyAtText:new Date().toISOString()},`${clean(row.orderNumber)} marked Ready for Pickup.`)},'Ready') : null,
          clean(row.status)==='ready' ? h('button',{type:'button',className:'approve',onClick:()=>void updateOrder(row,{status:'delivered',fulfillmentStatus:'delivered',deliveredAt:serverTimestamp(),deliveredAtText:new Date().toISOString()},`${clean(row.orderNumber)} delivered.`)},'Delivered') : null,
          row.buyerRole==='teacher' && row.paymentMode==='school-account' && ['approved','ready','delivered'].includes(clean(row.status)) && clean(row.settlementStatus)!=='paid' ? h('button',{type:'button',onClick:()=>void updateOrder(row,{settlementStatus:'paid',settlementPaidAt:serverTimestamp(),settlementPaidAtText:new Date().toISOString()},`${clean(row.orderNumber)} teacher cash received.`)},'Cash Received') : null,
          ['payment-review','account-review'].includes(clean(row.status)) ? h('button',{type:'button',className:'danger',onClick:()=>void rejectOrder(row)},'Reject') : null
        )
      ))) : h('div',{className:'adv-shop-empty'},'No shop orders yet.')
    ) : null,
    tab === 'settings' ? h('section',{className:'adv-shop-admin-section'},
      h('div',{className:'adv-shop-section-heading'},h('div',null,h('span',null,'PAYMENT & PICKUP'),h('h2',null,'JazzCash, Easypaisa and account options'))),
      h('div',{className:'adv-shop-settings-grid'},
        h('label',null,'Shop Title',h('input',{value:clean(settingsForm.shopTitle),onChange:(e)=>setSettingsForm({...settingsForm,shopTitle:e.target.value})})),
        h('label',null,'Account Title',h('input',{value:clean(settingsForm.accountTitle),onChange:(e)=>setSettingsForm({...settingsForm,accountTitle:e.target.value})})),
        h('label',null,'JazzCash Number',h('input',{value:clean(settingsForm.jazzCashNumber),onChange:(e)=>setSettingsForm({...settingsForm,jazzCashNumber:e.target.value}),placeholder:'03xx xxxxxxx'})),
        h('label',null,'Easypaisa Number',h('input',{value:clean(settingsForm.easypaisaNumber),onChange:(e)=>setSettingsForm({...settingsForm,easypaisaNumber:e.target.value}),placeholder:'03xx xxxxxxx'})),
        h('label',null,'Order Cutoff',h('input',{type:'time',value:clean(settingsForm.orderCutoff||'12:00'),onChange:(e)=>setSettingsForm({...settingsForm,orderCutoff:e.target.value})})),
        h('label',{className:'full'},'Pickup Message',h('textarea',{value:clean(settingsForm.pickupNote),onChange:(e)=>setSettingsForm({...settingsForm,pickupNote:e.target.value})})),
        h('label',{className:'adv-shop-switch'},h('input',{type:'checkbox',checked:settingsForm.shopEnabled!==false,onChange:(e)=>setSettingsForm({...settingsForm,shopEnabled:e.target.checked})}),' Shop Open'),
        h('label',{className:'adv-shop-switch'},h('input',{type:'checkbox',checked:settingsForm.allowSchoolAccount!==false,onChange:(e)=>setSettingsForm({...settingsForm,allowSchoolAccount:e.target.checked})}),' Parent Fee / Teacher Account'),
        h('label',{className:'adv-shop-switch'},h('input',{type:'checkbox',checked:settingsForm.allowWallet!==false,onChange:(e)=>setSettingsForm({...settingsForm,allowWallet:e.target.checked})}),' JazzCash / Easypaisa')
      ),
      h('button',{type:'button',className:'adv-shop-primary',disabled:busy,onClick:saveSettings},h(Save,{size:18}),busy?'Saving…':'Save Shop Settings')
    ) : null,
    productForm ? h(ManagementProductForm,{categories,editing:editingProduct,session,onClose:()=>setProductForm(false),onSaved:()=>setMessage('Product saved.')}) : null
  );
}

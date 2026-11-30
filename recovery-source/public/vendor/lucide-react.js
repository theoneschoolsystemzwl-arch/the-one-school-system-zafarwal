import React from './react.js';

// LUCIDE_SEMANTIC_ICONS_786_V1_1
// Self-hosted, semantic SVG icon runtime. Each exported icon has its own
// geometry. The Plus icon is the only export that intentionally draws a plus.
const p=(d)=>['path',{d}];
const l=(x1,y1,x2,y2)=>['line',{x1,y1,x2,y2}];
const r=(x,y,width,height,rx=0)=>['rect',{x,y,width,height,rx}];
const c=(cx,cy,rr)=>['circle',{cx,cy,r:rr}];
const poly=(points)=>['polyline',{points}];
const polygon=(points)=>['polygon',{points}];

const nodes={
  Activity:[poly('22 12 18 12 15 21 9 3 6 12 2 12')],
  AlertTriangle:[p('M10.3 2.9 1.8 17.5A2 2 0 0 0 3.5 20.5h17a2 2 0 0 0 1.7-3L13.7 2.9a2 2 0 0 0-3.4 0Z'),l(12,9,12,13),l(12,17,12.01,17)],
  Archive:[r(3,4,18,4,1),p('M5 8v11h14V8'),l(10,12,14,12)],
  ArchiveRestore:[r(3,4,18,4,1),p('M5 8v11h14V8'),p('M9 14H6l3-3'),p('M6 14a5 5 0 0 0 8 4')],
  BadgeDollarSign:[c(12,12,9),p('M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8'),l(12,5,12,19)],
  BarChart3:[l(5,20,5,10),l(12,20,12,4),l(19,20,19,14),l(3,20,21,20)],
  Bell:[p('M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9'),p('M10 21h4')],
  BookOpen:[p('M2 5a3 3 0 0 1 3-3h5a2 2 0 0 1 2 2v16a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3Z'),p('M22 5a3 3 0 0 0-3-3h-5a2 2 0 0 0-2 2v16a2 2 0 0 1 2-2h5a3 3 0 0 1 3 3Z')],
  Building2:[r(4,3,12,18,1),p('M16 8h4v13h-4'),l(8,7,8.01,7),l(12,7,12.01,7),l(8,11,8.01,11),l(12,11,12.01,11),l(8,15,8.01,15),l(12,15,12.01,15),l(8,21,8,18),l(12,21,12,18)],
  Bus:[r(4,3,16,14,3),l(4,9,20,9),c(8,19,2),c(16,19,2),l(7,13,7.01,13),l(17,13,17.01,13)],
  CalendarDays:[r(3,5,18,16,2),l(16,3,16,7),l(8,3,8,7),l(3,10,21,10),l(8,14,8.01,14),l(12,14,12.01,14),l(16,14,16.01,14),l(8,18,8.01,18),l(12,18,12.01,18)],
  CheckCircle2:[c(12,12,9),p('m8 12 3 3 5-6')],
  ChevronRight:[poly('9 18 15 12 9 6')],
  ClipboardCheck:[r(5,4,14,17,2),p('M9 4V2h6v2'),p('m9 13 2 2 4-4')],
  Clock:[c(12,12,9),poly('12 7 12 12 16 14')],
  CloudDownload:[p('M17.5 19H8a6 6 0 0 1-.6-12A7 7 0 0 1 20 10.5 4.5 4.5 0 0 1 17.5 19Z'),l(12,11,12,17),poly('9 14 12 17 15 14')],
  Download:[l(12,3,12,15),poly('7 10 12 15 17 10'),p('M5 20h14')],
  FileBadge:[p('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h8'),poly('14 2 14 8 20 8'),c(17,17,4),p('m15.5 17 1 1 2-2')],
  FileSearch:[p('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h7'),poly('14 2 14 8 20 8'),c(15.5,15.5,3.5),l(18,18,21,21)],
  FileText:[p('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z'),poly('14 2 14 8 20 8'),l(8,13,16,13),l(8,17,16,17),l(8,9,10,9)],
  GraduationCap:[polygon('2 10 12 4 22 10 12 16 2 10'),p('M6 12v4c3 3 9 3 12 0v-4'),l(22,10,22,16)],
  HeartPulse:[p('M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l3.2-3.2'),poly('2 13 6 13 8 9 11 17 13 13 17 13')],
  IdCard:[r(3,5,18,14,2),c(8,11,2),p('M5.5 16c1-2 4-2 5 0'),l(13,10,18,10),l(13,14,18,14)],
  Image:[r(3,4,18,16,2),c(9,10,2),poly('21 15 16 10 5 20')],
  Inbox:[p('M4 4h16l2 11h-5l-2 3H9l-2-3H2Z'),l(2,15,7,15),l(17,15,22,15)],
  Info:[c(12,12,9),l(12,11,12,16),l(12,8,12.01,8)],
  Landmark:[p('M3 10h18'),p('m4 10 8-6 8 6'),l(5,10,5,19),l(10,10,10,19),l(14,10,14,19),l(19,10,19,19),l(3,21,21,21)],
  LayoutDashboard:[r(3,3,7,8,1),r(14,3,7,5,1),r(14,12,7,9,1),r(3,15,7,6,1)],
  Library:[p('M4 19V5'),p('M8 19V5'),p('M12 19V5'),p('M16 19V5'),p('M20 19 17 5'),l(2,21,22,21)],
  Link2:[p('M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2'),p('M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2')],
  LockKeyhole:[r(5,10,14,11,2),p('M8 10V7a4 4 0 0 1 8 0v3'),c(12,15,1),l(12,16,12,18)],
  LogIn:[p('M10 17l5-5-5-5'),l(15,12,3,12),p('M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5')],
  LogOut:[p('M14 8l5 4-5 4'),l(19,12,7,12),p('M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5')],
  Mail:[r(3,5,18,14,2),poly('3 7 12 13 21 7')],
  Menu:[l(4,6,20,6),l(4,12,20,12),l(4,18,20,18)],
  MessageCircle:[p('M21 11.5a8.4 8.4 0 0 1-9 8.5 9 9 0 0 1-4-.9L3 21l1.9-4a8.6 8.6 0 1 1 16.1-5.5Z')],
  Package:[polygon('12 2 21 7 12 12 3 7 12 2'),poly('3 7 3 17 12 22 21 17 21 7'),l(12,12,12,22)],
  PanelsTopLeft:[r(3,3,18,18,2),l(3,9,21,9),l(9,9,9,21)],
  PencilLine:[p('m4 16 10-10 4 4-10 10H4Z'),l(13,7,17,11),l(3,22,21,22)],
  Phone:[p('M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6.1 6.1l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9Z')],
  Plus:[l(12,5,12,19),l(5,12,19,12)],
  Printer:[p('M6 9V3h12v6'),r(6,14,12,7,1),p('M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2'),l(18,12,18.01,12)],
  QrCode:[p('M3 3h7v7H3Z'),p('M14 3h7v7h-7Z'),p('M3 14h7v7H3Z'),p('M14 14h3v3h-3Z'),p('M19 14h2v2'),p('M19 19h2v2'),p('M14 19h2v2')],
  RefreshCw:[p('M20 6v5h-5'),p('M4 18v-5h5'),p('M6.1 9a7 7 0 0 1 11.5-2.5L20 11'),p('M4 13l2.4 4.5A7 7 0 0 0 18 15')],
  Save:[p('M5 3h12l4 4v14H3V3Z'),p('M7 3v6h10V3'),r(7,14,10,7,1)],
  ScanLine:[p('M3 7V4a1 1 0 0 1 1-1h3'),p('M17 3h3a1 1 0 0 1 1 1v3'),p('M21 17v3a1 1 0 0 1-1 1h-3'),p('M7 21H4a1 1 0 0 1-1-1v-3'),l(7,12,17,12)],
  School:[p('m3 10 9-6 9 6'),p('M5 9v11h14V9'),p('M9 20v-6h6v6'),l(8,11,8.01,11),l(16,11,16.01,11)],
  Search:[c(11,11,7),l(16,16,21,21)],
  Send:[polygon('22 2 11 13 4 10 22 2'),poly('22 2 15 22 11 13')],
  Settings:[c(12,12,3),p('M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.5-2.4 1a7 7 0 0 0-1.8-1L14.5 3h-5L9 6a7 7 0 0 0-1.8 1L4.8 6 2.8 9.5 5 11a7 7 0 0 0 0 2l-2.2 1.5 2 3.5 2.4-1a7 7 0 0 0 1.8 1l.5 3h5l.5-3a7 7 0 0 0 1.8-1l2.4 1 2-3.5-2.2-1.5a7 7 0 0 0 .1-1Z')],
  ShieldCheck:[p('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z'),p('m9 12 2 2 4-4')],
  Shirt:[p('m8 3-4 2-2 5 4 2v9h12v-9l4-2-2-5-4-2a4 4 0 0 1-6 0Z')],
  ShoppingBag:[p('M6 8h12l1 13H5Z'),p('M9 8V6a3 3 0 0 1 6 0v2')],
  Sparkles:[p('m12 3 1.5 3.5L17 8l-3.5 1.5L12 13l-1.5-3.5L7 8l3.5-1.5Z'),p('m19 14 .8 1.8L22 17l-2.2 1-.8 2-1-2-2-1 2-1Z'),p('m5 14 .8 1.8L8 17l-2.2 1L5 20l-1-2-2-1 2-1Z')],
  Star:[polygon('12 2 15 8.5 22 9.3 17 14 18.5 21 12 17.5 5.5 21 7 14 2 9.3 9 8.5 12 2')],
  Trash2:[p('M3 6h18'),p('M8 6V4h8v2'),p('M19 6l-1 15H6L5 6'),l(10,10,10,17),l(14,10,14,17)],
  TrendingDown:[poly('3 7 9 13 13 9 21 17'),poly('15 17 21 17 21 11')],
  TrendingUp:[poly('3 17 9 11 13 15 21 7'),poly('15 7 21 7 21 13')],
  Upload:[l(12,21,12,9),poly('7 14 12 9 17 14'),p('M5 4h14')],
  UserCog:[c(9,8,4),p('M2 21a7 7 0 0 1 14 0'),c(18,15,2),p('M18 11v2'),p('M18 17v2'),p('M14.5 13l1.7 1'),p('M19.8 16l1.7 1')],
  Users:[c(9,8,4),p('M2 21a7 7 0 0 1 14 0'),c(17,9,3),p('M16 15a6 6 0 0 1 6 6')],
  Utensils:[p('M4 3v7a3 3 0 0 0 6 0V3'),l(7,3,7,21),p('M14 3v8a3 3 0 0 0 3 3h1v7'),p('M18 3v11')],
  WalletCards:[r(3,6,18,14,2),p('M3 10h18'),p('M16 14h3'),p('M5 6l2-3h10l2 3')],
  Wrench:[p('M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4l-3 3-3-3Z')],
  X:[l(6,6,18,18),l(18,6,6,18)],
  Zap:[polygon('13 2 3 14 11 14 10 22 21 9 13 9 13 2')]
};

function makeIcon(name,nodeList){
  return function LocalIcon({size=24,strokeWidth=2,className='',style,...rest}){
    const common={fill:'none',stroke:'currentColor',strokeWidth,strokeLinecap:'round',strokeLinejoin:'round'};
    const children=(nodeList||[]).map(([tag,attrs],index)=>React.createElement(tag,{key:index,...attrs}));
    return React.createElement('svg',{width:size,height:size,viewBox:'0 0 24 24',className,style,'aria-hidden':'true','data-lucide':name,...common,...rest},...children);
  };
}

export const Activity=makeIcon('Activity',nodes.Activity);
export const AlertTriangle=makeIcon('AlertTriangle',nodes.AlertTriangle);
export const Archive=makeIcon('Archive',nodes.Archive);
export const ArchiveRestore=makeIcon('ArchiveRestore',nodes.ArchiveRestore);
export const BadgeDollarSign=makeIcon('BadgeDollarSign',nodes.BadgeDollarSign);
export const BarChart3=makeIcon('BarChart3',nodes.BarChart3);
export const Bell=makeIcon('Bell',nodes.Bell);
export const BookOpen=makeIcon('BookOpen',nodes.BookOpen);
export const Bus=makeIcon('Bus',nodes.Bus);
export const CalendarDays=makeIcon('CalendarDays',nodes.CalendarDays);
export const CheckCircle2=makeIcon('CheckCircle2',nodes.CheckCircle2);
export const ChevronRight=makeIcon('ChevronRight',nodes.ChevronRight);
export const ClipboardCheck=makeIcon('ClipboardCheck',nodes.ClipboardCheck);
export const Clock=makeIcon('Clock',nodes.Clock);
export const CloudDownload=makeIcon('CloudDownload',nodes.CloudDownload);
export const Download=makeIcon('Download',nodes.Download);
export const FileBadge=makeIcon('FileBadge',nodes.FileBadge);
export const FileSearch=makeIcon('FileSearch',nodes.FileSearch);
export const FileText=makeIcon('FileText',nodes.FileText);
export const GraduationCap=makeIcon('GraduationCap',nodes.GraduationCap);
export const HeartPulse=makeIcon('HeartPulse',nodes.HeartPulse);
export const IdCard=makeIcon('IdCard',nodes.IdCard);
export const Image=makeIcon('Image',nodes.Image);
export const Inbox=makeIcon('Inbox',nodes.Inbox);
export const Info=makeIcon('Info',nodes.Info);
export const LayoutDashboard=makeIcon('LayoutDashboard',nodes.LayoutDashboard);
export const Library=makeIcon('Library',nodes.Library);
export const Link2=makeIcon('Link2',nodes.Link2);
export const LockKeyhole=makeIcon('LockKeyhole',nodes.LockKeyhole);
export const LogIn=makeIcon('LogIn',nodes.LogIn);
export const LogOut=makeIcon('LogOut',nodes.LogOut);
export const Mail=makeIcon('Mail',nodes.Mail);
export const Menu=makeIcon('Menu',nodes.Menu);
export const MessageCircle=makeIcon('MessageCircle',nodes.MessageCircle);
export const Package=makeIcon('Package',nodes.Package);
export const PanelsTopLeft=makeIcon('PanelsTopLeft',nodes.PanelsTopLeft);
export const PencilLine=makeIcon('PencilLine',nodes.PencilLine);
export const Phone=makeIcon('Phone',nodes.Phone);
export const Plus=makeIcon('Plus',nodes.Plus);
export const Printer=makeIcon('Printer',nodes.Printer);
export const QrCode=makeIcon('QrCode',nodes.QrCode);
export const RefreshCw=makeIcon('RefreshCw',nodes.RefreshCw);
export const Save=makeIcon('Save',nodes.Save);
export const ScanLine=makeIcon('ScanLine',nodes.ScanLine);
export const School=makeIcon('School',nodes.School);
export const Search=makeIcon('Search',nodes.Search);
export const Send=makeIcon('Send',nodes.Send);
export const Settings=makeIcon('Settings',nodes.Settings);
export const ShieldCheck=makeIcon('ShieldCheck',nodes.ShieldCheck);
export const Shirt=makeIcon('Shirt',nodes.Shirt);
export const ShoppingBag=makeIcon('ShoppingBag',nodes.ShoppingBag);
export const Sparkles=makeIcon('Sparkles',nodes.Sparkles);
export const Star=makeIcon('Star',nodes.Star);
export const Trash2=makeIcon('Trash2',nodes.Trash2);
export const Upload=makeIcon('Upload',nodes.Upload);
export const UserCog=makeIcon('UserCog',nodes.UserCog);
export const Users=makeIcon('Users',nodes.Users);
export const Utensils=makeIcon('Utensils',nodes.Utensils);
export const WalletCards=makeIcon('WalletCards',nodes.WalletCards);
export const Wrench=makeIcon('Wrench',nodes.Wrench);
export const X=makeIcon('X',nodes.X);
export const Zap=makeIcon('Zap',nodes.Zap);
export const Building2=makeIcon('Building2',nodes.Building2);
export const Landmark=makeIcon('Landmark',nodes.Landmark);
export const TrendingDown=makeIcon('TrendingDown',nodes.TrendingDown);
export const TrendingUp=makeIcon('TrendingUp',nodes.TrendingUp);

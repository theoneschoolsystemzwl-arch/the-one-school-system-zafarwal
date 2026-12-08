/* TOSS installed app view selector. Browser website intentionally remains untouched. */
(function(){
 'use strict';
 const explicit=new URLSearchParams(location.search).get('source')==='installed-app';
 const standalone=['standalone','fullscreen','minimal-ui','window-controls-overlay'].some(x=>matchMedia('(display-mode: '+x+')').matches)||navigator.standalone===true;
 const webview=/Android/i.test(navigator.userAgent)&&/;\s*wv\)/i.test(navigator.userAgent);
 let carry=false;
 try{carry=sessionStorage.getItem('toss:installed-app-view-v1')==='1'}catch(_){}
 const mobile=matchMedia('(max-width: 900px)').matches;
 if(!explicit&&!standalone&&!webview&&!carry&&!mobile)return;
 if(explicit||standalone||webview)try{sessionStorage.setItem('toss:installed-app-view-v1','1')}catch(_){}
 document.documentElement.setAttribute('data-toss-app-view','1');
 function init(){
  const root=document.getElementById('root');if(!root||document.getElementById('toss-app-bottom-nav'))return;
  const nav=document.createElement('nav');nav.id='toss-app-bottom-nav';nav.setAttribute('aria-label','App navigation');nav.hidden=true;
  const defs=[['home','⌂','Home'],['dashboard','▦','Dashboard'],['settings','⚙','Settings'],['menu','☰','All Tabs']];
  const buttons={};let links={};let toggle=null;
  for(const [key,symbol,label] of defs){
   const b=document.createElement('button');b.type='button';const icon=document.createElement('span');icon.textContent=symbol;icon.setAttribute('aria-hidden','true');b.append(icon,document.createTextNode(label));buttons[key]=b;nav.append(b);
   b.addEventListener('click',()=>{if(key==='menu'){if(toggle)toggle.click()}else if(links[key])links[key].click()});
  }
  document.body.append(nav);
  const refresh=()=>{
   const shell=root.querySelector('.app-shell');const sidebar=shell?.querySelector('.app-sidebar');toggle=shell?.querySelector('.sidebar-toggle')||null;
   nav.hidden=!shell||!sidebar||!toggle;
   if(nav.hidden)return;
   links={};const anchors=Array.from(sidebar.querySelectorAll('a[href]')).filter(a=>!a.hidden&&!a.closest('[hidden], [aria-hidden=true]')&&a.getAttribute('aria-disabled')!=='true');
   for(const [key] of defs){
    const button=buttons[key];if(key==='menu'){button.hidden=!toggle;continue;}
    const match=anchors.find(a=>{let u;try{u=new URL(a.href,location.href)}catch(_){return false}return u.origin===location.origin&&!u.search&&new RegExp('/'+key+'/?$').test(u.pathname)});
    links[key]=match;button.hidden=!match;
    if(match&&(match.classList.contains('active')||match.getAttribute('aria-current')==='page'||new URL(match.href).pathname===location.pathname))button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
   }
  };
  let queued=false;const schedule=()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;refresh()})}};
  new MutationObserver(schedule).observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['class','aria-current','href','hidden','aria-hidden','aria-disabled']});
  window.addEventListener('popstate',schedule);refresh();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

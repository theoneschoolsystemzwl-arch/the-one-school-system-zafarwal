// TOSS BUILD: V34-20260905-actual-syntax-repair | ANJUM_6_13_V66_FINANCE_MONTH_LOCK_CAMPUS_A4_STRICT_ISOLATION
import * as React from 'react';
import { Component, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.js?v=V45-FIREBASE-DEEP-FIX';

const rootElement = document.getElementById('root');
const fallback = document.getElementById('app-fallback');
const status = document.getElementById('app-status');
const detail = document.getElementById('app-error-detail');
function exposeError(error) {
  const message = String(error?.message || error || 'Unknown application error');
  window.__tossStartupError = message;
  if (typeof window.__tossShowStartupError === 'function') window.__tossShowStartupError(message);
  else console.error('TOSS startup error', error);
}
class RootErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { exposeError(error); }
  render() {
    if (this.state.error) return createElement('main', {style:{minHeight:'100vh',background:'#071018',color:'#f5f7f6',display:'grid',placeItems:'center',padding:'24px',fontFamily:'Inter,Arial,sans-serif'}},
      createElement('section',{style:{width:'min(680px,100%)',padding:'28px',border:'1px solid #ffffff24',borderRadius:'18px',background:'#0c2119',boxShadow:'0 24px 70px #0008'}},
        createElement('h1',{style:{margin:'0 0 10px',fontSize:'24px'}},'Dashboard recovery'),
        createElement('p',{style:{margin:'0 0 18px',color:'#b7c8c0',lineHeight:'1.6'}},'A dashboard section stopped unexpectedly. Your Firebase records are safe. Reload the current page to restore the application.'),
        createElement('button',{type:'button',onClick:()=>window.location.reload(),style:{border:0,borderRadius:'10px',padding:'12px 18px',background:'#f6c53a',color:'#171200',fontWeight:'800',cursor:'pointer'}},'Reload Dashboard'),
        createElement('a',{href:'/',style:{display:'inline-block',marginLeft:'12px',color:'#8ee4b8'}},'Open Home Page')
      ));
    return this.props.children;
  }
}
function ReadyGate() {
  useEffect(() => {
    window.__tossAppReady = true;
    if (fallback) fallback.remove();
    const urduPattern = /[\u0600-\u06FF\u0750-\u077F]/;
    const excluded = new Set(['SCRIPT','STYLE','CODE','PRE','INPUT','TEXTAREA','SELECT','OPTION']);
    const markUrdu = (root = document.body) => {
      if (!root) return;
      const nodes = [];
      if (root.nodeType === 1) nodes.push(root);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      let current = walker.nextNode();
      while (current) { nodes.push(current); current = walker.nextNode(); }
      nodes.forEach((element) => {
        if (!element?.tagName || excluded.has(element.tagName)) return;
        const directUrdu = Array.from(element.childNodes || []).some((node) => node.nodeType === Node.TEXT_NODE && urduPattern.test(String(node.nodeValue || '')));
        if (directUrdu) {
          element.classList.add('urdu-nastaleeq');
          element.setAttribute('lang', 'ur');
          element.setAttribute('dir', 'rtl');
        }
      });
    };
    markUrdu();

    // V786.2: keep completed admission/quick-entry fields visibly light green.
    // CSS alone is not enough because React-controlled values can change without
    // a DOM attribute update. This state engine handles typing, selects, dates,
    // loaded records and React re-renders.
    const filledFieldSelector = [
      '.admission-field input', '.admission-field select', '.admission-field textarea',
      '.quick-field input', '.quick-field select', '.quick-field textarea'
    ].join(',');
    const applyFilledFieldState = (root = document) => {
      if (!root?.querySelectorAll) return;
      root.querySelectorAll(filledFieldSelector).forEach((field) => {
        const value = String(field.value ?? '').trim();
        const hasError = field.classList.contains('field-error');
        const filled = value !== '';
        field.classList.toggle('field-complete', filled);
        if (filled && !hasError) {
          field.style.setProperty('background-color', '#dff7e8', 'important');
          field.style.setProperty('background', '#dff7e8', 'important');
          field.style.setProperty('color', '#123b25', 'important');
          field.style.setProperty('border-color', '#4fbe7a', 'important');
          field.style.setProperty('box-shadow', '0 0 0 2px rgba(79,190,122,.18), inset 0 1px rgba(255,255,255,.72)', 'important');
        } else if (!filled || hasError) {
          field.style.removeProperty('background-color');
          field.style.removeProperty('background');
          field.style.removeProperty('color');
          field.style.removeProperty('border-color');
          field.style.removeProperty('box-shadow');
        }
      });
    };
    const onFieldEvent = (event) => {
      if (event.target?.matches?.(filledFieldSelector)) applyFilledFieldState(event.target.parentElement || document);
    };
    document.addEventListener('input', onFieldEvent, true);
    document.addEventListener('change', onFieldEvent, true);
    applyFilledFieldState();

/* V786.2: re-apply completed-field state on focus/click and after React re-render. */
const keepFilledFieldGreen = (field) => {
  if (!field || !field.matches?.(filledFieldSelector)) return;
  const value = String(field.value ?? '').trim();
  const hasError = field.classList.contains('field-error');
  if (value && !hasError) {
    field.classList.add('field-complete');
    field.style.setProperty('background-color', '#dff7e8', 'important');
    field.style.setProperty('background', '#dff7e8', 'important');
    field.style.setProperty('color', '#0f3d25', 'important');
    field.style.setProperty('-webkit-text-fill-color', '#0f3d25', 'important');
    field.style.setProperty('border-color', '#2f9d5b', 'important');
    field.style.setProperty('box-shadow', '0 0 0 3px rgba(79,190,122,.22)', 'important');
  }
};
document.addEventListener('focusin', (event) => {
  const field = event.target;
  if (field?.matches?.(filledFieldSelector)) {
    keepFilledFieldGreen(field);
    requestAnimationFrame(() => keepFilledFieldGreen(field));
    setTimeout(() => keepFilledFieldGreen(field), 0);
  }
}, true);
document.addEventListener('click', (event) => {
  const field = event.target?.closest?.(filledFieldSelector);
  if (field) {
    keepFilledFieldGreen(field);
    requestAnimationFrame(() => keepFilledFieldGreen(field));
  }
}, true);


    markUrdu();
    const observer = new MutationObserver((records) => {
      records.forEach((record) => {
        record.addedNodes.forEach((node) => {
          if (node.nodeType === 1) { markUrdu(node); applyFilledFieldState(node); }
        });
        if (record.type === 'attributes' && record.target?.matches?.(filledFieldSelector)) applyFilledFieldState(record.target.parentElement || document);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'value'] });
    return () => {
      document.removeEventListener('input', onFieldEvent, true);
      document.removeEventListener('change', onFieldEvent, true);
      observer.disconnect();
    };
  }, []);
  return createElement(App);
}
try {
  if (!rootElement) throw new Error('Root element is missing.');
  createRoot(rootElement).render(createElement(React.StrictMode, null, createElement(RootErrorBoundary, null, createElement(BrowserRouter, null, createElement(ReadyGate)))));
} catch (error) { exposeError(error); }

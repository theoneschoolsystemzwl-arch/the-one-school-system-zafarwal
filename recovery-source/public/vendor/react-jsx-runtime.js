import React from './react.js';
export const Fragment=React.Fragment;
export function jsx(type,props,key){
  if(key===undefined) return React.createElement(type,props);
  const p=props?{...props,key}:{key};
  return React.createElement(type,p);
}
export const jsxs=jsx;
export const jsxDEV=jsx;

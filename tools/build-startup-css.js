"use strict";
// Extract the actual welcome-screen rules, preserving media queries and cascade.
// The full dashboard sheets can then download without delaying the first paint.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const dependencyRoot=process.env.MYTRIP_TEST_DEPENDENCIES||process.env.MYTRIP_BUILD_DEPENDENCIES;
const {JSDOM,VirtualConsole}=require(dependencyRoot?path.join(dependencyRoot,'jsdom'):'jsdom');
const file=path.join(root,'index.html'),html=fs.readFileSync(file,'utf8');
const dom=new JSDOM(html,{virtualConsole:new VirtualConsole()}),d=dom.window.document;
// Basic dialogs stay readable if an action is tapped while full styles are arriving.
const modal=d.getElementById('modalBody');
if(modal)modal.innerHTML='<form class="modal-form"><p class="form-help"></p><label>Field<input></label><label>Choice<select></select></label><textarea></textarea><div class="form-actions"><button></button></div></form>';
const targets=new Set([d.documentElement,d.body,...d.querySelectorAll('#accessScreen,#accessScreen *,#quickExpenseScreen,#quickExpenseScreen *,#modal,#modal *,.skip-link')]);
function needed(selector){
 const base=selector.replace(/::[\w-]+(?:\([^)]*\))?/g,'').replace(/:(?:hover|focus-visible|focus-within|focus|active|visited|disabled|checked)\b/g,'');
 try{return [...d.querySelectorAll(base)].some(e=>targets.has(e));}catch{return /access-|login-|tester-|quick-expense-|:root|\[data-theme/.test(selector);}
}
function extract(rules){return [...rules].map(rule=>{
 if(rule.selectorText)return needed(rule.selectorText)?rule.cssText:'';
 if(rule.cssRules){if(/^@(?:media|supports|layer)\b/.test(rule.cssText)){const inside=extract(rule.cssRules);return inside?rule.cssText.slice(0,rule.cssText.indexOf('{')+1)+inside+'}':'';}return '';}
 return /^@font-face\b/.test(rule.cssText)?rule.cssText:'';
}).join('\n');}
let css='';
for(const source of ['app.runtime.css','journey.runtime.css','mobile-accessibility.css']){
 const style=d.createElement('style');style.textContent=fs.readFileSync(path.join(root,source),'utf8');d.head.append(style);
 if(!style.sheet)throw Error('Could not parse '+source);css+=extract(style.sheet.cssRules)+'\n';style.remove();
}
const CleanCSS=require(process.env.MYTRIP_BUILD_DEPENDENCIES?path.join(process.env.MYTRIP_BUILD_DEPENDENCIES,'clean-css'):'clean-css');
css=new CleanCSS({level:1,rebase:false}).minify(css).styles;
const marker=/<style id="mytrip-startup-css">[\s\S]*?<\/style>/;
const block='<style id="mytrip-startup-css">'+css+'</style>';
let updated=marker.test(html)?html.replace(marker,block):html.replace('  <link rel="preload" href="fonts/',block+'\n  <link rel="preload" href="fonts/');
const version=fs.readFileSync(path.join(root,'app.js'),'utf8').match(/const frontendVersion = "([^"]+)"/)[1];
const config=fs.readFileSync(path.join(root,'config.js'),'utf8').replace(/<\/script/gi,'<\\/script');
const bootstrap='<script id="mytrip-bootstrap-config" data-source="config.js?v='+version+'">\n'+config+'\n</script>';
const previous=/<script id="mytrip-bootstrap-config"[^>]*>[\s\S]*?<\/script>/;
updated=previous.test(updated)?updated.replace(previous,()=>bootstrap):updated.replace(/<script defer src="config\.js\?v=[^"]+"><\/script>/,()=>bootstrap);
updated=updated.replace(/  <link rel="preload" href="config\.js\?v=[^"]+" as="script">\n/,'');
if(process.argv.includes('--check')){if(html!==updated)throw Error('Regenerate startup CSS');}else fs.writeFileSync(file,updated);
console.log('Inline opening-screen CSS: '+Buffer.byteLength(css)+' bytes; full sheets load without blocking paint.');dom.window.close();

"use strict";
// Keep maintainable sources; ship smaller, reproducible browser assets.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const dependency = name => require(process.env.MYTRIP_BUILD_DEPENDENCIES ? path.join(process.env.MYTRIP_BUILD_DEPENDENCIES, name) : name);
(async () => {
  const terser = dependency('terser'), CleanCSS = dependency('clean-css');
  const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  let browserSource = source;
  // Static compatibility styles live in JavaScript for older Android shells.
  // Compact their CSS before JS minification so phones parse fewer duplicate bytes.
  let compactedStyles=0;
  browserSource=browserSource.replace(/(style\.textContent\s*=\s*)("(?:\\.|[^"\\])*"|`[^`]*`)(;)/g,(whole,prefix,literal,suffix)=>{
    if(literal.includes("${")) return whole;
    let css;try{css=vm.runInNewContext("("+literal+")",Object.create(null),{timeout:100});}catch{return whole;}
    if(typeof css!=="string"||!css.includes("{"))return whole;
    const result=new CleanCSS({level:1,rebase:false}).minify(css);
    if(result.errors.length)throw Error(result.errors.join("\n"));
    compactedStyles++;return prefix+JSON.stringify(result.styles)+suffix;
  });
  console.log("Compacted "+compactedStyles+" embedded compatibility styles.");
  const js = await terser.minify(browserSource, {compress:{passes:1},mangle:true,format:{comments:false}});
  if (js.error) throw js.error;
  new vm.Script(js.code);
  const version = source.match(/const frontendVersion = "([^"]+)"/)[1];
  const banner = `/*! MyTrip runtime v${version} */\n`;
  const assets = {'app.runtime.js':banner + js.code + '\n'};
  for (const file of ['app.css','journey.css']) {
    // Level 1 retains rule order; no cross-rule merging or URL rebasing.
    const result = new CleanCSS({level:1,rebase:false}).minify(fs.readFileSync(path.join(root,file),'utf8'));
    if (result.errors.length) throw new Error(result.errors.join('\n'));
    assets[file.replace('.css','.runtime.css')] = banner + result.styles + '\n';
  }
  for (const [file, content] of Object.entries(assets)) {
    if (process.argv.includes('--check')) {
      if (fs.readFileSync(path.join(root,file),'utf8') !== content) throw new Error('Regenerate '+file+' with tools/build-runtime.js');
    } else fs.writeFileSync(path.join(root,file),content);
    const original = file.replace('.runtime','');
    console.log(`${file}: ${Buffer.byteLength(content)} bytes (source ${fs.statSync(path.join(root,original)).size})`);
  }
})().catch(error=>{console.error(error);process.exitCode=1;});

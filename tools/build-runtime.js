"use strict";
// Keep maintainable sources; ship smaller, reproducible browser assets.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const dependency = name => require(process.env.MYTRIP_BUILD_DEPENDENCIES ? path.join(process.env.MYTRIP_BUILD_DEPENDENCIES, name) : name);
(async () => {
  const terser = dependency('terser'), CleanCSS = dependency('clean-css');
  const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const js = await terser.minify(source, {compress:{passes:1},mangle:true,format:{comments:false}});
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

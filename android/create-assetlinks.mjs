import assert from "node:assert/strict";
const args=process.argv.slice(2);
assert(args.length>=1,"Supply at least one actual SHA-256 signing certificate fingerprint");
const fingerprints=[...new Set(args.map(s=>s.trim().toUpperCase()))];
for(const s of fingerprints) assert(/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s),"Invalid SHA-256 fingerprint: "+s);
console.log(JSON.stringify([{relation:["delegate_permission/common.handle_all_urls"],target:{namespace:"android_app",package_name:"com.sutartech.mytrip",sha256_cert_fingerprints:fingerprints}}],null,2));

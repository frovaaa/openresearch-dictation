import { readFile,writeFile } from 'node:fs/promises';
import { createHash,createPublicKey,sign } from 'node:crypto';
import path from 'node:path';
import { version,repository } from '../release-check.mjs';
const [keyFile,archive]=process.argv.slice(2);
if(!keyFile||!archive||path.basename(archive)!=='OpenResearch-Dictation-macOS-arm64.zip')
  throw Error('Usage: node scripts/sign-release.mjs /path/to/private-key.pem dist/OpenResearch-Dictation-macOS-arm64.zip');
const key=await readFile(keyFile);
const trusted=await readFile(new URL('../release-public-key.pem',import.meta.url),'utf8');
if(createPublicKey(key).export({type:'spki',format:'pem'}).trim()!==trusted.trim())throw Error('Signing key does not match the pinned public key.');
const payload=await readFile(archive);
const manifest=Buffer.from(JSON.stringify({schema:1,repository,version,asset:path.basename(archive),
  bytes:payload.length,sha256:createHash('sha256').update(payload).digest('hex')})+'\n');
await writeFile(path.join(path.dirname(archive),'update-manifest.json'),manifest);
await writeFile(path.join(path.dirname(archive),'update-manifest.ed25519'),sign(null,manifest,key));
console.log('Signed update manifest for v'+version);

// Apply the edits to the exact upstream release. Offsets refer to original UTF-8 bytes.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const edits=require('../reader/annotator-edits.json');
const original=fs.readFileSync(process.argv[2]);
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
if (digest(original)!=='ae89657562bc745c462c4f447fffabf3c5d05a35bc0b6d83f911d28a896cc30a')
  throw Error('Expected the original Annotator 0.3.9 release main.js');
let cursor=0;
const parts=[];
for(const [offset,oldText,newText] of edits) {
  const end=offset+Buffer.byteLength(oldText);
  if (cursor>offset || !original.subarray(offset,end).equals(Buffer.from(oldText))) throw Error('Unexpected reader input at '+offset);
  parts.push(original.subarray(cursor,offset),Buffer.from(newText));
  cursor=end;
}
parts.push(original.subarray(cursor));
const result=Buffer.concat(parts);
const cached=path.join(__dirname,'../reader/annotator.js');
if (process.argv[3]) fs.writeFileSync(process.argv[3],result,{flag:'wx'});
else if (!result.equals(fs.readFileSync(cached))) throw Error('Reader edits differ from cached bundle');
console.log('Reader SHA-256',digest(result));

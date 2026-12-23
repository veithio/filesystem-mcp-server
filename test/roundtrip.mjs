import crypto from "node:crypto"; import fs from "node:fs";
const U="http://fs-under-test:3001/mcp"; let id=0;
const call=async(name,args)=>{const r=await fetch(U,{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream","mcp-protocol-version":"2025-06-18"},body:JSON.stringify({jsonrpc:"2.0",id:++id,method:name==="list"?"tools/list":"tools/call",params:name==="list"?{}:{name,arguments:args}})});const t=await r.text();if(!t.includes("data: "))return {status:r.status,body:t.slice(0,120)};return JSON.parse(t.split("data: ")[1]);};
const sha=b=>crypto.createHash("sha256").update(b).digest("hex").slice(0,16);
const ok=(c,m)=>console.log((c?"PASS ":"FAIL ")+m);
const dir="/projects/share/inside";
const l=await call("list"); const wf=l.result.tools.find(t=>t.name==="write_file");
ok(wf && wf.inputSchema.properties.content_base64 && JSON.stringify(wf.inputSchema.required)==='["path"]', "write_file lists content_base64, only path required");
const bin=Buffer.concat([Buffer.from([...Array(256).keys()]), crypto.randomBytes(300*1024)]);
let r=await call("write_file",{path:dir+"/mail.msg",content_base64:bin.toString("base64")});
ok(!r.result.isError, "new binary file written");
const disk=fs.readFileSync("/share/inside/mail.msg"); ok(sha(disk)===sha(bin), `new file byte-exact (${disk.length} bytes, sha ${sha(disk)})`);
const bin2=crypto.randomBytes(120*1024);
r=await call("write_file",{path:dir+"/mail.msg",content_base64:bin2.toString("base64").replace(/(.{76})/g,"$1\n")});
ok(!r.result.isError && sha(fs.readFileSync("/share/inside/mail.msg"))===sha(bin2), "overwrite in place byte-exact (wrapped base64 accepted)");
r=await call("read_media_file",{path:dir+"/mail.msg"}); const blob=r.result.content[0].resource.blob;
ok(sha(Buffer.from(blob,"base64"))===sha(bin2), "read_media_file returns the same bytes as a blob");
r=await call("write_file",{path:dir+"/note.txt",content:"Grüße ✓\n"}); ok(!r.result.isError && fs.readFileSync("/share/inside/note.txt","utf8")==="Grüße ✓\n", "text write unchanged (UTF-8)");
r=await call("write_file",{path:dir+"/bad.bin",content_base64:"abc$def="}); ok(r.result.isError && !fs.existsSync("/share/inside/bad.bin"), "invalid base64 refused, nothing written: "+r.result.content[0].text.slice(0,60));
r=await call("write_file",{path:dir+"/both.txt",content:"x",content_base64:"eA=="}); ok(r.result.isError && !fs.existsSync("/share/inside/both.txt"), "content + content_base64 together refused");
r=await call("write_file",{path:dir+"/none.txt"}); ok(r.result.isError || r.error, "neither given refused");
r=await call("write_file",{path:"/projects/share/outside.bin",content_base64:"eA=="}); ok((r.result&&r.result.isError) && !fs.existsSync("/share/outside.bin"), "write outside the folder refused: "+(r.result.content[0].text||"").slice(0,70));
ok(!l.result.tools.some(t=>t.name.startsWith("delete_")), "no delete tool listed"); r=await call("delete_file",{path:dir+"/note.txt"}); ok((r.error||r.result?.isError) && fs.existsSync("/share/inside/note.txt"), "delete_file call refused, file still there");
// /proc/1/mem is a regular file whose first read fails with EIO, like a file on a share that is locked or gone
for(const t of ["read_text_file","read_media_file"]){r=await call(t,{path:"/proc/1/mem"}); ok(r.result?.isError && /EIO/.test(r.result.content[0].text), t+" reports a failed read instead of an empty file");}
await call("write_file",{path:dir+"/empty.txt",content:""}); r=await call("read_text_file",{path:dir+"/empty.txt"}); ok(!r.result.isError && r.result.content[0].text==="", "an empty file still reads as empty");
const MAX=25*1024*1024;
const max=crypto.randomBytes(MAX);r=await call("write_file",{path:dir+"/max.bin",content_base64:max.toString("base64")});ok(r.result&&!r.result.isError&&sha(fs.readFileSync("/share/inside/max.bin"))===sha(max),"25 MiB binary write byte-exact");
r=await call("read_media_file",{path:dir+"/max.bin"});ok(sha(Buffer.from(r.result?.content?.[0]?.resource?.blob??"","base64"))===sha(max),"25 MiB read back byte-exact"); ok(JSON.stringify(r).length<MAX*1.4, "the answer carries the file once");
fs.writeFileSync("/share/inside/over.bin",Buffer.alloc(MAX+1,"a"));fs.chmodSync("/share/inside/over.bin",0o644);
for(const t of ["read_media_file","read_text_file"]){r=await call(t,{path:dir+"/over.bin"});ok(r.result?.isError && /over the limit/.test(r.result.content[0].text), t+" over 25 MiB refused");}
r=await call("read_text_file",{path:dir+"/over.bin",head:1});ok(!r.result?.isError,"head still reads from a file over 25 MiB"); r=await call("copy_file",{source:dir+"/over.bin",destination:dir+"/over2.bin"});ok(!r.result?.isError&&fs.statSync("/share/inside/over2.bin").size===MAX+1,"copy_file works over 25 MiB");
r=await call("write_file",{path:dir+"/max.bin",content_base64:bin.toString("base64")});ok(!r.result.isError&&sha(fs.readFileSync("/share/inside/max.bin"))===sha(bin),"overwrite with a shorter file leaves no old bytes");
r=await call("write_file",{path:dir+"/big.bin",content_base64:crypto.randomBytes(MAX+1).toString("base64")}); ok(((r.result&&r.result.isError)||r.status===413) && !fs.existsSync("/share/inside/big.bin"), "over 25 MiB refused: "+JSON.stringify(r.result?r.result.content[0].text:r).slice(0,90));

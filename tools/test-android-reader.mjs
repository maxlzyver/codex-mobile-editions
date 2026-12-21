// Use only with a disposable emulator. No connection to a real desktop or account.
import { DesktopFixture } from './reading-fixture.mjs';
import { createConsole } from '../editions/windows11/server.mjs';
import { AndroidAccess } from '../editions/windows11/lib/android-access.mjs';
import { execFileSync, execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import os from 'node:os';
import { promisify } from 'node:util';
import path from 'node:path';
const out=process.env.MOBILE_UI_OUTPUT||os.tmpdir(), device=process.env.CODEX_ANDROID_QA_DEVICE;
assert.match(device,/^emulator-\d+$/);
const pkg='io.github.maxlzyver.codexmobile.preview';
const adb=(...args)=>execFileSync(process.env.ADB||'adb',['-s',device,...args],{windowsHide:true,timeout:15000,stdio:['ignore','pipe','pipe']});
const shell=line=>adb('shell',line).toString('utf8').trim();
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const shot=name=>writeFile(path.join(out,name+'.png'), adb('exec-out','screencap','-p'));
async function find(label) {
  for(let n=0;n<5;n++){
    let xml='';
    try{xml=(await promisify(execFile)(process.env.ADB,['-s',device,'shell','uiautomator dump /sdcard/reading.xml >/dev/null && cat /sdcard/reading.xml'],{windowsHide:true,timeout:10000})).stdout;}catch{}
    const row=xml.split('<node ').find(node=>node.includes('text="'+label+'"')||node.includes('content-desc="'+label+'"')||node.includes('class="'+label+'"'));
    const bounds=row?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if(bounds) return bounds.slice(1).map(Number);
    await wait(240);
  }
  if (!['粘贴配对链接','电脑端复制的配对链接','连接'].includes(label)) await shot('trouble');
  throw Error('Expected: '+label);
}
async function tap(label){const [x,y,r,b]=await find(label); shell('input tap '+ Math.floor((x+r)/2)+' '+Math.floor((y+b)/2));}
const tmp=await mkdtemp(path.join(os.tmpdir(),'mobile-reader-')), cwd=path.join(tmp,'project');
await mkdir(cwd); await mkdir(out,{recursive:true});
const desktop=new DesktopFixture(cwd);
class Bridge extends EventEmitter {
  state={connected:true,mode:'standalone'};
  async start(){return this.state;}
  async close(){}
  async request(m){
    if(m==='thread/list') return {data:[desktop.thread],nextCursor:null};
    if(m==='thread/read') return {thread:{...desktop.thread,turns:[]}};
    if(m==='model/list') return {data:[]};
    throw Error(m);
  }
}
const runtime=path.join(tmp,'state');
const app=await createConsole({port:0,host:'127.0.0.1',runtimeDir:runtime,desktop,bridge:new Bridge(),defaultCwd:cwd,tunnel:{state:{status:'stopped'},async stop(){}}});
try {
  const origin='http://127.0.0.1:'+app.port;
  adb('reverse','tcp:'+app.port,'tcp:'+app.port);
  assert.equal(shell('getprop ro.kernel.qemu'),'1');
  assert.equal(shell('pm clear '+pkg),'Success');
  const access=new AndroidAccess({runtime,sessions:app.sessions,origin:()=>origin});
  const url=origin+'/#pair='+app.sessions.newPairing('lan',origin).token+'&desktop='+access.publicIdentity();
  shell('am start -n '+pkg+'/io.github.maxlzyver.codexmobile.MainActivity');
  await tap('粘贴配对链接');
  await tap('电脑端复制的配对链接');
  try {shell("input text '"+url+"'");}catch{throw Error('Cannot fill emulator field');}
  shell('input keyevent KEYCODE_BACK');
  await tap('连接');
  for(let i=0;i<80&&!app.sessions.devices().length;i++) await wait(160);
  const pending=app.sessions.devices().find(d=>d.status==='pending'&&d.type==='android');
  assert.ok(pending,'emulator must request approval');app.sessions.change(pending.id,'controller');
  await tap('打开项目与聊天'); await wait(850); await shot('drawer');
  await find('运动记录，收起分区');
  await tap('跑步计划，展开项目'); await wait(400); await shot('folders'); await tap('周末跑步分析'); await wait(900);
  await find('最后一公里最快');
  await wait(300); await shot('reading');
  await tap('android.widget.EditText'); shell('input text pace'); await wait(800); await shot('typing');
  await find('pace'); shell('input keyevent KEYCODE_BACK');
  await tap('打开项目与聊天');
  await tap('＋   新建任务');
  await tap('打开项目与聊天'); await tap('周末跑步分析');
  await find('pace'); await find('最后一公里最快');
  await tap('发送');
  for(let n=0;n<30&&!desktop.sent.length;n++)await wait(150);
  assert.deepEqual(desktop.sent,['pace']);
  console.log('Paired, grouped, opened formatted reply, typed and sent once through encrypted Android transport.');
} finally {
  adb('reverse','--remove','tcp:'+app.port); await app.close(); await rm(tmp,{recursive:true,force:true});
}

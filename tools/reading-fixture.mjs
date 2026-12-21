import { EventEmitter } from 'node:events';
export const question = '把这次跑步的配速整理成表格。';
export const answer = [
  '## 最后一公里最快',
  '全程 **5 公里**，用时 **26 分 15 秒**。前两公里节奏平稳，最后一公里提速了 15 秒。',
  '| 路段 | 平均配速 | 心率 |',
  '| :--- | ---: | ---: |',
  '| 1–2 km | 5′32″ | 142 |',
  '| 3–4 km | 5′09″ | 151 |',
  '| 5 km | **4′53″** | 159 |',
  '',
  '平均配速按 $p = \\frac{t}{d}$ 计算。可以用下面的函数换算成秒：',
  '',
  '```python',
  'def pace(minutes, seconds, km):',
  '    return (minutes * 60 + seconds) / km',
  '```',
  '',
  '> 下次试试每公里加速 5 秒，让后半程更轻松。',
].join('\n');
export const records = [
  {id:'user',type:'userMessage',content:[{type:'text',text:question}]},
  {id:'step',type:'agentMessage',phase:'commentary',text:'正在核对各段配速。'},
  {id:'cmd',type:'commandExecution',command:'python pace.py',output:'315'},
  {id:'answer',type:'agentMessage',phase:'final_answer',text:answer},
];
export class DesktopFixture extends EventEmitter {
  state = { connected:true }; options={allowWrites:true,hostId:'local',callerThreadId:'runner'};
  tools=['list_projects','list_threads','read_thread','send_message_to_thread'].map(name=>({namespace:'codex_app',name,inputSchema:{properties:{}}}));
  sent=[];
  constructor(cwd){super();this.thread={id:'runner',title:'周末跑步分析',kind:'codex',hostId:'local',cwd,projectId:'running',status:'idle',updatedAt:1700000000};}
  async connect(){return this.state;}
  async close(){}
  async callReadOnly(tool){
    const summary=this.thread;
    const data={
      list_threads:{threads:[summary],sections:[{name:'运动记录',sectionId:'sports',itemKeys:['codex:project:running']},{name:'学习笔记',sectionId:'study',itemKeys:[]}]},
      list_projects:{projects:[{label:'跑步计划',projectId:'running',path:summary.cwd,hostId:'local',projectKind:'local'}]},
      read_thread:{thread:summary,turns:[{id:'turn',status:'completed',items:records}]}
    }[tool];
    if(!data) throw Error(tool);
    return {success:true,contentItems:[{type:'inputText',text:JSON.stringify(data)}]};
  }
  async call(tool,args){
    if(tool!=='send_message_to_thread'||args.threadId!=='runner') throw Error('Unexpected write');
    this.sent.push(args.prompt);
    return {success:true,contentItems:[{type:'inputText',text:JSON.stringify({accepted:true,turnId:'next'})}]};
  }
}

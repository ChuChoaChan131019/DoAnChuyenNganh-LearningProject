import {describe,expect,it,vi} from 'vitest';
import {CodeRunnerService} from './code-runner.service.js';
import {LearnerLessonCodeController} from './learner-lesson-code.controller.js';

describe('Server-selected execution language',()=>{
  it.each(['csharp','javascript','java'] as const)('dispatches %s without affecting other runners',async language=>{
    const runners=[{run:vi.fn()},{run:vi.fn()},{run:vi.fn()}];
    const service=new CodeRunnerService(runners[0] as never,runners[1] as never,runners[2] as never);
    await service.run('code','one\ntwo',language);
    runners.forEach((runner,i)=>expect(runner.run).toHaveBeenCalledTimes(['csharp','javascript','java'][i]===language?1:0));
    expect(()=>service.run('code','','python' as never)).toThrow();
  });
  it.each(['csharp','java'])('runs a published lesson in %s using course metadata',async language=>{
    const rows=[{id:'lesson',chapter_id:'chapter'},{id:'chapter',course_id:'course'},{id:'course',programming_language:language}];
    const chains:Array<{eq:ReturnType<typeof vi.fn>}>=[];
    const from=vi.fn(()=>{
      const row=rows.shift();const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:async()=>({data:row,error:null})};chains.push(q);return q;
    });
    const run=vi.fn(async()=>({status:'success'}));
    const controller=new LearnerLessonCodeController({getClient:()=>({from})} as never,{run} as never);
    await controller.run('course-slug','lesson',{code:'example',stdin:'hello\n'});
    expect(run).toHaveBeenCalledWith('example','hello\n',language);
    for(const q of chains)expect(q.eq).toHaveBeenCalledWith('status','published');
    expect(chains[2].eq).toHaveBeenCalledWith('slug','course-slug');
  });
  it('rejects unavailable lessons before starting a sandbox',async()=>{
    const run=vi.fn();const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:async()=>({data:null,error:null})};
    const controller=new LearnerLessonCodeController({getClient:()=>({from:()=>q})} as never,{run} as never);
    await expect(controller.run('course','draft',{code:'example'})).rejects.toMatchObject({status:404});
    expect(run).not.toHaveBeenCalled();
  });
});

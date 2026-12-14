import { describe, expect, it, vi } from 'vitest';
import { ExecutionLanguage } from '../../common/programming-language.js';
import { LearnerCodeExercisesController } from './learner-code-exercises.controller.js';
import { LearnerCodeExercisesService } from './learner-code-exercises.service.js';
import { CodeExerciseGradingService } from './code-exercise-grading.service.js';
import { CodeExercisesService } from './code-exercises.service.js';

describe('Language boundaries before Csharp runner', () => {
  const request = { user: { id: 'learner' } };
  it('rejects unknown-language run without invoking Docker or recording progress', async () => {
    const run = vi.fn();
    const recordRun = vi.fn();
    const controller = new LearnerCodeExercisesController(
      {
        findOne: async () => ({ programming_language: 'ruby' }),
        recordRun,
      } as never,
      { run } as never,
      {} as never,
    );
    await expect(
      controller.runCode('exercise', { code: 'class Main {}' }, request),
    ).rejects.toMatchObject({ status: 400 });
    expect(run).not.toHaveBeenCalled();
    expect(recordRun).not.toHaveBeenCalled();
  });
  it('records the exact revision checked before a Csharp run', async () => {
    const recordRun = vi.fn();
    const run = vi.fn(async () => ({ status: 'success' }));
    const controller = new LearnerCodeExercisesController(
      {
        findOne: async () => ({
          programming_language: 'csharp',
          published_revision: { id: 'revision-before-run' },
        }),
        recordRun,
      } as never,
      { run } as never,
      {} as never,
    );
    await controller.runCode(
      'exercise',
      { code: 'Console.WriteLine(1);', stdin: 'a\nb' },
      request,
    );
    expect(run).toHaveBeenCalledWith('Console.WriteLine(1);', 'a\nb', 'csharp');
    expect(recordRun).toHaveBeenCalledWith(
      'exercise',
      'learner',
      'revision-before-run',
    );
  });
  it.each(['public', 'all'] as const)(
    'rejects unknown-language grading mode %s before accessing tests',
    async (mode) => {
      const from = vi.fn();
      const run = vi.fn();
      const service = new CodeExerciseGradingService(
        { getClient: () => ({ from }) } as never,
        { findOne: async () => ({ programming_language: 'ruby' }) } as never,
        { run } as never,
      );
      await expect(
        service.grade('exercise', 'learner', 'class Main {}', mode, 'revision'),
      ).rejects.toMatchObject({ status: 400 });
      expect(from).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
    },
  );
  it('filters Java learner exercises in the database before pagination', async()=>{
    const rpc=vi.fn(async()=>({data:[],error:null}));
    const service=new LearnerCodeExercisesService({getClient:()=>({rpc})} as never);
    await service.findAll({programming_language:ExecutionLanguage.JAVA,limit:20},'learner');
    expect(rpc).toHaveBeenCalledWith('list_learner_code_exercises_languages',expect.objectContaining({p_language:'java',p_limit:21}));
  });
  it('copies through the source ID rather than trusting a destination or language', async () => {
    const rpc = vi.fn(async () => ({data:{id:'copy'},error:null}));
    const service = new CodeExercisesService({getClient:()=>({rpc})} as never);
    await service.copy('source', {id:'author',role:'content_manager'});
    expect(rpc).toHaveBeenCalledWith('copy_code_exercise_draft',{p_actor_id:'author',p_exercise_id:'source'});
  });
  it.each(['javascript','java'])('runs %s using verified revision metadata', async (language) => {
    const run=vi.fn(async()=>({status:'success'}));
    const controller=new LearnerCodeExercisesController({findOne:async()=>({programming_language:language,published_revision:{id:'js-revision'}}),recordRun:vi.fn()} as never,{run} as never,{} as never);
    await controller.runCode('exercise',{code:'console.log(1)'},request);
    expect(run).toHaveBeenCalledWith('console.log(1)','',language);
  });
  it('runs Python using the verified revision metadata', async () => {
    const run = vi.fn(async () => ({ status: 'success' }));
    const recordRun = vi.fn();
    const controller = new LearnerCodeExercisesController(
      { findOne: async () => ({ programming_language: 'python', published_revision: { id: 'py-revision' } }), recordRun } as never,
      { run } as never,
      {} as never,
    );
    await controller.runCode('exercise', { code: 'print(input())', stdin: 'xin chào\n' }, request);
    expect(run).toHaveBeenCalledWith('print(input())', 'xin chào\n', 'python');
    expect(recordRun).toHaveBeenCalledWith('exercise', 'learner', 'py-revision');
  });
});

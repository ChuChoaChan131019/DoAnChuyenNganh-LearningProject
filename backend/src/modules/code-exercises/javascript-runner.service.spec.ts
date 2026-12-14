import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { BadRequestException, Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  spawn: vi.fn(),
  chmod: vi.fn(),
  mkdtemp: vi.fn(),
  rm: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));
vi.mock('node:fs/promises', () => ({
  chmod: mocks.chmod,
  mkdtemp: mocks.mkdtemp,
  rm: mocks.rm,
  writeFile: mocks.writeFile,
}));
import {
  JAVASCRIPT_RUNNER_IMAGE,
  JavascriptRunnerService,
} from './javascript-runner.service.js';
import { CodeRunnerService } from './code-runner.service.js';

class DockerProcess extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  kill = vi.fn(() => {
    this.close(null);
    return true;
  });
  close(code: number | null) {
    this.stdout.end();
    this.stderr.end();
    this.emit('close', code);
  }
}

let children: DockerProcess[];
beforeEach(() => {
  vi.resetAllMocks();
  children = [];
  mocks.mkdtemp.mockResolvedValue('/unit-test/javascript-source');
  mocks.writeFile.mockResolvedValue(undefined);
  mocks.chmod.mockResolvedValue(undefined);
  mocks.rm.mockResolvedValue(undefined);
  mocks.spawn.mockImplementation((_command: string, args: string[]) => {
    const child = new DockerProcess();
    if (args[0] === 'run') children.push(child);
    return child;
  });
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function started(
  service: JavascriptRunnerService,
  code = 'console.log(1);',
  stdin = '',
) {
  const count = children.length;
  const result = service.run(code, stdin);
  for (let i = 0; i < 20 && children.length === count; i++)
    await Promise.resolve();
  expect(children).toHaveLength(count + 1);
  return { result, child: children[count] };
}

describe('JavascriptRunnerService', () => {
  it('runs main.js in the hardened Node sandbox without putting code in arguments', async () => {
    const code = 'console.log(`$(do-not-execute)`);';
    const stdin = 'Xin chào\r\n  dòng hai  \n';
    const { result, child } = await started(
      new JavascriptRunnerService(),
      code,
      stdin,
    );
    expect(child.stdin.read().toString()).toBe(stdin);
    expect(mocks.writeFile).toHaveBeenCalledOnce();
    expect(mocks.writeFile.mock.calls[0][0]).toMatch(/main\.js$/);
    expect(mocks.writeFile.mock.calls[0][1]).toBe(code);

    const [command, args, options] = mocks.spawn.mock.calls[0];
    expect(command).toBe('docker');
    expect(options).toMatchObject({ shell: false, windowsHide: true });
    expect(args.join('\n')).not.toContain(code);
    expect(args).toContain(JAVASCRIPT_RUNNER_IMAGE);
    for (const flag of [
      '--network=none',
      '--cpus=1',
      '--memory=256m',
      '--memory-swap=256m',
      '--pids-limit=64',
      '--read-only',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--user=65534:65534',
      '--pull=never',
    ])
      expect(args).toContain(flag);
    expect(args).toContain(
      'type=bind,source=/unit-test/javascript-source,target=/source,readonly',
    );
    expect(args[args.indexOf('--name') + 1]).toMatch(/^javascript-c03-/);

    child.stdout.write('ok\n');
    child.close(0);
    await expect(result).resolves.toMatchObject({
      status: 'success',
      stdout: 'ok\n',
      exit_code: 0,
    });
    expect(mocks.rm).toHaveBeenCalledOnce();
  });

  it.each([
    [0, 'success'],
    [21, 'compile_error'],
    [22, 'runtime_error'],
    [24, 'time_limit'],
    [25, 'resource_limit'],
  ] as const)('maps wrapper exit %i to %s', async (code, status) => {
    const { result, child } = await started(new JavascriptRunnerService());
    child.close(code);
    await expect(result).resolves.toMatchObject({ status });
  });

  it('recognizes a V8 heap exhaustion as a resource limit', async () => {
    const { result, child } = await started(new JavascriptRunnerService());
    child.stderr.write(
      'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n',
    );
    child.close(22);
    await expect(result).resolves.toMatchObject({ status: 'resource_limit' });
  });

  it('labels infrastructure failures with the JavaScript runtime', async () => {
    const { result, child } = await started(new JavascriptRunnerService());
    child.close(125);
    await expect(result).rejects.toThrow('JavaScript');
  });

  it('rejects empty code before allocating resources', async () => {
    await expect(new JavascriptRunnerService().run('  ')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(mocks.mkdtemp).not.toHaveBeenCalled();
  });
});

describe('CodeRunnerService', () => {
  function setup() {
    const csharp = { run: vi.fn(async () => 'csharp-result') };
    const javascript = { run: vi.fn(async () => 'javascript-result') };
    const java = { run: vi.fn(async () => 'java-result') };
    const python = { run: vi.fn(async () => 'python-result') };
    const service = new CodeRunnerService(csharp as never, javascript as never, java as never, python as never);
    return { service, csharp, javascript, java, python };
  }

  it('routes each language to its own sandbox', async () => {
    const { service, csharp, javascript, java, python } = setup();
    await expect(service.run('a', 'in', 'csharp')).resolves.toBe(
      'csharp-result',
    );
    await expect(service.run('b', 'in', 'javascript')).resolves.toBe(
      'javascript-result',
    );
    await expect(service.run('c', 'in', 'python')).resolves.toBe('python-result');
    await expect(service.run('d', 'in', 'java')).resolves.toBe('java-result');
    expect(csharp.run).toHaveBeenCalledExactlyOnceWith('a', 'in');
    expect(javascript.run).toHaveBeenCalledExactlyOnceWith('b', 'in');
    expect(python.run).toHaveBeenCalledExactlyOnceWith('c', 'in');
    expect(java.run).toHaveBeenCalledExactlyOnceWith('d', 'in');
  });

  it('rejects an unknown language', () => {
    const { service } = setup();
    expect(() => service.run('x', '', 'unknown' as never)).toThrow(
      BadRequestException,
    );
  });
});

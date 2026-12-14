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

import { PYTHON_RUNNER_IMAGE, PythonRunnerService } from './python-runner.service.js';

class DockerProcess extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  kill = vi.fn(() => { this.close(null); return true; });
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
  mocks.mkdtemp.mockResolvedValue('/unit-test/python-source');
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
afterEach(() => vi.restoreAllMocks());

async function started(code = 'print(input())', stdin = '') {
  const count = children.length;
  const result = new PythonRunnerService().run(code, stdin);
  for (let i = 0; i < 20 && children.length === count; i++) await Promise.resolve();
  expect(children).toHaveLength(count + 1);
  return { result, child: children[count] };
}

describe('PythonRunnerService', () => {
  it('runs main.py with a fixed, isolated Docker command and preserves stdin', async () => {
    const code = 'print("$(do-not-execute)")';
    const stdin = 'Xin chào\r\n';
    const { result, child } = await started(code, stdin);
    expect(child.stdin.read().toString()).toBe(stdin);
    expect(mocks.writeFile).toHaveBeenCalledOnce();
    expect(mocks.writeFile.mock.calls[0][0]).toMatch(/main\.py$/);
    expect(mocks.writeFile.mock.calls[0][1]).toBe(code);
    const [command, args, options] = mocks.spawn.mock.calls[0];
    expect(command).toBe('docker');
    expect(options).toMatchObject({ shell: false, windowsHide: true });
    expect(args.join('\n')).not.toContain(code);
    expect(args).toContain(PYTHON_RUNNER_IMAGE);
    for (const flag of ['--network=none', '--cpus=1', '--memory=256m', '--memory-swap=256m', '--pids-limit=64', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--user=65534:65534', '--pull=never']) expect(args).toContain(flag);
    expect(args).toContain('type=bind,source=/unit-test/python-source,target=/source,readonly');
    expect(args[args.indexOf('--name') + 1]).toMatch(/^python-c03-/);
    child.stdout.write('ok\n');
    child.close(0);
    await expect(result).resolves.toMatchObject({ status: 'success', stdout: 'ok\n', exit_code: 0 });
    expect(mocks.rm).toHaveBeenCalledOnce();
  });

  it.each([[21, 'compile_error'], [22, 'runtime_error'], [24, 'time_limit'], [25, 'resource_limit']] as const)('maps wrapper exit %i to %s', async (code, status) => {
    const { result, child } = await started();
    child.close(code);
    await expect(result).resolves.toMatchObject({ status });
  });

  it('maps Python MemoryError to resource_limit', async () => {
    const { result, child } = await started();
    child.stderr.write('Traceback (most recent call last):\nMemoryError\n');
    child.close(22);
    await expect(result).resolves.toMatchObject({ status: 'resource_limit' });
  });

  it('rejects empty code before allocating a sandbox', async () => {
    await expect(new PythonRunnerService().run('  ')).rejects.toBeInstanceOf(BadRequestException);
    expect(mocks.mkdtemp).not.toHaveBeenCalled();
  });
});

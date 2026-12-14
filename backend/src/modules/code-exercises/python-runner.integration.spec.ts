import { describe, expect, it } from 'vitest';
import { PythonRunnerService } from './python-runner.service.js';

// RUN_PYTHON_DOCKER_TESTS=1 after `docker pull python:3.13-slim-bookworm`.
describe.skipIf(process.env.RUN_PYTHON_DOCKER_TESTS !== '1')(
  'C03 real Docker sandbox for Python',
  () => {
    it('reads multiline UTF-8 stdin and starts each run with a fresh filesystem', async () => {
      const code = 'import sys\nprint(sys.stdin.read(), end="")\n';
      const runner = new PythonRunnerService();
      const first = await runner.run(code, 'Xin chào\n  dòng hai  \n');
      expect(first).toMatchObject({ status: 'success', stdout: 'Xin chào\n  dòng hai  \n' });
      const second = await runner.run('import os\nprint(os.path.exists("/workspace/leftover"))');
      expect(second).toMatchObject({ status: 'success', stdout: 'False\n' });
    }, 80000);

    it('reports syntax errors separately from runtime errors', async () => {
      const runner = new PythonRunnerService();
      const syntax = await runner.run('print(');
      expect(syntax.status).toBe('compile_error');
      expect(syntax.stderr).toContain('SyntaxError');
      const runtime = await runner.run('raise ValueError("boom")');
      expect(runtime.status).toBe('runtime_error');
      expect(runtime.stderr).toContain('boom');
    }, 80000);

    it('stops infinite loops and excess output', async () => {
      const runner = new PythonRunnerService();
      expect((await runner.run('while True: pass')).status).toBe('time_limit');
      expect((await runner.run('while True: print("x" * 1000)')).status).toBe('output_limit');
    }, 80000);

    it('blocks network and writes outside temporary workspace', async () => {
      const result = await new PythonRunnerService().run(
        'import socket\n' +
          'try:\n    socket.create_connection(("1.1.1.1", 80), timeout=1)\n    print("online")\n' +
          'except OSError:\n    print("offline")\n' +
          'try:\n    open("/etc/probe", "w").write("x")\n    print("writable")\n' +
          'except OSError:\n    print("read-only")\n',
      );
      expect(result).toMatchObject({ status: 'success', stdout: 'offline\nread-only\n' });
    }, 40000);
  },
);

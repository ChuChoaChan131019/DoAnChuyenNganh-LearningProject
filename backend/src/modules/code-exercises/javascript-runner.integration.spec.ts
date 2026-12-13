import { describe, expect, it } from 'vitest';
import { JavascriptRunnerService } from './javascript-runner.service.js';

// Chạy riêng với RUN_JAVASCRIPT_DOCKER_TESTS=1 sau khi
// `docker pull node:22-bookworm-slim`.
describe.skipIf(process.env.RUN_JAVASCRIPT_DOCKER_TESTS !== '1')(
  'C03 real Docker sandbox for JavaScript',
  () => {
    it('reads multiline Vietnamese stdin verbatim', async () => {
      const result = await new JavascriptRunnerService().run(
        "const [a, b] = require('fs').readFileSync(0, 'utf8').split('\\n'); console.log(`${a}|${b}`);",
        'Xin chào\n  hai dòng  \n',
      );
      expect(result).toMatchObject({
        status: 'success',
        stdout: 'Xin chào|  hai dòng  \n',
      });
    }, 40000);

    it('supports ES module syntax', async () => {
      const result = await new JavascriptRunnerService().run(
        "import { readFileSync } from 'node:fs'; console.log(readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number).reduce((s, n) => s + n, 0));",
        '2 3\n',
      );
      expect(result).toMatchObject({ status: 'success', stdout: '5\n' });
    }, 40000);

    it('reports a syntax error as a compile error', async () => {
      const result = await new JavascriptRunnerService().run('console.log( ;');
      expect(result.status).toBe('compile_error');
      expect(result.stderr).toContain('SyntaxError');
    }, 40000);

    it('reports a thrown exception as a runtime error', async () => {
      const result = await new JavascriptRunnerService().run(
        "throw new Error('boom');",
      );
      expect(result.status).toBe('runtime_error');
      expect(result.stderr).toContain('boom');
    }, 40000);

    it('stops an infinite loop', async () => {
      const result = await new JavascriptRunnerService().run('while (true) {}');
      expect(result.status).toBe('time_limit');
    }, 40000);

    it('stops unbounded memory growth', async () => {
      const result = await new JavascriptRunnerService().run(
        'const a = []; while (true) a.push(new Array(1e7).fill(1.5));',
      );
      // V8 mất 1-3 giây GC trước khi abort, sát mốc 3 giây chạy:
      // tùy tải máy, lượt chạy bị dừng vì hết heap hoặc hết giờ.
      expect(['resource_limit', 'time_limit']).toContain(result.status);
    }, 40000);

    it('has no network access', async () => {
      const result = await new JavascriptRunnerService().run(
        "fetch('http://example.com').then(() => console.log('online'), () => console.log('offline'));",
      );
      expect(result).toMatchObject({ status: 'success', stdout: 'offline\n' });
    }, 40000);
  },
);

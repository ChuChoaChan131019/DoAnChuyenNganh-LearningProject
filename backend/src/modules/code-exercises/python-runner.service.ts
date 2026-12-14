import { Injectable } from '@nestjs/common';

import {
  DockerCodeRunner,
  READ_OOM_KILLS_SCRIPT,
  type DockerRunnerConfig,
  type SandboxFile,
} from './docker-code-runner.js';

// The Debian image supplies coreutils `timeout`, which the runner protocol uses.
export const PYTHON_RUNNER_IMAGE = 'python:3.13-slim-bookworm';

// Keep this script fixed. Learner code is written to main.py, never interpolated
// into shell arguments or the Docker command line.
const RUN_SCRIPT = `
cd /workspace || exit 125
cp /source/main.py ./main.py || exit 125
${READ_OOM_KILLS_SCRIPT}
oom_before=$(read_oom_kills)

timeout -k 1s 10s python -I -S -B -X utf8 -c 'import pathlib; compile(pathlib.Path("/workspace/main.py").read_bytes(), "/workspace/main.py", "exec")' > /workspace/check.log 2>&1
check_status=$?
if [ "$check_status" -ne 0 ]; then
  cat /workspace/check.log >&2
  oom_after=$(read_oom_kills)
  if [ "$oom_after" -gt "$oom_before" ]; then
    exit 25
  fi
  if [ "$check_status" -eq 124 ] || [ "$check_status" -eq 137 ]; then
    exit 23
  fi
  exit 21
fi

timeout -k 1s 3s python -I -S -B -u -X utf8 /workspace/main.py
run_status=$?
oom_after=$(read_oom_kills)
if [ "$oom_after" -gt "$oom_before" ]; then
  echo "Chương trình vượt giới hạn bộ nhớ." >&2
  exit 25
fi
if [ "$run_status" -eq 124 ] || [ "$run_status" -eq 137 ]; then
  echo "Chương trình chạy quá thời gian cho phép." >&2
  exit 24
fi
if [ "$run_status" -ne 0 ]; then
  exit 22
fi
exit 0
`;

@Injectable()
export class PythonRunnerService extends DockerCodeRunner {
  protected readonly config: DockerRunnerConfig = {
    label: 'Python',
    image: PYTHON_RUNNER_IMAGE,
    namePrefix: 'python-c03',
    memory: '256m',
    runScript: RUN_SCRIPT,
    env: { HOME: '/tmp' },
    outOfMemoryPattern: /(?:^|\n)MemoryError(?::|\s|$)/m,
  };

  protected sourceFiles(code: string): SandboxFile[] {
    return [{ name: 'main.py', content: code }];
  }
}

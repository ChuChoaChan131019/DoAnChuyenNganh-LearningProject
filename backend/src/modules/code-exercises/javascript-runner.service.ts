import { Injectable } from '@nestjs/common';

import {
  DockerCodeRunner,
  READ_OOM_KILLS_SCRIPT,
  type DockerRunnerConfig,
  type SandboxFile,
} from './docker-code-runner.js';

// Dùng bản Debian (không phải Alpine) để có `timeout` của coreutils
// với exit code 124 ổn định như runner C#.
export const JAVASCRIPT_RUNNER_IMAGE = 'node:22-bookworm-slim';

// Script này là cố định.
// Tuyệt đối không ghép mã học viên vào script.
const RUN_SCRIPT = `
cd /workspace || exit 125

cp /source/main.js ./main.js || exit 125
${READ_OOM_KILLS_SCRIPT}
oom_before=$(read_oom_kills)

# Kiểm tra cú pháp trước, tương đương bước biên dịch của C#.
timeout -k 1s 10s node --check main.js > /workspace/check.log 2>&1
check_status=$?

if [ "$check_status" -ne 0 ]; then
  cat /workspace/check.log >&2

  if [ "$check_status" -eq 124 ] || [ "$check_status" -eq 137 ]; then
    exit 23
  fi

  exit 21
fi

timeout -k 1s 3s node --max-old-space-size=192 main.js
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
export class JavascriptRunnerService extends DockerCodeRunner {
  protected readonly config: DockerRunnerConfig = {
    label: 'JavaScript',
    image: JAVASCRIPT_RUNNER_IMAGE,
    namePrefix: 'javascript-c03',
    memory: '256m',
    runScript: RUN_SCRIPT,
    env: {
      HOME: '/tmp',
      NODE_ENV: 'production',
      NO_UPDATE_NOTIFIER: '1',
    },
    // V8 tự abort khi heap đầy, trước khi kernel OOM-kill.
    outOfMemoryPattern: /JavaScript heap out of memory/,
  };

  protected sourceFiles(code: string): SandboxFile[] {
    return [{ name: 'main.js', content: code }];
  }
}

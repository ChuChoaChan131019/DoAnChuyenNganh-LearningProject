import { Injectable } from '@nestjs/common';
import {
  DockerCodeRunner,
  READ_OOM_KILLS_SCRIPT,
  type DockerRunnerConfig,
  type SandboxFile,
} from './docker-code-runner.js';

export const JAVA_RUNNER_IMAGE = 'eclipse-temurin:21-jdk-jammy';

// Fixed commands only. Learner code is a read-only file, never shell input.
const RUN_SCRIPT = `
cd /workspace || exit 125
cp /source/Main.java ./Main.java || exit 125
mkdir /workspace/out || exit 125
${READ_OOM_KILLS_SCRIPT}
oom_before=$(read_oom_kills)
timeout -k 1s 20s javac -J-Xmx128m -J-XX:+UseSerialGC -J-XX:ActiveProcessorCount=1 -encoding UTF-8 -d /workspace/out Main.java > /workspace/build.log 2>&1
build_status=$?
if [ "$(read_oom_kills)" -gt "$oom_before" ]; then
  cat /workspace/build.log >&2
  exit 25
fi
if [ "$build_status" -ne 0 ]; then
  cat /workspace/build.log >&2
  if [ "$build_status" -eq 124 ] || [ "$build_status" -eq 137 ]; then exit 23; fi
  exit 21
fi
timeout -k 1s 3s java -Xms16m -Xmx128m -Xss256k -XX:MaxMetaspaceSize=96m -XX:ReservedCodeCacheSize=32m -XX:+UseSerialGC -XX:ActiveProcessorCount=1 -Dfile.encoding=UTF-8 -cp /workspace/out Main
run_status=$?
if [ "$(read_oom_kills)" -gt "$oom_before" ]; then exit 25; fi
if [ "$run_status" -eq 124 ] || [ "$run_status" -eq 137 ]; then exit 24; fi
if [ "$run_status" -ne 0 ]; then exit 22; fi
exit 0
`;

@Injectable()
export class JavaRunnerService extends DockerCodeRunner {
  protected readonly config: DockerRunnerConfig = {
    label: 'Java',
    image: JAVA_RUNNER_IMAGE,
    namePrefix: 'java-runner',
    memory: '512m',
    runScript: RUN_SCRIPT,
    env: { HOME: '/tmp', LANG: 'C.UTF-8' },
    outOfMemoryPattern: /java\.lang\.OutOfMemoryError|Native memory allocation .*failed/,
  };

  protected sourceFiles(code: string): SandboxFile[] {
    return [{ name: 'Main.java', content: code }];
  }
}

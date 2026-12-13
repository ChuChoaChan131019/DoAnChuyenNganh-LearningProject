import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

import { spawn } from 'node:child_process';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';

const MAX_CODE_BYTES = 64 * 1024;
const MAX_INPUT_BYTES = 16 * 1024;
const MAX_OUTPUT_BYTES = 32 * 1024;
const MAX_CONCURRENT_RUNS = 2;
const OVERALL_DEADLINE_MS = 30000;

export type CodeRunStatus =
  | 'success'
  | 'compile_error'
  | 'runtime_error'
  | 'time_limit'
  | 'resource_limit'
  | 'output_limit';

export type CodeRunResult = {
  status: CodeRunStatus;
  stdout: string;
  stderr: string;
  exit_code: number | null;
  elapsed_ms: number;
};

export type SandboxFile = {
  name: string;
  content: string;
};

/**
 * Cấu hình riêng của từng ngôn ngữ.
 *
 * Giao thức exit code của RUN_SCRIPT (dùng chung mọi ngôn ngữ):
 * - 0: thành công
 * - 21: lỗi biên dịch / lỗi cú pháp
 * - 22: lỗi khi chạy
 * - 23, 24: quá thời gian (biên dịch / chạy)
 * - 25: vượt giới hạn bộ nhớ
 */
export type DockerRunnerConfig = {
  // Tên hiển thị trong thông báo lỗi, ví dụ "C#".
  label: string;
  image: string;
  // Tiền tố cho thư mục tạm và tên container.
  namePrefix: string;
  memory: string;
  // Script cố định. Tuyệt đối không ghép mã học viên vào script.
  runScript: string;
  env: Record<string, string>;
  // Thông báo hết bộ nhớ của runtime khi nó tự abort trước kernel OOM-kill.
  outOfMemoryPattern?: RegExp;
};

// Đọc số lần OOM-kill của cgroup; dùng trong RUN_SCRIPT của mọi ngôn ngữ.
export const READ_OOM_KILLS_SCRIPT = `
read_oom_kills() {
  if [ -r /sys/fs/cgroup/memory.events ]; then
    awk '$1 == "oom_kill" { count = $2 } END { print count+0 }' /sys/fs/cgroup/memory.events
  elif [ -r /sys/fs/cgroup/memory/memory.oom_control ]; then
    awk '$1 == "oom_kill" { count = $2 } END { print count+0 }' /sys/fs/cgroup/memory/memory.oom_control
  else
    echo 0
  fi
}
`;

/**
 * Sandbox Docker dùng chung: mỗi lượt chạy là một container riêng,
 * không mạng, chỉ đọc, không đặc quyền, giới hạn CPU/RAM/tiến trình,
 * giới hạn output và thời gian tổng.
 */
export abstract class DockerCodeRunner {
  private activeRuns = 0;
  private readonly logger = new Logger(this.constructor.name);

  protected abstract readonly config: DockerRunnerConfig;

  // Các file tối thiểu được bind vào /source (chỉ đọc).
  protected abstract sourceFiles(code: string): SandboxFile[];

  async run(code: string, stdin = ''): Promise<CodeRunResult> {
    const { label } = this.config;

    if (!code.trim()) {
      throw new BadRequestException(`Mã ${label} không được để trống`);
    }

    if (Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
      throw new BadRequestException('Mã nguồn vượt quá 64 KiB');
    }

    if (Buffer.byteLength(stdin, 'utf8') > MAX_INPUT_BYTES) {
      throw new BadRequestException('Dữ liệu đầu vào vượt quá 16 KiB');
    }

    if (this.activeRuns >= MAX_CONCURRENT_RUNS) {
      throw new HttpException(
        'Hệ thống đang xử lý nhiều lượt chạy. Hãy thử lại sau.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.activeRuns++;

    let sourceDir: string | null = null;

    try {
      sourceDir = await mkdtemp(join(tmpdir(), `${this.config.namePrefix}-`));

      const dir = sourceDir;
      await Promise.all(
        this.sourceFiles(code).map((file) =>
          writeFile(join(dir, file.name), file.content, {
            encoding: 'utf8',
            mode: 0o644,
          }),
        ),
      );

      // Cho user không đặc quyền trong container đọc thư mục source.
      await chmod(sourceDir, 0o755);

      const containerName = `${this.config.namePrefix}-${randomUUID()}`;

      return await this.runContainer(sourceDir, stdin, containerName);
    } finally {
      try {
        await this.cleanupSource(sourceDir);
      } finally {
        // Cleanup thất bại cũng phải trả lại slot, không để runner kẹt 429.
        this.activeRuns--;
      }
    }
  }

  private async cleanupSource(sourceDir: string | null): Promise<void> {
    if (!sourceDir) return;
    try {
      // Retry các lỗi khóa file tạm thời trên Windows.
      await rm(sourceDir, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 100,
      });
    } catch {
      this.logger.error(
        `Không thể xóa thư mục mã nguồn tạm của lượt chạy ${this.config.label}.`,
      );
      throw new ServiceUnavailableException(
        `Không thể hoàn tất dọn môi trường chạy ${this.config.label}. Hãy thử lại sau.`,
      );
    }
  }

  private runContainer(
    sourceDir: string,
    stdin: string,
    containerName: string,
  ): Promise<CodeRunResult> {
    const { label, image, memory, runScript, env, outOfMemoryPattern } =
      this.config;

    return new Promise((resolve, reject) => {
      const startedAt = Date.now();

      let stdout = '';
      let stderr = '';
      let outputBytes = 0;
      const stdoutDecoder = new StringDecoder('utf8');
      const stderrDecoder = new StringDecoder('utf8');

      let forcedStatus: 'time_limit' | 'output_limit' | null = null;

      let finished = false;

      const args = [
        'run',
        '--rm',
        '--pull=never',
        '-i',

        '--name',
        containerName,

        '--network=none',
        '--cpus=1',
        `--memory=${memory}`,
        `--memory-swap=${memory}`,
        '--pids-limit=64',

        '--read-only',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges',
        '--user=65534:65534',

        '--tmpfs=/tmp:rw,nosuid,nodev,size=128m,mode=1777',
        '--tmpfs=/workspace:rw,nosuid,nodev,size=256m,mode=1777',

        '--mount',
        `type=bind,source=${sourceDir},target=/source,readonly`,

        // Không dùng --workdir: Docker 20.10 đặt lại quyền tmpfs /workspace
        // về 755 root khi tạo workdir, user 65534 sẽ không ghi được.
        // Script tự `cd /workspace` ngay đầu.

        ...Object.entries(env).flatMap(([key, value]) => [
          '-e',
          `${key}=${value}`,
        ]),

        image,
        '/bin/sh',
        '-c',
        runScript,
      ];

      const child = spawn('docker', args, {
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      // Buộc xóa container khi request vượt giới hạn.
      const forceRemoveContainer = () => {
        const killer = spawn('docker', ['rm', '-f', containerName], {
          shell: false,
          windowsHide: true,
          stdio: 'ignore',
        });

        killer.on('error', () => undefined);
        child.kill('SIGKILL');
      };

      // Giới hạn output ở cả stdout + stderr.
      const collectOutput = (chunk: Buffer, isError: boolean) => {
        const remaining = MAX_OUTPUT_BYTES - outputBytes;

        if (remaining > 0) {
          const kept = chunk.subarray(0, remaining);

          if (isError) {
            stderr += stderrDecoder.write(kept);
          } else {
            stdout += stdoutDecoder.write(kept);
          }
        }

        outputBytes += chunk.length;

        if (outputBytes > MAX_OUTPUT_BYTES && !forcedStatus) {
          forcedStatus = 'output_limit';
          forceRemoveContainer();
        }
      };

      child.stdout.on('data', (chunk: Buffer) => {
        collectOutput(chunk, false);
      });

      child.stderr.on('data', (chunk: Buffer) => {
        collectOutput(chunk, true);
      });

      // Chương trình kết thúc sớm có thể đóng stdin.
      child.stdin.on('error', () => undefined);

      // Truyền nguyên dữ liệu nhiều dòng, không tách thành nhiều lệnh.
      child.stdin.end(stdin);

      const timeout = setTimeout(() => {
        if (finished) return;

        forcedStatus = 'time_limit';
        forceRemoveContainer();
      }, OVERALL_DEADLINE_MS);

      child.once('error', () => {
        if (finished) return;

        finished = true;
        clearTimeout(timeout);

        reject(
          new ServiceUnavailableException(
            'Không thể khởi động Docker. Kiểm tra Docker Desktop và Docker CLI.',
          ),
        );
      });

      child.once('close', (code) => {
        if (finished) return;

        finished = true;
        clearTimeout(timeout);

        // Khi cắt output ở byte giới hạn, bỏ ký tự cuối còn thiếu byte.
        if (forcedStatus !== 'output_limit') {
          stdout += stdoutDecoder.end();
          stderr += stderrDecoder.end();
        }

        const elapsedMs = Date.now() - startedAt;

        if (forcedStatus) {
          resolve({
            status: forcedStatus,
            stdout,
            stderr:
              stderr ||
              (forcedStatus === 'time_limit'
                ? 'Lượt chạy vượt quá 30 giây.'
                : 'Chương trình xuất quá nhiều dữ liệu.'),
            exit_code: null,
            elapsed_ms: elapsedMs,
          });
          return;
        }

        // Docker CLI không chạy được hoặc không tạo được container.
        if (code === null || code === 125 || code === 126 || code === 127) {
          reject(
            new ServiceUnavailableException(
              `Docker không thể tạo container thực thi ${label}.`,
            ),
          );
          return;
        }

        let status: CodeRunStatus;

        switch (code) {
          case 0:
            status = 'success';
            break;

          case 21:
            status = 'compile_error';
            break;

          case 22:
            status = 'runtime_error';
            break;

          case 23:
          case 24:
            status = 'time_limit';
            break;

          case 25:
          case 137:
            status = 'resource_limit';
            break;

          default:
            // Lỗi chương trình đã được script ánh xạ sang mã 22.
            // Các mã ngoài giao thức (ví dụ Docker mất kết nối trả 1)
            // là lỗi hạ tầng, không phải kết quả chấm bài làm.
            reject(
              new ServiceUnavailableException(
                `Dịch vụ chạy ${label} không khả dụng.`,
              ),
            );
            return;
        }

        // Runtime có thể chặn cấp phát và abort trước khi kernel OOM-kill.
        // Chỉ tinh chỉnh kết quả đã thất bại; output không quyết định thành công.
        if (
          outOfMemoryPattern &&
          [21, 22, 23, 24].includes(code) &&
          outOfMemoryPattern.test(stderr)
        ) {
          status = 'resource_limit';
        }

        resolve({
          status,
          stdout,
          stderr,
          // Exit code của wrapper trong container,
          // không phải exit code gốc của chương trình.
          exit_code: code,
          elapsed_ms: elapsedMs,
        });
      });
    });
  }
}

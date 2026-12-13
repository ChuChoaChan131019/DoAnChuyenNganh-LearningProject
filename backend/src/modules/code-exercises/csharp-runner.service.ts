import { Injectable } from '@nestjs/common';

import {
  DockerCodeRunner,
  READ_OOM_KILLS_SCRIPT,
  type CodeRunResult,
  type CodeRunStatus,
  type DockerRunnerConfig,
  type SandboxFile,
} from './docker-code-runner.js';

export type CsharpRunStatus = CodeRunStatus;
export type CsharpRunResult = CodeRunResult;

const PROJECT_FILE = `
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
    <EnableDefaultCompileItems>false</EnableDefaultCompileItems>
    <UseSharedCompilation>false</UseSharedCompilation>
    <NuGetAudit>false</NuGetAudit>
  </PropertyGroup>
  <ItemGroup>
    <Compile Include="Program.cs" />
  </ItemGroup>
</Project>
`.trim();

const NUGET_CONFIG = `
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <packageSources>
    <clear />
  </packageSources>
</configuration>
`.trim();

// Script này là cố định.
// Tuyệt đối không ghép mã học viên vào script.
const RUN_SCRIPT = `
cd /workspace || exit 125

cp /source/Program.cs ./Program.cs || exit 125
cp /source/Runner.csproj ./Runner.csproj || exit 125
cp /source/NuGet.Config ./NuGet.Config || exit 125
${READ_OOM_KILLS_SCRIPT}
oom_before=$(read_oom_kills)

timeout -k 1s 20s sh -c '
  dotnet restore Runner.csproj --configfile NuGet.Config --ignore-failed-sources --verbosity quiet &&
  dotnet build Runner.csproj -c Release -o /workspace/out --no-restore --verbosity quiet
' > /workspace/build.log 2>&1

build_status=$?
oom_after=$(read_oom_kills)

if [ "$oom_after" -gt "$oom_before" ]; then
  cat /workspace/build.log >&2
  echo "Lượt biên dịch vượt giới hạn bộ nhớ." >&2
  exit 25
fi

if [ "$build_status" -ne 0 ]; then
  cat /workspace/build.log >&2

  if [ "$build_status" -eq 124 ] || [ "$build_status" -eq 137 ]; then
    exit 23
  fi

  exit 21
fi

timeout -k 1s 3s dotnet /workspace/out/Runner.dll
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
export class CsharpRunnerService extends DockerCodeRunner {
  protected readonly config: DockerRunnerConfig = {
    label: 'C#',
    image: 'mcr.microsoft.com/dotnet/sdk:10.0',
    namePrefix: 'csharp-c03',
    memory: '512m',
    runScript: RUN_SCRIPT,
    env: {
      HOME: '/tmp',
      DOTNET_CLI_HOME: '/tmp',
      NUGET_PACKAGES: '/tmp/nuget',
      DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1',
      DOTNET_CLI_TELEMETRY_OPTOUT: '1',
      DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE: '1',
    },
    // CLR có thể chặn cấp phát và abort trước khi kernel OOM-kill.
    outOfMemoryPattern:
      /^(?:Out of memory\.|Unhandled exception\. System\.OutOfMemoryException(?::|\r?$))/m,
  };

  protected sourceFiles(code: string): SandboxFile[] {
    return [
      { name: 'Program.cs', content: code },
      { name: 'Runner.csproj', content: PROJECT_FILE },
      { name: 'NuGet.Config', content: NUGET_CONFIG },
    ];
  }
}

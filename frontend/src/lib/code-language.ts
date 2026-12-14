export type CodeLanguage = "csharp" | "javascript" | "java" | "python";

export type CodeLanguageInfo = {
  value: CodeLanguage;
  label: string;
  fileName: string;
  memoryLimit: string;
  compileErrorLabel: string;
  runningMessage: string;
  // Gợi ý cách đọc stdin, hiển thị cho người soạn bài và học viên.
  stdinHint: string;
  starterTemplate: string;
};

export const CODE_LANGUAGES: Record<CodeLanguage, CodeLanguageInfo> = {
  csharp: {
    value: "csharp",
    label: "C#",
    fileName: "Program.cs",
    memoryLimit: "512 MB",
    compileErrorLabel: "Lỗi biên dịch",
    runningMessage: "Đang biên dịch và thực thi C#...",
    stdinHint: "Đọc dữ liệu bằng Console.ReadLine(), in kết quả bằng Console.WriteLine().",
    starterTemplate: `var line = Console.ReadLine();

// Viết lời giải của bạn tại đây
Console.WriteLine(line);
`,
  },
  java: {
    value: "java", label: "Java", fileName: "Main.java", memoryLimit: "512 MB",
    compileErrorLabel: "Lỗi biên dịch", runningMessage: "Đang biên dịch và thực thi Java...",
    stdinHint: "Java 21: dùng public class Main, không khai báo package. Đọc bằng Scanner hoặc BufferedReader; in bằng System.out.println().",
    starterTemplate: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        // Viết lời giải tại đây
    }
}
`,
  },
  javascript: {
    value: "javascript",
    label: "JavaScript",
    fileName: "main.js",
    memoryLimit: "256 MB",
    compileErrorLabel: "Lỗi cú pháp",
    runningMessage: "Đang thực thi JavaScript...",
    stdinHint:
      "Chạy bằng Node.js 22. Đọc toàn bộ dữ liệu bằng require('fs').readFileSync(0, 'utf8'), in kết quả bằng console.log().",
    starterTemplate: `const input = require('fs').readFileSync(0, 'utf8');
const lines = input.split('\\n');

// Viết lời giải của bạn tại đây
console.log(lines[0]);
`,
  },
  python: {
    value: "python",
    label: "Python",
    fileName: "main.py",
    memoryLimit: "256 MB",
    compileErrorLabel: "Lỗi cú pháp",
    runningMessage: "Đang thực thi Python...",
    stdinHint: "Chạy bằng Python 3.13. Đọc bằng input() hoặc sys.stdin.read(), in bằng print(). Chỉ hỗ trợ một tệp và thư viện chuẩn có sẵn.",
    starterTemplate: `import sys

data = sys.stdin.read().strip()

# Viết lời giải của bạn tại đây
print(data)
`,
  },
};

export const CODE_LANGUAGE_OPTIONS = Object.values(CODE_LANGUAGES);

// Dữ liệu cũ không có trường language được coi là C#.
export function codeLanguageInfo(language?: string | null): CodeLanguageInfo {
  if (language != null && language !== "csharp" && language !== "javascript" && language !== "java" && language !== "python") {
    throw new Error("Ngôn ngữ này chưa được hỗ trợ trong giao diện thực hành.");
  }
  return language == null ? CODE_LANGUAGES.csharp : CODE_LANGUAGES[language];
}

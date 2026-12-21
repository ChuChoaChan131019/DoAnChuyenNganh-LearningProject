const question = (content, answer, wrong, explanation) => ({
  content,
  explanation,
  options: [answer, ...wrong].map((text, index) => ({ text, correct: index === 0 })),
});

const lesson = (title, goals, theory, code, explanation, pitfall, questions) => ({
  title,
  duration: 20,
  code,
  questions,
  content: `## Mục tiêu
${goals.map((goal) => `- ${goal}`).join('\n')}

## Kiến thức
${theory}

## Ví dụ JavaScript

\`\`\`javascript
${code}
\`\`\`

## Giải thích
${explanation}

## Lỗi thường gặp
${pitfall}

## Tự kiểm tra
Thử thay đổi đầu vào của ví dụ, dự đoán kết quả rồi chạy lại để đối chiếu.`,
});

export const course = {
  slug: 'lap-trinh-javascript-co-ban',
  title: 'Lập trình JavaScript cơ bản: Từ cú pháp đến giải bài toán',
  description: 'Học JavaScript từ biến, kiểu dữ liệu, điều kiện, vòng lặp đến mảng, đối tượng và hàm. Khóa học có câu hỏi ôn tập, kiểm tra cuối chương và bài thực hành chạy bằng Node.js.',
  level: 'beginner',
  chapters: [
    {
      title: 'Bắt đầu với JavaScript',
      description: 'Chạy chương trình, dùng biến, số, chuỗi và nhập dữ liệu.',
      lessons: [
        lesson('Chương trình đầu tiên và console.log',
          ['Chạy một tệp JavaScript bằng Node.js.', 'In kết quả và viết chú thích.'],
          'Node.js thực thi tệp JavaScript theo thứ tự từ trên xuống. console.log ghi giá trị ra đầu ra chuẩn và tự thêm dấu xuống dòng. Dùng // cho chú thích một dòng; chú thích không được thực thi.',
          'console.log("Xin chào JavaScript");\nconsole.log(2 + 3);',
          'Dòng đầu in chuỗi, dòng sau tính 2 + 3 rồi in 5. Không đặt phép tính trong dấu nháy nếu muốn thực hiện phép cộng.',
          'console.log("2 + 3") in đúng chuỗi 2 + 3, không tính ra 5.', [
            question('console.log(2 + 3) in gì?', '5', ['2 + 3', '23', 'undefined'], 'Biểu thức số học được tính trước khi in.'),
            question('Lệnh nào in dữ liệu ra đầu ra chuẩn trong Node.js?', 'console.log()', ['input()', 'print()', 'echo()'], 'console.log là phương thức in thông dụng của JavaScript.'),
          ]),
        lesson('Biến let, const và kiểu dữ liệu',
          ['Khai báo biến bằng let và const.', 'Phân biệt number, string và boolean.'],
          'let cho phép gán lại giá trị. const yêu cầu giá trị ban đầu và không cho gán lại biến, dù thuộc tính của đối tượng const vẫn có thể thay đổi. JavaScript có kiểu động; typeof trả tên kiểu, chẳng hạn number, string hoặc boolean. Tránh var trong mã mới vì phạm vi của nó khác let và const.',
          'let score = 8;\nscore += 2;\nconst name = "An";\nconsole.log(score);\nconsole.log(typeof name);',
          'score tăng thành 10. name là chuỗi nên typeof name trả về string.',
          'Không gán lại một biến const; thao tác này gây TypeError.', [
            question('Khai báo nào cho phép gán lại biến?', 'let', ['const', 'typeof', 'class'], 'let cho phép thay đổi giá trị của biến.'),
            question('typeof "An" trả về chuỗi nào?', 'string', ['text', 'char', 'object'], 'Chuỗi trong JavaScript có kiểu string.'),
          ]),
        lesson('Nhập dữ liệu và phép toán',
          ['Đọc đầu vào chuẩn trong Node.js.', 'Chuyển chuỗi sang số trước khi tính toán.'],
          'Trong phòng thực hành, chương trình đọc stdin bằng fs.readFileSync(0, "utf8"). Kết quả đọc là chuỗi. Number chuyển chuỗi số thành number; Number("abc") trả NaN. Toán tử / chia số thực, % lấy phần dư. Dùng Number.isFinite để kiểm tra giá trị số hợp lệ khi cần.',
          'const fs = require("node:fs");\nconst input = fs.readFileSync(0, "utf8").trim();\nconst n = Number(input);\nconsole.log(n + 1);',
          'Khi đầu vào là 4, Number chuyển "4" thành 4 và chương trình in 5.',
          'Nếu viết input + 1, JavaScript nối chuỗi và cho kết quả "41" với đầu vào 4.', [
            question('Với input là "4", Number(input) + 1 bằng bao nhiêu?', '5', ['41', '4', 'NaN'], 'Number chuyển chuỗi chữ số thành number trước phép cộng.'),
            question('Toán tử nào lấy phần dư?', '%', ['/', '//', '**'], '% trả về phần dư của phép chia.'),
          ]),
      ],
    },
    {
      title: 'Điều kiện và vòng lặp',
      description: 'Viết nhánh điều kiện và lặp có kiểm soát.',
      lessons: [
        lesson('So sánh và rẽ nhánh if',
          ['Dùng so sánh nghiêm ngặt.', 'Viết nhánh if, else if, else.'],
          '=== so sánh cả giá trị lẫn kiểu, trong khi == có thể ép kiểu ngầm. if chạy khi điều kiện truthy; else if được xét nếu các nhánh trước không chạy. Để kiểm tra số nhập vào, nên chuyển dữ liệu về number trước.',
          'const score = 7;\nif (score >= 8) console.log("Giỏi");\nelse if (score >= 5) console.log("Đạt");\nelse console.log("Chưa đạt");',
          'Vì 7 không đạt ngưỡng 8 nhưng đạt ngưỡng 5, chương trình in Đạt.',
          'Đừng dùng = thay cho === trong điều kiện; = là phép gán.', [
            question('Toán tử nào so sánh cả kiểu và giá trị?', '===', ['==', '=', '>='], '=== là phép so sánh nghiêm ngặt.'),
            question('Với score = 7 trong ví dụ, kết quả là gì?', 'Đạt', ['Giỏi', 'Chưa đạt', '7'], 'Nhánh else if được chọn vì 7 >= 5.'),
          ]),
        lesson('Vòng lặp for',
          ['Lặp theo số lần biết trước.', 'Hiểu điểm bắt đầu và điều kiện dừng.'],
          'for gồm khởi tạo, điều kiện và bước cập nhật. Biến đếm thường bắt đầu từ 0 khi duyệt mảng. Điều kiện i < n chạy với các giá trị 0 đến n - 1; dùng i <= n sẽ chạy thêm một lần.',
          'let sum = 0;\nfor (let i = 1; i <= 4; i++) sum += i;\nconsole.log(sum);',
          'Vòng lặp cộng lần lượt 1, 2, 3, 4 nên tổng bằng 10.',
          'Không quên cập nhật biến đếm; điều kiện dừng sai có thể làm vòng lặp chạy mãi.', [
            question('for (let i = 0; i < 3; i++) chạy thân vòng lặp bao nhiêu lần?', '3', ['2', '4', '0'], 'i nhận các giá trị 0, 1 và 2.'),
            question('Tổng 1 + 2 + 3 + 4 bằng bao nhiêu?', '10', ['6', '9', '11'], 'Ví dụ cộng bốn số từ 1 đến 4.'),
          ]),
        lesson('Vòng lặp while và break',
          ['Dùng while khi chưa biết trước số lần lặp.', 'Dừng vòng lặp đúng thời điểm.'],
          'while kiểm tra điều kiện trước mỗi lượt. break thoát vòng lặp ngay; continue bỏ qua phần còn lại của lượt hiện tại. Khi dùng continue, vẫn phải bảo đảm biến điều khiển được cập nhật để tránh lặp vô hạn.',
          'let n = 8;\nlet count = 0;\nwhile (n > 1) { n = Math.floor(n / 2); count++; }\nconsole.log(count);',
          '8 lần lượt thành 4, 2, 1; vòng lặp thực hiện 3 lần.',
          'Thiếu bước thay đổi n sẽ khiến điều kiện n > 1 luôn đúng.', [
            question('while kiểm tra điều kiện vào lúc nào?', 'Trước mỗi lượt lặp', ['Sau mỗi lượt lặp', 'Chỉ một lần', 'Sau lệnh break'], 'while là vòng lặp kiểm tra điều kiện trước.'),
            question('break có tác dụng gì?', 'Thoát vòng lặp', ['Bỏ qua một lượt', 'Khởi động lại', 'Tăng biến đếm'], 'break kết thúc vòng lặp chứa nó.'),
          ]),
      ],
    },
    {
      title: 'Mảng, chuỗi và đối tượng',
      description: 'Lưu trữ và xử lý các tập dữ liệu phổ biến.',
      lessons: [
        lesson('Mảng và chỉ số',
          ['Tạo mảng và truy cập phần tử.', 'Duyệt mảng bằng vòng lặp.'],
          'Mảng JavaScript lưu danh sách giá trị, chỉ số bắt đầu từ 0. length cho số phần tử; phần tử ở vị trí cuối có chỉ số length - 1. Truy cập ngoài phạm vi trả undefined. push thêm phần tử vào cuối mảng.',
          'const numbers = [3, 5, 7];\nnumbers.push(9);\nconsole.log(numbers[0]);\nconsole.log(numbers.length);',
          'Phần tử đầu là 3; sau push, mảng có bốn phần tử.',
          'numbers[numbers.length] không phải phần tử cuối mà nằm ngoài mảng.', [
            question('Chỉ số của phần tử đầu tiên trong mảng là gì?', '0', ['1', '-1', 'length'], 'Mảng JavaScript bắt đầu từ chỉ số 0.'),
            question('push(9) tác động thế nào?', 'Thêm 9 vào cuối mảng', ['Xóa 9', 'Thêm 9 vào đầu', 'Sắp xếp mảng'], 'push thêm phần tử vào cuối.'),
          ]),
        lesson('Xử lý chuỗi',
          ['Dùng length và các phương thức chuỗi.', 'Phân biệt chuỗi và mảng.'],
          'Chuỗi có length và có thể truy cập ký tự bằng chỉ số. trim loại bỏ khoảng trắng ở hai đầu, split tách chuỗi theo dấu phân cách, toLowerCase chuyển chữ hoa thành chữ thường. Các phương thức này trả chuỗi hoặc mảng mới; chuỗi ban đầu không bị sửa tại chỗ.',
          'const text = "  JS,Node  ".trim();\nconst words = text.split(",");\nconsole.log(words[0]);\nconsole.log(words.length);',
          'trim tạo "JS,Node"; split tạo mảng gồm "JS" và "Node".',
          'split(",") chỉ tách tại dấu phẩy, không tự bỏ khoảng trắng trong từng phần.', [
            question('trim() loại bỏ gì?', 'Khoảng trắng ở hai đầu', ['Mọi khoảng trắng', 'Dấu phẩy', 'Ký tự đầu'], 'trim chỉ loại bỏ khoảng trắng đầu và cuối.'),
            question('"a,b".split(",") tạo ra mấy phần tử?', '2', ['1', '3', '0'], 'Dấu phẩy phân chia chuỗi thành hai phần.'),
          ]),
        lesson('Đối tượng, Set và Map',
          ['Lưu các thuộc tính có tên bằng object.', 'Dùng Set cho giá trị duy nhất.'],
          'Object lưu cặp khóa và giá trị; có thể đọc bằng obj.key hoặc obj["key"]. Set giữ giá trị duy nhất, phù hợp khi cần loại trùng. Map là cấu trúc khóa–giá trị có thể dùng nhiều kiểu khóa. Object.entries trả mảng các cặp thuộc tính của đối tượng.',
          'const student = { name: "An", score: 8 };\nconst unique = new Set([1, 1, 2]);\nconsole.log(student.name);\nconsole.log(unique.size);',
          'student.name là An; Set chỉ có 1 và 2 nên size bằng 2.',
          'Set dùng thuộc tính size, không dùng length như mảng.', [
            question('new Set([1, 1, 2]).size bằng bao nhiêu?', '2', ['1', '3', '0'], 'Set chỉ lưu các giá trị duy nhất.'),
            question('Cách nào đọc thuộc tính name của object student?', 'student.name', ['student[0]', 'student->name', 'student::name'], 'Dấu chấm truy cập thuộc tính đã biết tên.'),
          ]),
      ],
    },
    {
      title: 'Hàm và giải bài toán',
      description: 'Tách chương trình thành hàm và giải các bài toán nhỏ có kiểm tra trường hợp biên.',
      lessons: [
        lesson('Định nghĩa hàm và return',
          ['Viết hàm có tham số.', 'Phân biệt return và console.log.'],
          'function định nghĩa hàm. return kết thúc lời gọi và trả giá trị để biểu thức bên ngoài tiếp tục sử dụng. console.log chỉ in ra màn hình; nếu hàm không return, giá trị trả về mặc định là undefined.',
          'function square(n) { return n * n; }\nconsole.log(square(4) + 1);',
          'square(4) trả về 16; biểu thức cộng thêm 1 rồi in 17.',
          'Thay return bằng console.log trong square khiến phép cộng dùng undefined và cho NaN.', [
            question('Hàm không có return trả về gì?', 'undefined', ['0', 'null', 'false'], 'JavaScript mặc định trả undefined.'),
            question('square(4) + 1 trong ví dụ bằng bao nhiêu?', '17', ['16', '5', 'NaN'], 'square trả 16 rồi cộng 1.'),
          ]),
        lesson('Hàm mũi tên và phương thức mảng',
          ['Viết arrow function ngắn gọn.', 'Dùng map và filter đúng mục đích.'],
          'Arrow function là cú pháp định nghĩa hàm. map tạo mảng mới bằng cách biến đổi từng phần tử; filter giữ các phần tử thỏa điều kiện. Cả hai không sửa mảng gốc. Với thân hàm một biểu thức, giá trị được trả về ngầm; với ngoặc nhọn, cần viết return.',
          'const nums = [1, 2, 3, 4];\nconst evens = nums.filter(n => n % 2 === 0);\nconsole.log(evens.join(" "));',
          'filter giữ 2 và 4; join ghép hai giá trị bằng một dấu cách.',
          'Viết n => { n * 2 } không trả giá trị; cần n => n * 2 hoặc n => { return n * 2; }.', [
            question('Phương thức nào giữ phần tử thỏa điều kiện?', 'filter', ['map', 'join', 'push'], 'filter trả về mảng gồm các phần tử thỏa điều kiện.'),
            question('map có sửa mảng gốc không?', 'Không', ['Có', 'Chỉ với số', 'Chỉ khi mảng rỗng'], 'map tạo mảng mới.'),
          ]),
        lesson('Giải bài toán số nguyên tố',
          ['Kiểm tra số nguyên tố.', 'Xử lý đúng 0, 1 và số âm.'],
          'Số nguyên tố là số nguyên lớn hơn 1, chỉ chia hết cho 1 và chính nó. Chỉ cần thử ước từ 2 đến căn bậc hai của n. Điều kiện d * d <= n tránh tính căn và chính xác với số nguyên nhỏ thông dụng. Nếu n nhỏ hơn 2, kết quả phải là false.',
          'function isPrime(n) {\n  if (n < 2) return false;\n  for (let d = 2; d * d <= n; d++) {\n    if (n % d === 0) return false;\n  }\n  return true;\n}\nconsole.log(isPrime(17));',
          '17 không chia hết cho 2, 3 hoặc 4 nên hàm trả true.',
          'Đừng coi 1 là số nguyên tố; khi kiểm tra số chính phương phải gồm ước bằng căn bậc hai.', [
            question('Số 1 có phải số nguyên tố không?', 'Không', ['Có', 'Chỉ khi là số lẻ', 'Không xác định'], 'Số nguyên tố phải lớn hơn 1.'),
            question('Khi kiểm tra 9, có cần thử ước 3 không?', 'Có', ['Không', 'Chỉ thử 2', 'Chỉ thử 9'], '3 là căn bậc hai của 9 và là một ước.'),
          ]),
      ],
    },
  ],
};

const exercise = (chapter, lessonIndex, title, objective, inputFormat, outputFormat, starter, solution, cases, explanation) => ({
  chapter,
  lesson: lessonIndex,
  title,
  objective,
  description: objective,
  difficulty: 'easy',
  inputFormat,
  outputFormat,
  starter,
  solution,
  cases,
  explanation,
});

const read = 'const fs = require("node:fs");\nconst input = fs.readFileSync(0, "utf8").trim();';

export const exercises = [
  exercise(0, 2, 'Tổng hai số nguyên', 'Đọc hai số nguyên và in tổng của chúng.', 'Hai số nguyên a và b cách nhau bởi khoảng trắng.', 'Một số nguyên là a + b.',
    `${read}\n// Tách và chuyển hai số trước khi cộng.`,
    `${read}\nconst [a, b] = input.split(/\\s+/).map(Number);\nconsole.log(a + b);`,
    [['2 3\n', '5\n'], ['-7 4\n', '-3\n'], ['0 0\n', '0\n'], ['100 900\n', '1000\n']],
    'split tách hai giá trị; map(Number) chuyển chuỗi thành số để + thực hiện phép cộng.'),
  exercise(0, 2, 'Chu vi hình chữ nhật', 'Tính chu vi từ chiều dài và chiều rộng nguyên dương.', 'Hai số nguyên dương a và b.', 'Một số nguyên là 2 × (a + b).',
    `${read}\n// Tính chu vi và in kết quả.`,
    `${read}\nconst [a, b] = input.split(/\\s+/).map(Number);\nconsole.log(2 * (a + b));`,
    [['3 5\n', '16\n'], ['1 1\n', '4\n'], ['100 2\n', '204\n']],
    'Cộng hai cạnh kề rồi nhân đôi.'),
  exercise(1, 0, 'Phân loại điểm', 'In Giỏi nếu điểm từ 8, Đạt nếu từ 5, còn lại in Chưa đạt.', 'Một số nguyên từ 0 đến 10.', 'Một trong ba chuỗi Giỏi, Đạt, Chưa đạt.',
    `${read}\nconst score = Number(input);\n// Viết điều kiện tại đây.`,
    `${read}\nconst score = Number(input);\nif (score >= 8) console.log("Giỏi");\nelse if (score >= 5) console.log("Đạt");\nelse console.log("Chưa đạt");`,
    [['9\n', 'Giỏi\n'], ['8\n', 'Giỏi\n'], ['5\n', 'Đạt\n'], ['4\n', 'Chưa đạt\n'], ['0\n', 'Chưa đạt\n']],
    'Xét ngưỡng lớn trước để các nhánh không chồng lấn.'),
  exercise(1, 1, 'Tổng từ 1 đến n', 'Tính tổng các số nguyên từ 1 đến n.', 'Một số nguyên dương n.', 'Tổng 1 + 2 + ... + n.',
    `${read}\nconst n = Number(input);\n// Tính tổng bằng vòng lặp.`,
    `${read}\nconst n = Number(input);\nlet sum = 0;\nfor (let i = 1; i <= n; i++) sum += i;\nconsole.log(sum);`,
    [['4\n', '10\n'], ['1\n', '1\n'], ['10\n', '55\n'], ['100\n', '5050\n']],
    'Vòng lặp cộng tất cả số từ 1 đến n.'),
  exercise(2, 0, 'Số lớn nhất trong dãy', 'Tìm giá trị lớn nhất trong một dãy số nguyên.', 'Dòng đầu là n, dòng sau gồm n số nguyên.', 'Giá trị lớn nhất.',
    `${read}\nconst values = input.split(/\\s+/).map(Number);\n// values[0] là n.`,
    `${read}\nconst values = input.split(/\\s+/).map(Number);\nconst n = values[0];\nlet max = values[1];\nfor (let i = 2; i <= n; i++) if (values[i] > max) max = values[i];\nconsole.log(max);`,
    [['3\n2 9 4\n', '9\n'], ['1\n-5\n', '-5\n'], ['4\n-7 -2 -9 -3\n', '-2\n'], ['5\n0 0 0 0 0\n', '0\n']],
    'Khởi tạo max bằng phần tử đầu thay vì 0 để xử lý đúng dãy toàn số âm.'),
  exercise(2, 2, 'Đếm giá trị khác nhau', 'Đếm số giá trị phân biệt trong dãy số nguyên.', 'Dòng đầu là n, dòng sau gồm n số nguyên.', 'Số lượng giá trị khác nhau.',
    `${read}\nconst values = input.split(/\\s+/).map(Number);\n// Dùng Set để loại trùng.`,
    `${read}\nconst values = input.split(/\\s+/).map(Number);\nconst n = values[0];\nconsole.log(new Set(values.slice(1, n + 1)).size);`,
    [['5\n1 2 1 3 2\n', '3\n'], ['1\n-1\n', '1\n'], ['4\n0 0 0 0\n', '1\n'], ['4\n-2 -1 0 1\n', '4\n']],
    'Set loại giá trị lặp; size là số phần tử còn lại.'),
  exercise(3, 0, 'Tính giai thừa', 'Viết hàm tính n! với 0 ≤ n ≤ 12.', 'Một số nguyên n từ 0 đến 12.', 'Giá trị n!.',
    `${read}\nconst n = Number(input);\n// Viết hàm factorial và in kết quả.`,
    `${read}\nconst n = Number(input);\nfunction factorial(value) { let result = 1; for (let i = 2; i <= value; i++) result *= i; return result; }\nconsole.log(factorial(n));`,
    [['0\n', '1\n'], ['1\n', '1\n'], ['5\n', '120\n'], ['10\n', '3628800\n']],
    'Tích rỗng của 0! bằng 1; nhân lần lượt từ 2 đến n.'),
  exercise(3, 2, 'Kiểm tra số nguyên tố', 'In YES nếu n là số nguyên tố, ngược lại in NO.', 'Một số nguyên n.', 'YES hoặc NO.',
    `${read}\nconst n = Number(input);\n// Viết hàm kiểm tra số nguyên tố.`,
    `${read}\nconst n = Number(input);\nfunction isPrime(value) { if (value < 2) return false; for (let d = 2; d * d <= value; d++) if (value % d === 0) return false; return true; }\nconsole.log(isPrime(n) ? "YES" : "NO");`,
    [['17\n', 'YES\n'], ['1\n', 'NO\n'], ['9\n', 'NO\n'], ['2\n', 'YES\n'], ['-3\n', 'NO\n']],
    'Số nhỏ hơn 2 không nguyên tố; chỉ cần thử các ước không vượt quá căn bậc hai.'),
];

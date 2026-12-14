-- Generated Java starter course: ALL content remains draft. No existing rows are updated.
-- Review, backup and approval required before any Production import. Never run as a migration.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $java_seed$
DECLARE actor_id uuid;
BEGIN
 IF to_regprocedure('private.phase2_language_row_guard()') IS NULL OR EXISTS (
   SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('private.phase2_language_row_guard()')
     AND position('Java is draft-only' IN prosrc)>0) THEN
   RAISE EXCEPTION 'Apply the reviewed Java readiness migration first'; END IF;
 IF EXISTS(SELECT 1 FROM public.courses WHERE id='31000000-0000-4000-8000-000000000001' OR slug='lap-trinh-java-co-ban') THEN
   RAISE EXCEPTION 'Java starter course already exists; refusing to overwrite or duplicate it'; END IF;
 SELECT id INTO actor_id FROM public.profiles WHERE role='content_manager' ORDER BY id LIMIT 1;
 IF actor_id IS NULL THEN RAISE EXCEPTION 'A Content Manager is required to own the Java draft'; END IF;
 INSERT INTO public.courses(id,title,slug,description,level,status,created_by,programming_language)
 VALUES('31000000-0000-4000-8000-000000000001','Lập trình Java cơ bản: Từ nhập môn đến hướng đối tượng','lap-trinh-java-co-ban','Java 21: JVM, biến, điều khiển, phương thức, hướng đối tượng, collection và ngoại lệ. Nội dung mẫu ở trạng thái nháp để người biên soạn rà soát.','beginner','draft',actor_id,'java');
INSERT INTO public.chapters(id,course_id,title,order_index,status) VALUES('32000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001','Nhập môn Java và JVM',1,'draft');
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','Java, JDK và JVM','## Mục tiêu
Hiểu và vận dụng java, jdk và jvm trong Java.

## Kiến thức chính
Java là ngôn ngữ kiểu tĩnh. JDK cung cấp javac để biên dịch tệp .java thành bytecode trong tệp .class. JVM thực thi bytecode. JRE là môi trường chạy; không đồng nghĩa với trình biên dịch. Trong bài thực hành, Java 21 và thư viện chuẩn có sẵn; không tải thư viện ngoài.

## Ví dụ Java 21

```java
public class Main {
    public static void main(String[] args) {
        System.out.println("Xin chào Java");
    }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    public static void main(String[] args) {
        System.out.println("Xin chào Java");
    }
}',25,1,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','33000000-0000-4000-8000-000000000001','single_choice','easy','Công cụ nào biên dịch mã nguồn Java?','javac nằm trong JDK và tạo bytecode.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000001','34000000-0000-4000-8000-000000000001','javac',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000002','34000000-0000-4000-8000-000000000001','dotnet',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000003','34000000-0000-4000-8000-000000000001','npm',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000002','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','33000000-0000-4000-8000-000000000001','single_choice','easy','JVM thực thi dạng mã nào?','JVM nạp và thực thi bytecode Java.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000004','34000000-0000-4000-8000-000000000002','Bytecode',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000005','34000000-0000-4000-8000-000000000002','CSS',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000006','34000000-0000-4000-8000-000000000002','SQL',false,2);
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000002','32000000-0000-4000-8000-000000000001','Cấu trúc chương trình và nhập xuất','## Mục tiêu
Hiểu và vận dụng cấu trúc chương trình và nhập xuất trong Java.

## Kiến thức chính
Điểm vào là public static void main(String[] args). Tên public class phải khớp tên tệp. Trong sandbox, dùng Main.java và public class Main, không khai báo package. System.out.println in một dòng; Scanner đọc từ System.in. Các lệnh đọc phải phù hợp số lượng và kiểu dữ liệu đầu vào.

## Ví dụ Java 21

```java
import java.util.Scanner;
public class Main {
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        if (input.hasNextLine()) System.out.println(input.nextLine());
    }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','import java.util.Scanner;
public class Main {
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        if (input.hasNextLine()) System.out.println(input.nextLine());
    }
}',25,2,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000003','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','33000000-0000-4000-8000-000000000002','single_choice','easy','Lệnh nào in một dòng trong Java?','System.out.println ghi ra stdout và xuống dòng.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000007','34000000-0000-4000-8000-000000000003','System.out.println',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000008','34000000-0000-4000-8000-000000000003','Console.WriteLine',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000009','34000000-0000-4000-8000-000000000003','printline',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000004','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','33000000-0000-4000-8000-000000000002','single_choice','easy','Public class trong tệp Main.java của sandbox nên có tên gì?','Tên public class phải khớp tên tệp Main.java.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000010','34000000-0000-4000-8000-000000000004','Main',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000011','34000000-0000-4000-8000-000000000004','Program',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000012','34000000-0000-4000-8000-000000000004','Student',false,2);
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000003','32000000-0000-4000-8000-000000000001','Biến và kiểu dữ liệu','## Mục tiêu
Hiểu và vận dụng biến và kiểu dữ liệu trong Java.

## Kiến thức chính
Các kiểu nguyên thủy gồm byte, short, int, long, float, double, char và boolean. String là kiểu tham chiếu. int có 32 bit có dấu; long có 64 bit có dấu. Dùng long khi tổng có thể vượt miền int. Java phân biệt chữ hoa/chữ thường và không dùng bool hay string như tên kiểu.

## Ví dụ Java 21

```java
public class Main {
    public static void main(String[] args) {
        int count = 3;
        long total = 3_000_000_000L;
        System.out.println(count + ": " + total);
    }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    public static void main(String[] args) {
        int count = 3;
        long total = 3_000_000_000L;
        System.out.println(count + ": " + total);
    }
}',25,3,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000005','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','33000000-0000-4000-8000-000000000003','single_choice','easy','Kiểu nguyên có 64 bit trong Java là gì?','long là số nguyên có dấu 64 bit.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000013','34000000-0000-4000-8000-000000000005','long',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000014','34000000-0000-4000-8000-000000000005','int',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000015','34000000-0000-4000-8000-000000000005','boolean',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000006','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','33000000-0000-4000-8000-000000000003','single_choice','easy','String trong Java là kiểu gì?','String là một lớp, không phải kiểu nguyên thủy.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000016','34000000-0000-4000-8000-000000000006','Kiểu tham chiếu',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000017','34000000-0000-4000-8000-000000000006','Kiểu nguyên thủy',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000018','34000000-0000-4000-8000-000000000006','Từ khóa lặp',false,2);
PERFORM public.save_code_exercise_draft(actor_id,'{"lesson_id":"33000000-0000-4000-8000-000000000003","language":"java","title":"Tính tổng hai số nguyên","difficulty":"easy","objective":"Đọc hai số nguyên, có thể nằm trên hai dòng. In tổng bằng kiểu long.","description":"Đọc hai số nguyên, có thể nằm trên hai dòng. In tổng bằng kiểu long.","input_format":"Đầu vào theo mô tả, có thể gồm nhiều dòng.","output_format":"In kết quả và xuống dòng.","starter_code":"public class Main {\n    public static void main(String[] args) {\n        // Viết lời giải tại đây\n    }\n}","hint_1":"Xác định dữ liệu đầu vào và kiểu dữ liệu phù hợp.","hint_2":"Dùng cấu trúc dữ liệu và vòng lặp đã học trong chương.","hint_3":"Kiểm tra trường hợp biên, số âm hoặc đầu vào rỗng theo đề.","solution_code":"import java.util.Scanner;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner input = new Scanner(System.in);\n        System.out.println(input.nextLong() + input.nextLong());\n    }\n}","solution_explanation":"Đọc đúng định dạng, xử lý theo kiến thức chương và in kết quả; mã tham khảo được giữ ở backend.","test_cases":[{"input":"2\n3\n","expected_output":"5","is_public":true},{"input":"-10\n7\n","expected_output":"-3","is_public":false},{"input":"2147483647\n1\n","expected_output":"2147483648","is_public":false}]}'::jsonb,NULL,0);
INSERT INTO public.quizzes(id,course_id,chapter_id,title,duration_minutes,pass_percentage,is_active,quiz_type)
VALUES('36000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','Ôn tập Java: Nhập môn Java và JVM',20,60,false,'exam');
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000001','34000000-0000-4000-8000-000000000001',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000001','34000000-0000-4000-8000-000000000002',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000001','34000000-0000-4000-8000-000000000003',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000001','34000000-0000-4000-8000-000000000004',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000001','34000000-0000-4000-8000-000000000005',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000001','34000000-0000-4000-8000-000000000006',1);
INSERT INTO public.chapters(id,course_id,title,order_index,status) VALUES('32000000-0000-4000-8000-000000000002','31000000-0000-4000-8000-000000000001','Điều khiển và phương thức',2,'draft');
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000004','32000000-0000-4000-8000-000000000002','Điều kiện if và switch','## Mục tiêu
Hiểu và vận dụng điều kiện if và switch trong Java.

## Kiến thức chính
if kiểm tra biểu thức boolean; else xử lý trường hợp còn lại. So sánh số dùng ==, !=, <, >. So sánh nội dung String dùng equals, không dùng ==. switch chọn nhánh theo một giá trị; Java 21 hỗ trợ switch expression có thể trả giá trị.

## Ví dụ Java 21

```java
public class Main {
    public static void main(String[] args) {
        int score = 8;
        if (score >= 5) System.out.println("Đạt");
        else System.out.println("Chưa đạt");
    }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    public static void main(String[] args) {
        int score = 8;
        if (score >= 5) System.out.println("Đạt");
        else System.out.println("Chưa đạt");
    }
}',25,1,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000007','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000002','33000000-0000-4000-8000-000000000004','single_choice','easy','Nên dùng gì để so sánh nội dung hai String?','equals so sánh nội dung, == so sánh tham chiếu.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000019','34000000-0000-4000-8000-000000000007','equals',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000020','34000000-0000-4000-8000-000000000007','== trong mọi trường hợp',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000021','34000000-0000-4000-8000-000000000007','=>',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000008','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000002','33000000-0000-4000-8000-000000000004','single_choice','easy','Điều kiện của if có kiểu nào?','if yêu cầu biểu thức boolean.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000022','34000000-0000-4000-8000-000000000008','boolean',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000023','34000000-0000-4000-8000-000000000008','String',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000024','34000000-0000-4000-8000-000000000008','void',false,2);
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000005','32000000-0000-4000-8000-000000000002','Vòng lặp và mảng','## Mục tiêu
Hiểu và vận dụng vòng lặp và mảng trong Java.

## Kiến thức chính
for dùng khi có bộ đếm; while lặp khi điều kiện đúng. Mảng có độ dài cố định, chỉ số bắt đầu từ 0 và kết thúc tại length - 1. Truy cập vượt biên gây ArrayIndexOutOfBoundsException. Duyệt phần tử bằng enhanced for khi không cần chỉ số.

## Ví dụ Java 21

```java
public class Main {
    public static void main(String[] args) {
        int[] values = {2, 4, 6};
        int sum = 0;
        for (int value : values) sum += value;
        System.out.println(sum);
    }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    public static void main(String[] args) {
        int[] values = {2, 4, 6};
        int sum = 0;
        for (int value : values) sum += value;
        System.out.println(sum);
    }
}',25,2,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000009','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000002','33000000-0000-4000-8000-000000000005','single_choice','easy','Chỉ số đầu tiên của mảng Java là bao nhiêu?','Mảng Java dùng chỉ số từ 0.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000025','34000000-0000-4000-8000-000000000009','0',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000026','34000000-0000-4000-8000-000000000009','1',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000027','34000000-0000-4000-8000-000000000009','-1',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000010','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000002','33000000-0000-4000-8000-000000000005','single_choice','easy','Thuộc tính nào cho biết độ dài mảng?','Mảng dùng length; collection thường dùng size().','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000028','34000000-0000-4000-8000-000000000010','length',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000029','34000000-0000-4000-8000-000000000010','size()',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000030','34000000-0000-4000-8000-000000000010','Count',false,2);
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000006','32000000-0000-4000-8000-000000000002','Phương thức và tham số','## Mục tiêu
Hiểu và vận dụng phương thức và tham số trong Java.

## Kiến thức chính
Phương thức có tên, tham số và kiểu trả về; void nghĩa là không trả về giá trị. static method có thể gọi từ main mà không cần tạo đối tượng chứa nó. Java luôn truyền tham số theo giá trị; với đối tượng, giá trị được truyền là một bản sao của tham chiếu.

## Ví dụ Java 21

```java
public class Main {
    static int square(int x) { return x * x; }
    public static void main(String[] args) { System.out.println(square(4)); }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    static int square(int x) { return x * x; }
    public static void main(String[] args) { System.out.println(square(4)); }
}',25,3,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000011','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000002','33000000-0000-4000-8000-000000000006','single_choice','easy','void biểu thị điều gì?','Phương thức void không có giá trị trả về.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000031','34000000-0000-4000-8000-000000000011','Không trả về giá trị',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000032','34000000-0000-4000-8000-000000000011','Luôn trả về 0',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000033','34000000-0000-4000-8000-000000000011','Kiểu chuỗi',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000012','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000002','33000000-0000-4000-8000-000000000006','single_choice','easy','Java truyền tham số theo cách nào?','Java luôn pass-by-value, kể cả khi giá trị là tham chiếu đối tượng.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000034','34000000-0000-4000-8000-000000000012','Theo giá trị',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000035','34000000-0000-4000-8000-000000000012','Theo tham chiếu trong mọi trường hợp',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000036','34000000-0000-4000-8000-000000000012','Theo tên',false,2);
PERFORM public.save_code_exercise_draft(actor_id,'{"lesson_id":"33000000-0000-4000-8000-000000000006","language":"java","title":"Tìm số lớn nhất","difficulty":"easy","objective":"Đọc n (1 ≤ n ≤ 1000), sau đó đọc n số nguyên. In số lớn nhất.","description":"Đọc n (1 ≤ n ≤ 1000), sau đó đọc n số nguyên. In số lớn nhất.","input_format":"Đầu vào theo mô tả, có thể gồm nhiều dòng.","output_format":"In kết quả và xuống dòng.","starter_code":"public class Main {\n    public static void main(String[] args) {\n        // Viết lời giải tại đây\n    }\n}","hint_1":"Xác định dữ liệu đầu vào và kiểu dữ liệu phù hợp.","hint_2":"Dùng cấu trúc dữ liệu và vòng lặp đã học trong chương.","hint_3":"Kiểm tra trường hợp biên, số âm hoặc đầu vào rỗng theo đề.","solution_code":"import java.util.Scanner;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner input = new Scanner(System.in);\n        int n = input.nextInt(); long max = input.nextLong();\n        for (int i=1;i<n;i++) max=Math.max(max,input.nextLong());\n        System.out.println(max);\n    }\n}","solution_explanation":"Đọc đúng định dạng, xử lý theo kiến thức chương và in kết quả; mã tham khảo được giữ ở backend.","test_cases":[{"input":"3\n2 9 4\n","expected_output":"9","is_public":true},{"input":"4\n-9 -3 -5 -8\n","expected_output":"-3","is_public":false},{"input":"1\n0\n","expected_output":"0","is_public":false}]}'::jsonb,NULL,0);
INSERT INTO public.quizzes(id,course_id,chapter_id,title,duration_minutes,pass_percentage,is_active,quiz_type)
VALUES('36000000-0000-4000-8000-000000000002','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000002','Ôn tập Java: Điều khiển và phương thức',20,60,false,'exam');
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000002','34000000-0000-4000-8000-000000000007',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000002','34000000-0000-4000-8000-000000000008',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000002','34000000-0000-4000-8000-000000000009',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000002','34000000-0000-4000-8000-000000000010',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000002','34000000-0000-4000-8000-000000000011',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000002','34000000-0000-4000-8000-000000000012',1);
INSERT INTO public.chapters(id,course_id,title,order_index,status) VALUES('32000000-0000-4000-8000-000000000003','31000000-0000-4000-8000-000000000001','Lập trình hướng đối tượng',3,'draft');
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000007','32000000-0000-4000-8000-000000000003','Lớp, đối tượng và constructor','## Mục tiêu
Hiểu và vận dụng lớp, đối tượng và constructor trong Java.

## Kiến thức chính
Lớp mô tả trạng thái và hành vi. new tạo đối tượng và gọi constructor. Constructor trùng tên lớp và không có kiểu trả về. Mỗi đối tượng có các trường instance riêng; static member thuộc về lớp. this tham chiếu đối tượng hiện tại.

## Ví dụ Java 21

```java
public class Main {
    static class Student { String name; Student(String name) { this.name=name; } }
    public static void main(String[] args) { Student s=new Student("An"); System.out.println(s.name); }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    static class Student { String name; Student(String name) { this.name=name; } }
    public static void main(String[] args) { Student s=new Student("An"); System.out.println(s.name); }
}',25,1,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000013','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000003','33000000-0000-4000-8000-000000000007','single_choice','easy','Constructor có đặc điểm nào?','Constructor không khai báo kiểu trả về.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000037','34000000-0000-4000-8000-000000000013','Trùng tên lớp, không có kiểu trả về',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000038','34000000-0000-4000-8000-000000000013','Luôn trả về void',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000039','34000000-0000-4000-8000-000000000013','Tên luôn là init',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000014','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000003','33000000-0000-4000-8000-000000000007','single_choice','easy','Từ khóa tạo đối tượng thường dùng là gì?','new tạo instance và gọi constructor.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000040','34000000-0000-4000-8000-000000000014','new',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000041','34000000-0000-4000-8000-000000000014','create',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000042','34000000-0000-4000-8000-000000000014','make',false,2);
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000008','32000000-0000-4000-8000-000000000003','Đóng gói và kiểm tra dữ liệu','## Mục tiêu
Hiểu và vận dụng đóng gói và kiểm tra dữ liệu trong Java.

## Kiến thức chính
private hạn chế truy cập trực tiếp vào trường. Phương thức public cung cấp hành vi có kiểm soát, có thể kiểm tra dữ liệu trước khi thay đổi trạng thái. Java không có cú pháp auto-property { get; set; } như C#. Thường dùng phương thức getter/setter hoặc các thao tác nghiệp vụ.

## Ví dụ Java 21

```java
public class Main {
    static class Counter { private int value; void add(int n) { if(n<0) throw new IllegalArgumentException(); value+=n; } int getValue(){ return value; } }
    public static void main(String[] args) { Counter c=new Counter(); c.add(3); System.out.println(c.getValue()); }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    static class Counter { private int value; void add(int n) { if(n<0) throw new IllegalArgumentException(); value+=n; } int getValue(){ return value; } }
    public static void main(String[] args) { Counter c=new Counter(); c.add(3); System.out.println(c.getValue()); }
}',25,2,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000015','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000003','33000000-0000-4000-8000-000000000008','single_choice','easy','private giúp thực hiện nguyên lý nào?','private giới hạn quyền truy cập chi tiết nội bộ.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000043','34000000-0000-4000-8000-000000000015','Đóng gói',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000044','34000000-0000-4000-8000-000000000015','Nhân bản đối tượng',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000045','34000000-0000-4000-8000-000000000015','Biên dịch động',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000016','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000003','33000000-0000-4000-8000-000000000008','single_choice','easy','Lợi ích của phương thức cập nhật có kiểm tra là gì?','Phương thức có thể từ chối giá trị không hợp lệ.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000046','34000000-0000-4000-8000-000000000016','Bảo vệ trạng thái hợp lệ',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000047','34000000-0000-4000-8000-000000000016','Bỏ mọi điều kiện đầu vào',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000048','34000000-0000-4000-8000-000000000016','Tự tạo database',false,2);
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000009','32000000-0000-4000-8000-000000000003','Kế thừa, interface và đa hình','## Mục tiêu
Hiểu và vận dụng kế thừa, interface và đa hình trong Java.

## Kiến thức chính
extends kế thừa một lớp; implements hiện thực interface. Java không hỗ trợ kế thừa nhiều lớp trực tiếp nhưng có thể implements nhiều interface. Ghi đè instance method tạo đa hình: phương thức được chọn theo đối tượng thực tế lúc chạy. @Override giúp trình biên dịch kiểm tra ý định ghi đè.

## Ví dụ Java 21

```java
public class Main {
    interface Greeting { String say(); }
    static class Hello implements Greeting { public String say(){ return "Hello"; } }
    public static void main(String[] args) { Greeting g=new Hello(); System.out.println(g.say()); }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    interface Greeting { String say(); }
    static class Hello implements Greeting { public String say(){ return "Hello"; } }
    public static void main(String[] args) { Greeting g=new Hello(); System.out.println(g.say()); }
}',25,3,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000017','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000003','33000000-0000-4000-8000-000000000009','single_choice','easy','Từ khóa hiện thực interface là gì?','Một class dùng implements để hiện thực interface.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000049','34000000-0000-4000-8000-000000000017','implements',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000050','34000000-0000-4000-8000-000000000017','extends trong mọi trường hợp',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000051','34000000-0000-4000-8000-000000000017','interfaceOf',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000018','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000003','33000000-0000-4000-8000-000000000009','single_choice','easy','Java có thể trực tiếp extends bao nhiêu lớp?','Java chỉ có single class inheritance.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000052','34000000-0000-4000-8000-000000000018','Một lớp',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000053','34000000-0000-4000-8000-000000000018','Hai lớp',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000054','34000000-0000-4000-8000-000000000018','Không giới hạn',false,2);
PERFORM public.save_code_exercise_draft(actor_id,'{"lesson_id":"33000000-0000-4000-8000-000000000009","language":"java","title":"Tổng số dư tài khoản","difficulty":"easy","objective":"Đọc n (1 ≤ n ≤ 1000) và n khoản nạp không âm. Tạo lớp Account có balance private, phương thức deposit và getter. In tổng số dư.","description":"Đọc n (1 ≤ n ≤ 1000) và n khoản nạp không âm. Tạo lớp Account có balance private, phương thức deposit và getter. In tổng số dư.","input_format":"Đầu vào theo mô tả, có thể gồm nhiều dòng.","output_format":"In kết quả và xuống dòng.","starter_code":"public class Main {\n    public static void main(String[] args) {\n        // Viết lời giải tại đây\n    }\n}","hint_1":"Xác định dữ liệu đầu vào và kiểu dữ liệu phù hợp.","hint_2":"Dùng cấu trúc dữ liệu và vòng lặp đã học trong chương.","hint_3":"Kiểm tra trường hợp biên, số âm hoặc đầu vào rỗng theo đề.","solution_code":"import java.util.Scanner;\npublic class Main {\n    static class Account { private long balance; void deposit(long amount){ if(amount<0) throw new IllegalArgumentException(); balance+=amount; } long getBalance(){ return balance; } }\n    public static void main(String[] args){ Scanner s=new Scanner(System.in); int n=s.nextInt(); Account a=new Account(); for(int i=0;i<n;i++)a.deposit(s.nextLong()); System.out.println(a.getBalance()); }\n}","solution_explanation":"Đọc đúng định dạng, xử lý theo kiến thức chương và in kết quả; mã tham khảo được giữ ở backend.","test_cases":[{"input":"3\n10 20 30\n","expected_output":"60","is_public":true},{"input":"2\n0 0\n","expected_output":"0","is_public":false},{"input":"2\n2147483647 1\n","expected_output":"2147483648","is_public":false}]}'::jsonb,NULL,0);
INSERT INTO public.quizzes(id,course_id,chapter_id,title,duration_minutes,pass_percentage,is_active,quiz_type)
VALUES('36000000-0000-4000-8000-000000000003','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000003','Ôn tập Java: Lập trình hướng đối tượng',20,60,false,'exam');
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000003','34000000-0000-4000-8000-000000000013',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000003','34000000-0000-4000-8000-000000000014',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000003','34000000-0000-4000-8000-000000000015',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000003','34000000-0000-4000-8000-000000000016',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000003','34000000-0000-4000-8000-000000000017',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000003','34000000-0000-4000-8000-000000000018',1);
INSERT INTO public.chapters(id,course_id,title,order_index,status) VALUES('32000000-0000-4000-8000-000000000004','31000000-0000-4000-8000-000000000001','Collection, chuỗi và ngoại lệ',4,'draft');
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000010','32000000-0000-4000-8000-000000000004','List và generics','## Mục tiêu
Hiểu và vận dụng list và generics trong Java.

## Kiến thức chính
List biểu diễn danh sách có thứ tự. ArrayList có thể tăng kích thước và truy cập bằng get(index). size() trả số phần tử. Generics giúp kiểm tra kiểu khi biên dịch; với số nguyên dùng Integer thay cho int trong tham số kiểu.

## Ví dụ Java 21

```java
import java.util.ArrayList;
public class Main {
    public static void main(String[] args) {
        var names = new ArrayList<String>(); names.add("An"); names.add("Bình");
        System.out.println(names.size());
    }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','import java.util.ArrayList;
public class Main {
    public static void main(String[] args) {
        var names = new ArrayList<String>(); names.add("An"); names.add("Bình");
        System.out.println(names.size());
    }
}',25,1,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000019','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000004','33000000-0000-4000-8000-000000000010','single_choice','easy','Khai báo nào hợp lệ cho danh sách số nguyên?','Generics dùng kiểu tham chiếu Integer.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000055','34000000-0000-4000-8000-000000000019','ArrayList<Integer>',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000056','34000000-0000-4000-8000-000000000019','ArrayList<int>',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000057','34000000-0000-4000-8000-000000000019','ArrayList[integer]',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000020','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000004','33000000-0000-4000-8000-000000000010','single_choice','easy','Phương thức lấy số phần tử List là gì?','List dùng size().','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000058','34000000-0000-4000-8000-000000000020','size()',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000059','34000000-0000-4000-8000-000000000020','length',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000060','34000000-0000-4000-8000-000000000020','Count',false,2);
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000011','32000000-0000-4000-8000-000000000004','Set, Map và xử lý chuỗi','## Mục tiêu
Hiểu và vận dụng set, map và xử lý chuỗi trong Java.

## Kiến thức chính
Set lưu các phần tử không trùng. HashSet không cam kết thứ tự duyệt. Map ánh xạ khóa tới giá trị, mỗi khóa xuất hiện tối đa một lần. String bất biến; trim và split tạo kết quả mới. Khi tách nhiều khoảng trắng, dùng biểu thức chính quy \s+ và xử lý riêng chuỗi rỗng.

## Ví dụ Java 21

```java
import java.util.HashSet;
public class Main {
    public static void main(String[] args) {
        var words = new HashSet<String>(); words.add("java"); words.add("java"); words.add("code");
        System.out.println(words.size());
    }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','import java.util.HashSet;
public class Main {
    public static void main(String[] args) {
        var words = new HashSet<String>(); words.add("java"); words.add("java"); words.add("code");
        System.out.println(words.size());
    }
}',25,2,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000021','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000004','33000000-0000-4000-8000-000000000011','single_choice','easy','Set xử lý phần tử trùng như thế nào?','Set giữ các phần tử duy nhất.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000061','34000000-0000-4000-8000-000000000021','Chỉ lưu một lần',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000062','34000000-0000-4000-8000-000000000021','Luôn lưu đủ mọi bản sao',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000063','34000000-0000-4000-8000-000000000021','Tự cộng số',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000022','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000004','33000000-0000-4000-8000-000000000011','single_choice','easy','HashSet có cam kết thứ tự duyệt không?','Không dựa vào thứ tự duyệt HashSet.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000064','34000000-0000-4000-8000-000000000022','Không',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000065','34000000-0000-4000-8000-000000000022','Có, luôn theo thứ tự thêm',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000066','34000000-0000-4000-8000-000000000022','Có, luôn tăng dần',false,2);
INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES('33000000-0000-4000-8000-000000000012','32000000-0000-4000-8000-000000000004','Ngoại lệ và try-with-resources','## Mục tiêu
Hiểu và vận dụng ngoại lệ và try-with-resources trong Java.

## Kiến thức chính
try/catch xử lý ngoại lệ. finally chạy khi rời khối try theo luồng thông thường, kể cả khi có ngoại lệ; không bảo đảm khi JVM bị dừng cưỡng bức. try-with-resources tự đóng đối tượng AutoCloseable. Không nuốt lỗi một cách im lặng; cần thông báo phù hợp hoặc ném lại.

## Ví dụ Java 21

```java
public class Main {
    public static void main(String[] args) {
        try { Integer.parseInt("abc"); } catch (NumberFormatException e) { System.out.println("Không phải số nguyên"); }
    }
}
```

## Tự luyện
Chạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.
','public class Main {
    public static void main(String[] args) {
        try { Integer.parseInt("abc"); } catch (NumberFormatException e) { System.out.println("Không phải số nguyên"); }
    }
}',25,3,'draft',false,actor_id,actor_id);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000023','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000004','33000000-0000-4000-8000-000000000012','single_choice','easy','Đổi "abc" thành số nguyên gây ngoại lệ nào?','Integer.parseInt từ chối chuỗi không phải số nguyên.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000067','34000000-0000-4000-8000-000000000023','NumberFormatException',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000068','34000000-0000-4000-8000-000000000023','NullPointerException trong mọi trường hợp',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000069','34000000-0000-4000-8000-000000000023','CompileError',false,2);
INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES('34000000-0000-4000-8000-000000000024','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000004','33000000-0000-4000-8000-000000000012','single_choice','easy','try-with-resources áp dụng cho đối tượng nào?','Resource phải hiện thực AutoCloseable.','draft',false);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000070','34000000-0000-4000-8000-000000000024','AutoCloseable',true,0);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000071','34000000-0000-4000-8000-000000000024','Mọi kiểu nguyên thủy',false,1);
INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES('35000000-0000-4000-8000-000000000072','34000000-0000-4000-8000-000000000024','Chỉ String',false,2);
PERFORM public.save_code_exercise_draft(actor_id,'{"lesson_id":"33000000-0000-4000-8000-000000000012","language":"java","title":"Đếm từ khác nhau","difficulty":"easy","objective":"Đọc một dòng văn bản. Tách từ theo khoảng trắng, không phân biệt hoa/thường theo Locale.ROOT. In số từ khác nhau; dòng rỗng trả 0.","description":"Đọc một dòng văn bản. Tách từ theo khoảng trắng, không phân biệt hoa/thường theo Locale.ROOT. In số từ khác nhau; dòng rỗng trả 0.","input_format":"Đầu vào theo mô tả, có thể gồm nhiều dòng.","output_format":"In kết quả và xuống dòng.","starter_code":"public class Main {\n    public static void main(String[] args) {\n        // Viết lời giải tại đây\n    }\n}","hint_1":"Xác định dữ liệu đầu vào và kiểu dữ liệu phù hợp.","hint_2":"Dùng cấu trúc dữ liệu và vòng lặp đã học trong chương.","hint_3":"Kiểm tra trường hợp biên, số âm hoặc đầu vào rỗng theo đề.","solution_code":"import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner input = new Scanner(System.in); String line=input.hasNextLine()?input.nextLine().trim().toLowerCase(Locale.ROOT):\"\";\n        Set<String> words=new HashSet<>(); if(!line.isEmpty()) Collections.addAll(words,line.split(\"\\\\s+\")); System.out.println(words.size());\n    }\n}","solution_explanation":"Đọc đúng định dạng, xử lý theo kiến thức chương và in kết quả; mã tham khảo được giữ ở backend.","test_cases":[{"input":"Java java Code\n","expected_output":"2","is_public":true},{"input":"\n","expected_output":"0","is_public":false},{"input":"a  b\ta B\n","expected_output":"2","is_public":false}]}'::jsonb,NULL,0);
INSERT INTO public.quizzes(id,course_id,chapter_id,title,duration_minutes,pass_percentage,is_active,quiz_type)
VALUES('36000000-0000-4000-8000-000000000004','31000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000004','Ôn tập Java: Collection, chuỗi và ngoại lệ',20,60,false,'exam');
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000004','34000000-0000-4000-8000-000000000019',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000004','34000000-0000-4000-8000-000000000020',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000004','34000000-0000-4000-8000-000000000021',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000004','34000000-0000-4000-8000-000000000022',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000004','34000000-0000-4000-8000-000000000023',1);
INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES('36000000-0000-4000-8000-000000000004','34000000-0000-4000-8000-000000000024',1);
END;
$java_seed$;
COMMIT;

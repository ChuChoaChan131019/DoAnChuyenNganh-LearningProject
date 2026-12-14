const program = body => `public class Main {\n    public static void main(String[] args) {\n        ${body}\n    }\n}`;
const question = (content,answer,distractors,explanation) => ({content,explanation,options:[answer,...distractors].map((text,index)=>({text,correct:index===0}))});
const lesson = (title,theory,code,questions) => ({title,code,questions,duration:25,content:`## Mục tiêu\nHiểu và vận dụng ${title.toLowerCase()} trong Java.\n\n## Kiến thức chính\n${theory}\n\n## Ví dụ Java 21\n\n\`\`\`java\n${code}\n\`\`\`\n\n## Tự luyện\nChạy ví dụ, thay đổi dữ liệu và giải thích kết quả. Dùng public class Main, không khai báo package trong phòng thực hành. Không dùng cú pháp hoặc API của C#/.NET.\n`});
const exercise = (title,description,solution,tests) => ({title,description,solution,tests});
export const course = {
  title:'Lập trình Java cơ bản: Từ nhập môn đến hướng đối tượng',slug:'lap-trinh-java-co-ban',programming_language:'java',level:'beginner',
  description:'Java 21: JVM, biến, điều khiển, phương thức, hướng đối tượng, collection và ngoại lệ. Nội dung mẫu ở trạng thái nháp để người biên soạn rà soát.',
  chapters:[
    {title:'Nhập môn Java và JVM',lessons:[
      lesson('Java, JDK và JVM','Java là ngôn ngữ kiểu tĩnh. JDK cung cấp javac để biên dịch tệp .java thành bytecode trong tệp .class. JVM thực thi bytecode. JRE là môi trường chạy; không đồng nghĩa với trình biên dịch. Trong bài thực hành, Java 21 và thư viện chuẩn có sẵn; không tải thư viện ngoài.',program('System.out.println("Xin chào Java");'),[
        question('Công cụ nào biên dịch mã nguồn Java?','javac',['dotnet','npm'],'javac nằm trong JDK và tạo bytecode.'),
        question('JVM thực thi dạng mã nào?','Bytecode',['CSS','SQL'],'JVM nạp và thực thi bytecode Java.'),
      ]),
      lesson('Cấu trúc chương trình và nhập xuất','Điểm vào là public static void main(String[] args). Tên public class phải khớp tên tệp. Trong sandbox, dùng Main.java và public class Main, không khai báo package. System.out.println in một dòng; Scanner đọc từ System.in. Các lệnh đọc phải phù hợp số lượng và kiểu dữ liệu đầu vào.', 'import java.util.Scanner;\n'+program('Scanner input = new Scanner(System.in);\n        if (input.hasNextLine()) System.out.println(input.nextLine());'),[
        question('Lệnh nào in một dòng trong Java?','System.out.println',['Console.WriteLine','printline'],'System.out.println ghi ra stdout và xuống dòng.'),
        question('Public class trong tệp Main.java của sandbox nên có tên gì?','Main',['Program','Student'],'Tên public class phải khớp tên tệp Main.java.'),
      ]),
      lesson('Biến và kiểu dữ liệu','Các kiểu nguyên thủy gồm byte, short, int, long, float, double, char và boolean. String là kiểu tham chiếu. int có 32 bit có dấu; long có 64 bit có dấu. Dùng long khi tổng có thể vượt miền int. Java phân biệt chữ hoa/chữ thường và không dùng bool hay string như tên kiểu.',program('int count = 3;\n        long total = 3_000_000_000L;\n        System.out.println(count + ": " + total);'),[
        question('Kiểu nguyên có 64 bit trong Java là gì?','long',['int','boolean'],'long là số nguyên có dấu 64 bit.'),
        question('String trong Java là kiểu gì?','Kiểu tham chiếu',['Kiểu nguyên thủy','Từ khóa lặp'],'String là một lớp, không phải kiểu nguyên thủy.'),
      ]),
    ],exercise:exercise('Tính tổng hai số nguyên','Đọc hai số nguyên, có thể nằm trên hai dòng. In tổng bằng kiểu long.', 'import java.util.Scanner;\n'+program('Scanner input = new Scanner(System.in);\n        System.out.println(input.nextLong() + input.nextLong());'),[['2\n3\n','5',true],['-10\n7\n','-3',false],['2147483647\n1\n','2147483648',false]])},
    {title:'Điều khiển và phương thức',lessons:[
      lesson('Điều kiện if và switch','if kiểm tra biểu thức boolean; else xử lý trường hợp còn lại. So sánh số dùng ==, !=, <, >. So sánh nội dung String dùng equals, không dùng ==. switch chọn nhánh theo một giá trị; Java 21 hỗ trợ switch expression có thể trả giá trị.',program('int score = 8;\n        if (score >= 5) System.out.println("Đạt");\n        else System.out.println("Chưa đạt");'),[
        question('Nên dùng gì để so sánh nội dung hai String?','equals',['== trong mọi trường hợp','=>'],'equals so sánh nội dung, == so sánh tham chiếu.'),
        question('Điều kiện của if có kiểu nào?','boolean',['String','void'],'if yêu cầu biểu thức boolean.'),
      ]),
      lesson('Vòng lặp và mảng','for dùng khi có bộ đếm; while lặp khi điều kiện đúng. Mảng có độ dài cố định, chỉ số bắt đầu từ 0 và kết thúc tại length - 1. Truy cập vượt biên gây ArrayIndexOutOfBoundsException. Duyệt phần tử bằng enhanced for khi không cần chỉ số.',program('int[] values = {2, 4, 6};\n        int sum = 0;\n        for (int value : values) sum += value;\n        System.out.println(sum);'),[
        question('Chỉ số đầu tiên của mảng Java là bao nhiêu?','0',['1','-1'],'Mảng Java dùng chỉ số từ 0.'),
        question('Thuộc tính nào cho biết độ dài mảng?','length',['size()','Count'],'Mảng dùng length; collection thường dùng size().'),
      ]),
      lesson('Phương thức và tham số','Phương thức có tên, tham số và kiểu trả về; void nghĩa là không trả về giá trị. static method có thể gọi từ main mà không cần tạo đối tượng chứa nó. Java luôn truyền tham số theo giá trị; với đối tượng, giá trị được truyền là một bản sao của tham chiếu.', 'public class Main {\n    static int square(int x) { return x * x; }\n    public static void main(String[] args) { System.out.println(square(4)); }\n}',[
        question('void biểu thị điều gì?','Không trả về giá trị',['Luôn trả về 0','Kiểu chuỗi'],'Phương thức void không có giá trị trả về.'),
        question('Java truyền tham số theo cách nào?','Theo giá trị',['Theo tham chiếu trong mọi trường hợp','Theo tên'],'Java luôn pass-by-value, kể cả khi giá trị là tham chiếu đối tượng.'),
      ]),
    ],exercise:exercise('Tìm số lớn nhất','Đọc n (1 ≤ n ≤ 1000), sau đó đọc n số nguyên. In số lớn nhất.', 'import java.util.Scanner;\n'+program('Scanner input = new Scanner(System.in);\n        int n = input.nextInt(); long max = input.nextLong();\n        for (int i=1;i<n;i++) max=Math.max(max,input.nextLong());\n        System.out.println(max);'),[['3\n2 9 4\n','9',true],['4\n-9 -3 -5 -8\n','-3',false],['1\n0\n','0',false]])},
    {title:'Lập trình hướng đối tượng',lessons:[
      lesson('Lớp, đối tượng và constructor','Lớp mô tả trạng thái và hành vi. new tạo đối tượng và gọi constructor. Constructor trùng tên lớp và không có kiểu trả về. Mỗi đối tượng có các trường instance riêng; static member thuộc về lớp. this tham chiếu đối tượng hiện tại.', 'public class Main {\n    static class Student { String name; Student(String name) { this.name=name; } }\n    public static void main(String[] args) { Student s=new Student("An"); System.out.println(s.name); }\n}',[
        question('Constructor có đặc điểm nào?','Trùng tên lớp, không có kiểu trả về',['Luôn trả về void','Tên luôn là init'],'Constructor không khai báo kiểu trả về.'),
        question('Từ khóa tạo đối tượng thường dùng là gì?','new',['create','make'],'new tạo instance và gọi constructor.'),
      ]),
      lesson('Đóng gói và kiểm tra dữ liệu','private hạn chế truy cập trực tiếp vào trường. Phương thức public cung cấp hành vi có kiểm soát, có thể kiểm tra dữ liệu trước khi thay đổi trạng thái. Java không có cú pháp auto-property { get; set; } như C#. Thường dùng phương thức getter/setter hoặc các thao tác nghiệp vụ.', 'public class Main {\n    static class Counter { private int value; void add(int n) { if(n<0) throw new IllegalArgumentException(); value+=n; } int getValue(){ return value; } }\n    public static void main(String[] args) { Counter c=new Counter(); c.add(3); System.out.println(c.getValue()); }\n}',[
        question('private giúp thực hiện nguyên lý nào?','Đóng gói',['Nhân bản đối tượng','Biên dịch động'],'private giới hạn quyền truy cập chi tiết nội bộ.'),
        question('Lợi ích của phương thức cập nhật có kiểm tra là gì?','Bảo vệ trạng thái hợp lệ',['Bỏ mọi điều kiện đầu vào','Tự tạo database'],'Phương thức có thể từ chối giá trị không hợp lệ.'),
      ]),
      lesson('Kế thừa, interface và đa hình','extends kế thừa một lớp; implements hiện thực interface. Java không hỗ trợ kế thừa nhiều lớp trực tiếp nhưng có thể implements nhiều interface. Ghi đè instance method tạo đa hình: phương thức được chọn theo đối tượng thực tế lúc chạy. @Override giúp trình biên dịch kiểm tra ý định ghi đè.', 'public class Main {\n    interface Greeting { String say(); }\n    static class Hello implements Greeting { public String say(){ return "Hello"; } }\n    public static void main(String[] args) { Greeting g=new Hello(); System.out.println(g.say()); }\n}',[
        question('Từ khóa hiện thực interface là gì?','implements',['extends trong mọi trường hợp','interfaceOf'],'Một class dùng implements để hiện thực interface.'),
        question('Java có thể trực tiếp extends bao nhiêu lớp?','Một lớp',['Hai lớp','Không giới hạn'],'Java chỉ có single class inheritance.'),
      ]),
    ],exercise:exercise('Tổng số dư tài khoản','Đọc n (1 ≤ n ≤ 1000) và n khoản nạp không âm. Tạo lớp Account có balance private, phương thức deposit và getter. In tổng số dư.', 'import java.util.Scanner;\npublic class Main {\n    static class Account { private long balance; void deposit(long amount){ if(amount<0) throw new IllegalArgumentException(); balance+=amount; } long getBalance(){ return balance; } }\n    public static void main(String[] args){ Scanner s=new Scanner(System.in); int n=s.nextInt(); Account a=new Account(); for(int i=0;i<n;i++)a.deposit(s.nextLong()); System.out.println(a.getBalance()); }\n}',[['3\n10 20 30\n','60',true],['2\n0 0\n','0',false],['2\n2147483647 1\n','2147483648',false]])},
    {title:'Collection, chuỗi và ngoại lệ',lessons:[
      lesson('List và generics','List biểu diễn danh sách có thứ tự. ArrayList có thể tăng kích thước và truy cập bằng get(index). size() trả số phần tử. Generics giúp kiểm tra kiểu khi biên dịch; với số nguyên dùng Integer thay cho int trong tham số kiểu.', 'import java.util.ArrayList;\n'+program('var names = new ArrayList<String>(); names.add("An"); names.add("Bình");\n        System.out.println(names.size());'),[
        question('Khai báo nào hợp lệ cho danh sách số nguyên?','ArrayList<Integer>',['ArrayList<int>','ArrayList[integer]'],'Generics dùng kiểu tham chiếu Integer.'),
        question('Phương thức lấy số phần tử List là gì?','size()',['length','Count'],'List dùng size().'),
      ]),
      lesson('Set, Map và xử lý chuỗi','Set lưu các phần tử không trùng. HashSet không cam kết thứ tự duyệt. Map ánh xạ khóa tới giá trị, mỗi khóa xuất hiện tối đa một lần. String bất biến; trim và split tạo kết quả mới. Khi tách nhiều khoảng trắng, dùng biểu thức chính quy \\s+ và xử lý riêng chuỗi rỗng.', 'import java.util.HashSet;\n'+program('var words = new HashSet<String>(); words.add("java"); words.add("java"); words.add("code");\n        System.out.println(words.size());'),[
        question('Set xử lý phần tử trùng như thế nào?','Chỉ lưu một lần',['Luôn lưu đủ mọi bản sao','Tự cộng số'],'Set giữ các phần tử duy nhất.'),
        question('HashSet có cam kết thứ tự duyệt không?','Không',['Có, luôn theo thứ tự thêm','Có, luôn tăng dần'],'Không dựa vào thứ tự duyệt HashSet.'),
      ]),
      lesson('Ngoại lệ và try-with-resources','try/catch xử lý ngoại lệ. finally chạy khi rời khối try theo luồng thông thường, kể cả khi có ngoại lệ; không bảo đảm khi JVM bị dừng cưỡng bức. try-with-resources tự đóng đối tượng AutoCloseable. Không nuốt lỗi một cách im lặng; cần thông báo phù hợp hoặc ném lại.',program('try { Integer.parseInt("abc"); } catch (NumberFormatException e) { System.out.println("Không phải số nguyên"); }'),[
        question('Đổi "abc" thành số nguyên gây ngoại lệ nào?','NumberFormatException',['NullPointerException trong mọi trường hợp','CompileError'],'Integer.parseInt từ chối chuỗi không phải số nguyên.'),
        question('try-with-resources áp dụng cho đối tượng nào?','AutoCloseable',['Mọi kiểu nguyên thủy','Chỉ String'],'Resource phải hiện thực AutoCloseable.'),
      ]),
    ],exercise:exercise('Đếm từ khác nhau','Đọc một dòng văn bản. Tách từ theo khoảng trắng, không phân biệt hoa/thường theo Locale.ROOT. In số từ khác nhau; dòng rỗng trả 0.', 'import java.util.*;\n'+program('Scanner input = new Scanner(System.in); String line=input.hasNextLine()?input.nextLine().trim().toLowerCase(Locale.ROOT):"";\n        Set<String> words=new HashSet<>(); if(!line.isEmpty()) Collections.addAll(words,line.split("\\\\s+")); System.out.println(words.size());'),[['Java java Code\n','2',true],['\n','0',false],['a  b\ta B\n','2',false]])},
  ],
};

import { describe,expect,it } from 'vitest';
import { JavaRunnerService } from './java-runner.service.js';

describe.skipIf(process.env.RUN_JAVA_DOCKER_TESTS !== '1')('Java 21 Docker sandbox',()=>{
  const main=(body:string)=>`public class Main { public static void main(String[] args) throws Exception { ${body} } }`;
  it('reads multiline UTF-8 stdin and prints actual output',async()=>{
    const result=await new JavaRunnerService().run(main('var r=new java.io.BufferedReader(new java.io.InputStreamReader(System.in)); System.out.println(r.readLine()+"|"+r.readLine());'),'Xin chào\n  Java  \n');
    expect(result).toMatchObject({status:'success',stdout:'Xin chào|  Java  \n'});
  },40000);
  it('supports standard library collections and Java 21 syntax',async()=>{
    expect(await new JavaRunnerService().run(main('record Pair(int x,int y){} var p=new Pair(2,3); System.out.println(p.x()+p.y());'))).toMatchObject({status:'success',stdout:'5\n'});
  },40000);
  it('distinguishes compile errors',async()=>{
    expect(await new JavaRunnerService().run('public class Main { invalid }')).toMatchObject({status:'compile_error'});
  },40000);
  it('distinguishes runtime errors',async()=>{
    expect(await new JavaRunnerService().run(main('throw new IllegalStateException("fixture");'))).toMatchObject({status:'runtime_error'});
  },40000);
  it('stops infinite loops',async()=>{
    expect(await new JavaRunnerService().run(main('while(true) {}'))).toMatchObject({status:'time_limit'});
  },40000);
  it('distinguishes JVM heap exhaustion',async()=>{
    expect(await new JavaRunnerService().run(main('byte[] a=new byte[1024*1024*512]; System.out.println(a.length);'))).toMatchObject({status:'resource_limit'});
  },40000);
  it('keeps filesystem read-only outside workspace and disables network',async()=>{
    const code=main('try { java.nio.file.Files.writeString(java.nio.file.Path.of("/etc/java-fixture"),"x"); throw new IllegalStateException("writable"); } catch(java.io.IOException expected) {} try { new java.net.Socket().connect(new java.net.InetSocketAddress("1.1.1.1",80),500); throw new IllegalStateException("network"); } catch(java.io.IOException expected) {} System.out.println("isolated");');
    expect(await new JavaRunnerService().run(code)).toMatchObject({status:'success',stdout:'isolated\n'});
  },40000);
});

use crate::editor::Lang;
use std::{io::{self,Read,Write},path::{Path,PathBuf},process::{Command,Child,Stdio},sync::{Arc,Mutex,mpsc,atomic::{AtomicBool,Ordering}},thread,time::Duration};
const LIMIT:usize=1024*1024;
#[derive(Default)]
pub struct Output { pub stdout:Vec<u8>,pub stderr:Vec<u8>,pub info:String,pub revision:u64,pub done:bool,pub truncated:bool,order:Vec<(bool,usize,usize)> }
impl Output{
    fn append(&mut self,err:bool,data:&[u8]){
        let left=LIMIT.saturating_sub(self.stdout.len()+self.stderr.len());
        if data.len()>left&&!self.truncated{self.truncated=true;self.revision+=1}
        if left>0&&!data.is_empty(){
            let dst=if err{&mut self.stderr}else{&mut self.stdout};
            let start=dst.len();dst.extend_from_slice(&data[..left.min(data.len())]);let end=dst.len();
            if let Some(last)=self.order.last_mut().filter(|last|last.0==err&&last.2==start){last.2=end}
            else{self.order.push((err,start,end))}
            self.revision+=1;
        }
    }
    pub fn transcript(&self)->String{
        // Decode chunks in stream order. Retain an incomplete UTF-8 sequence
        // until the next chunk from that stream; don't split Japanese characters.
        let mut text=String::new();
        let mut pending=[Vec::<u8>::new(),Vec::<u8>::new()];
        for &(err,start,end) in &self.order{
            let i=usize::from(err);let stream=if err{&self.stderr}else{&self.stdout};
            let bytes=&mut pending[i];bytes.extend_from_slice(&stream[start..end]);
            match std::str::from_utf8(bytes){
                Ok(s)=>{text.push_str(s);bytes.clear();}
                Err(e) if e.error_len().is_none()=>{
                    let n=e.valid_up_to();text.push_str(std::str::from_utf8(&bytes[..n]).unwrap_or(""));
                    bytes.drain(..n);
                }
                Err(_)=>{text.push_str(&decode(bytes));bytes.clear();}
            }
        }
        if self.done{for bytes in pending{if !bytes.is_empty(){text.push_str(&decode(&bytes))}}}
        text
    }
    fn log(&mut self,msg:&str){self.info.push_str(msg);self.info.push('\n');self.revision+=1}
}
pub fn decode(bytes:&[u8])->String{
    if let Ok(s)=std::str::from_utf8(bytes){return s.to_owned()}
    #[cfg(windows)] { let (s,_,bad)=encoding_rs::SHIFT_JIS.decode(bytes);if !bad{return s.into_owned()} }
    String::from_utf8_lossy(bytes).into_owned()
}
pub fn decode_file(bytes:&[u8])->String{
    if let Some(b)=bytes.strip_prefix(&[0xef,0xbb,0xbf]){return String::from_utf8_lossy(b).into_owned()}
    if bytes.starts_with(&[0xff,0xfe])||bytes.starts_with(&[0xfe,0xff]){
        let little=bytes.starts_with(&[0xff,0xfe]);
        let units:Vec<u16>=bytes[2..].chunks_exact(2).map(|c|if little{u16::from_le_bytes([c[0],c[1]])}else{u16::from_be_bytes([c[0],c[1]])}).collect();
        return String::from_utf16_lossy(&units)
    }
    if let Ok(s)=std::str::from_utf8(bytes){return s.into()}
    let (s,_,bad)=encoding_rs::SHIFT_JIS.decode(bytes);if !bad{return s.into_owned()}
    String::from_utf8_lossy(bytes).into_owned()
}
pub struct Job {pub output:Arc<Mutex<Output>>,stop:Arc<AtomicBool>,input:mpsc::SyncSender<String>,worker:Option<thread::JoinHandle<()>>}
impl Job{
    pub fn start(lang:Lang,code:String,args:String,interactive:bool,check:bool)->Self{
        let output=Arc::new(Mutex::new(Output::default()));let stop=Arc::new(AtomicBool::new(false));
        let (tx,rx)=mpsc::sync_channel(32);let out=output.clone();let halt=stop.clone();
        let worker=thread::spawn(move||{
            let result=run(lang,&code,&args,interactive,check,&out,&halt,&rx);
            let mut o=out.lock().unwrap();
            if halt.load(Ordering::Relaxed){o.log("■ 停止しました")}
            else if let Err(e)=result{o.log(&format!("エラー: {e}"))}
            else{o.log("✓ 完了")}
            o.done=true;
        });
        Self{output,stop,input:tx,worker:Some(worker)}
    }
    pub fn stop(&self){self.stop.store(true,Ordering::Relaxed)}
    pub fn send(&self,line:String)->Result<(),String>{
        if self.done(){return Err("実行中ではありません".into())}
        if line.len()>64*1024{return Err("入力は64 KiBまでです".into())}
        self.input.try_send(line).map_err(|_|"入力待ちが多すぎます。少し待ってから送信してください。".into())
    }
    pub fn done(&self)->bool{self.output.lock().unwrap().done}
}
impl Drop for Job{fn drop(&mut self){self.stop();if let Some(t)=self.worker.take(){let _=t.join();}}}
fn configure(cmd:&mut Command){
    #[cfg(windows)]{use std::os::windows::process::CommandExt;cmd.creation_flags(0x08000000);}
    #[cfg(unix)]{use std::os::unix::process::CommandExt;cmd.process_group(0);}
}
fn terminate(child:&mut Child){
    #[cfg(windows)]{
        let mut cmd=Command::new("taskkill");configure(&mut cmd);let _=cmd.args(["/F","/T","/PID",&child.id().to_string()]).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
    #[cfg(unix)]{unsafe{libc::kill(-(child.id() as i32),libc::SIGKILL);}}
    let _=child.kill();let _=child.wait();
}
pub fn hidden_command(name:&str)->Command{let mut c=Command::new(name);configure(&mut c);c}
fn command(mut cmd:Command,out:&Arc<Mutex<Output>>,stop:&AtomicBool,rx:&mpsc::Receiver<String>,stdin:bool,limit:Option<Duration>)->Result<(),String>{
    if stop.load(Ordering::Relaxed){return Err("cancelled".into())}
    configure(&mut cmd);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped()).stdin(if stdin{Stdio::piped()}else{Stdio::null()});
    let mut child=cmd.spawn().map_err(|e|format!("{}: {e}",cmd.get_program().to_string_lossy()))?;
    let reader=|mut stream:Box<dyn Read+Send>,err|{
        let out=out.clone();thread::spawn(move||{let mut buf=[0;4096];while let Ok(n)=stream.read(&mut buf){if n==0{break}out.lock().unwrap().append(err,&buf[..n]);}})
    };
    let stdout=reader(Box::new(child.stdout.take().unwrap()),false);
    let stderr=reader(Box::new(child.stderr.take().unwrap()),true);
    let (input,writer)=if let Some(mut pipe)=child.stdin.take(){
        let (tx,rx)=mpsc::sync_channel::<String>(32);
        let t=thread::spawn(move||{while let Ok(line)=rx.recv(){if writeln!(pipe,"{line}").and_then(|_|pipe.flush()).is_err(){break}}});
        (Some(tx),Some(t))
    }else{(None,None)};
    let now=std::time::Instant::now();
    let mut pending=None;
    let result=loop{
        if stop.load(Ordering::Relaxed){terminate(&mut child);break Err("cancelled".to_owned())}
        if limit.is_some_and(|d|now.elapsed()>d){terminate(&mut child);break Err("検査・コンパイルがタイムアウトしました".into())}
        match child.try_wait(){
            Ok(Some(s))=>break if s.success(){Ok(())}else{Err(format!("終了コード: {s}"))},
            Ok(None)=>{},
            Err(e)=>{terminate(&mut child);break Err(e.to_string())}
        }
        if let Some(tx)=&input{
            // Leave queued input untouched during the compile/check stage.
            loop{
                let Some(line)=pending.take().or_else(||rx.try_recv().ok()) else{break};
                match tx.try_send(line){
                    Ok(())=>{},
                    Err(mpsc::TrySendError::Full(line))=>{pending=Some(line);break},
                    Err(mpsc::TrySendError::Disconnected(_))=>break,
                }
            }
        }
        thread::sleep(Duration::from_millis(30));
    };
    // Detached descendants may keep pipes open. Never wait indefinitely on them.
    drop(input);
    let wait=std::time::Instant::now();
    while (!stdout.is_finished()||!stderr.is_finished())&&wait.elapsed()<Duration::from_millis(500){thread::sleep(Duration::from_millis(10))}
    if stdout.is_finished(){let _=stdout.join();}
    if stderr.is_finished(){let _=stderr.join();}
    if let Some(w)=writer{if w.is_finished(){let _=w.join();}}
    result
}
fn find_executable(name:&str)->Option<PathBuf>{
    let paths=std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&paths){
        let path=dir.join(name);if path.is_file(){return Some(path)}
        #[cfg(windows)]{
            let path=dir.join(format!("{name}.exe"));if path.is_file(){return Some(path)}
        }
    }
    None
}
fn python()->Result<(PathBuf,Vec<&'static str>),String>{
    #[cfg(windows)]
    if let Some(p)=find_executable("py"){return Ok((p,vec!["-3"]))}
    for name in ["python3","python"]{
        if let Some(p)=find_executable(name){return Ok((p,vec![]))}
    }
    Err("Python 3 が見つかりません。PATHを確認してください。".into())
}
pub fn vscode_command(path:&Path)->Result<Command,String>{
    #[cfg(windows)]{
        // Call Code.exe directly: do not interpolate arbitrary paths in cmd.exe.
        for var in ["LOCALAPPDATA","ProgramFiles","ProgramFiles(x86)"]{
            if let Some(dir)=std::env::var_os(var){
                let dir=PathBuf::from(dir);
                for relative in ["Programs/Microsoft VS Code/Code.exe","Microsoft VS Code/Code.exe"]{
                    let exe=dir.join(relative);
                    if exe.is_file(){let mut c=Command::new(exe);configure(&mut c);c.arg("-n").arg(path);return Ok(c)}
                }
            }
        }
        if let Some(exe)=find_executable("Code.exe"){let mut c=Command::new(exe);configure(&mut c);c.arg("-n").arg(path);return Ok(c)}
        return Err("VS Code (Code.exe) が見つかりません。".into())
    }
    #[cfg(not(windows))]{
        let mut c=hidden_command("code");c.arg("-n").arg(path);Ok(c)
    }
}
pub fn java_name(code:&str)->String{
    let mut it=code.split(|c:char|!c.is_alphanumeric()&&c!='_'&&c!='$').filter(|s|!s.is_empty());
    while let Some(s)=it.next(){if s=="class"{if let Some(name)=it.next(){if name.chars().next().is_some_and(|c|c.is_alphabetic()||c=='_'){return name.into()}}}}
    "Main".into()
}
fn run(lang:Lang,code:&str,args:&str,interactive:bool,check:bool,out:&Arc<Mutex<Output>>,stop:&AtomicBool,rx:&mpsc::Receiver<String>)->Result<(),String>{
    let args=shlex::split(args).ok_or("引数の引用符を確認してください")?;
    let tmp=tempfile::tempdir().map_err(|e|e.to_string())?;
    let dir=tmp.path();
    let name=if lang==Lang::Java{format!("{}.java",java_name(code))}else{format!("Kakisute_code.{}",lang.ext())};
    let path=dir.join(&name);std::fs::write(&path,code).map_err(|e|e.to_string())?;
    let exe=dir.join(if cfg!(windows){"program.exe"}else{"program"});
    let invoke=|c:Command,stdin,timeout|command(c,out,stop,rx,stdin,timeout);
    let timeout=Some(Duration::from_secs(45));
    let mut cmd;
    match lang{
        Lang::Python=>{
            let (p,flags)=python()?;cmd=Command::new(p);cmd.args(flags).current_dir(dir).env("PYTHONUTF8","1").env("PYTHONIOENCODING","utf-8");
            if check{cmd.args(["-I","-X","utf8","-m","py_compile"]).arg(&path);}
            else{cmd.arg("-u");if interactive{cmd.arg("-i");}cmd.arg(&path).args(args);}
            invoke(cmd,!check,if check{timeout}else{None})?;
        }
        Lang::C=>{
            let names=if cfg!(target_os="macos"){["clang","gcc"]}else{["gcc","clang"]};
            let (name,compiler)=names.into_iter().find_map(|n|find_executable(n).map(|p|(n,p))).ok_or("GCC / Clang が見つかりません")?;
            cmd=Command::new(compiler);
            cmd.current_dir(dir).env("LC_ALL","C").args(["-std=c17","-Wall","-Wextra","-Wshadow","-Wfloat-conversion","-fdiagnostics-color=never"]);
            if name=="gcc"{cmd.args(["-finput-charset=UTF-8","-fexec-charset=UTF-8"]);}
            if check{cmd.arg("-fsyntax-only").arg(&path);}
            else{cmd.arg(&path).arg("-o").arg(&exe);if !cfg!(windows){cmd.arg("-lm");}}
            invoke(cmd,false,timeout)?;
            if !check{let mut c=Command::new(&exe);c.current_dir(dir).args(args);invoke(c,true,None)?;}
        }
        Lang::Java=>{
            if check{cmd=Command::new("javac");cmd.current_dir(dir).args(["-proc:none","-Xlint","-encoding","UTF-8"]).arg(&path);}
            else{cmd=Command::new("java");cmd.current_dir(dir).args(["-Dfile.encoding=UTF-8","-Dstdout.encoding=UTF-8","-Dstderr.encoding=UTF-8"]).arg(&path).args(args);}
            invoke(cmd,!check,if check{timeout}else{None})?;
        }
        Lang::Go=>{
            let mut c=Command::new("go");c.current_dir(dir).env("GOENV","off").env("GOPATH",dir.join("gopath")).env("GO111MODULE","off").env("GOWORK","off").env("GOTOOLCHAIN","local").env("GOPROXY","off").env("GOSUMDB","off").env("GOFLAGS","").env("CGO_ENABLED","0");
            c.args(["build","-o"]).arg(&exe).arg(&path);
            invoke(c,false,timeout)?;
            if !check{let mut c=Command::new(&exe);c.current_dir(dir).args(args);invoke(c,true,None)?;}
        }
    }
    Ok(())
}
pub fn japanese(stderr:&str,info:&str)->String{
    let mut result=Vec::new();
    for line in stderr.lines(){
        let l=line.to_lowercase();
        if (l.contains("unused parameter")||l.contains("unused-parameter"))&&(l.contains("'argc'")||l.contains("'argv'")||l.contains("‘argc’")||l.contains("‘argv’")){continue}
        let help=if l.contains("undefined")||l.contains("undeclared")||l.contains("not defined")||l.contains("cannot find symbol"){"変数・関数が定義されているか、名前の綴りを確認しましょう。"}
        else if l.contains("unused")||l.contains("not used"){"宣言した変数やimportが使われていません。"}
        else if l.contains("syntaxerror")||l.contains("syntax error")||l.contains("expected"){"文法上の誤りです。括弧・引用符・セミコロンなどを確認しましょう。"}
        else if l.contains("indentationerror"){"インデントの深さを揃えましょう。"}
        else if l.contains("typeerror")||l.contains("incompatible types")||l.contains("cannot use"){"値の型が合っているか確認しましょう。"}
        else if l.contains("warning"){"警告：実行できても意図した動作にならない可能性があります。"}
        else if l.contains("error")||l.contains("exception")||l.contains("panic:"){"エラーが発生しました。原文と指摘された行を確認しましょう。"}
        else{continue};
        result.push(format!("{help}\n原文: {line}"));
        if result.len()>=30{break}
    }
    if result.is_empty()&&(info.contains("Error:")||info.contains("エラー:")){result.push("処理に失敗しました。処理系のインストール・PATHや、実行結果を確認してください。".into())}
    result.join("\n\n")
}
pub fn save_source(dir:&Path,lang:Lang,code:&str)->io::Result<PathBuf>{
    std::fs::create_dir_all(dir)?;
    let name=if lang==Lang::Java{format!("{}.java",java_name(code))}else{format!("Kakisute_code.{}",lang.ext())};
    let path=dir.join(name);std::fs::write(&path,code)?;Ok(path)
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test] fn utf8(){assert_eq!(decode("こんにちは".as_bytes()),"こんにちは")}
    #[test] fn bilingual(){assert!(japanese("x: error: undefined variable","").contains("定義"))}
    #[test] fn java(){assert_eq!(java_name("public class Test {}"),"Test")}
}

#[cfg(test)]
mod regression_tests{
    use super::*;
    #[test] fn output_limit_notifies(){
        let mut o=Output::default();o.append(false,&vec![b'a';LIMIT]);let before=o.revision;o.append(true,b"x");
        assert!(o.truncated);assert!(o.revision>before);assert_eq!(o.stdout.len(),LIMIT);
    }
    #[test] fn source_encodings(){
        assert_eq!(decode_file(&[0xef,0xbb,0xbf,b'a']),"a");
        assert_eq!(decode_file(&[0xff,0xfe,0xe5,0x65]),"日");
        assert_eq!(decode_file(&[0xfe,0xff,0x65,0xe5]),"日");
        assert_eq!(decode_file(&[0x93,0xfa]),"日");
    }
    #[test] fn python_run_with_input(){
        if python().is_err(){return}
        let j=Job::start(Lang::Python,"print(input(), flush=True)\n".into(),"".into(),false,false);
        j.send("日本語".into()).unwrap();
        let start=std::time::Instant::now();
        while !j.done()&&start.elapsed()<Duration::from_secs(15){thread::sleep(Duration::from_millis(20));}
        assert!(j.done());let o=j.output.lock().unwrap();assert!(decode(&o.stdout).contains("日本語"),"{}",o.info);
    }
    #[test] fn compile_stage_preserves_input(){
        if find_executable("gcc").is_none()&&find_executable("clang").is_none(){return}
        let code="#include <stdio.h>\nint main(void){int a; if(scanf(\"%d\", &a)==1) printf(\"%d\\n\",a+1);return 0;}";
        let j=Job::start(Lang::C,code.into(),"".into(),false,false);j.send("41".into()).unwrap();
        let start=std::time::Instant::now();
        while !j.done()&&start.elapsed()<Duration::from_secs(20){thread::sleep(Duration::from_millis(20));}
        assert!(j.done());let o=j.output.lock().unwrap();assert!(decode(&o.stdout).contains("42"),"{} {}",decode(&o.stderr),o.info);
    }
    #[test] fn stopping_python(){
        if python().is_err(){return}
        let j=Job::start(Lang::Python,"import time\nwhile True: time.sleep(1)\n".into(),"".into(),false,false);
        thread::sleep(Duration::from_millis(300));j.stop();
        let start=std::time::Instant::now();
        while !j.done()&&start.elapsed()<Duration::from_secs(8){thread::sleep(Duration::from_millis(20));}
        assert!(j.done());assert!(j.output.lock().unwrap().info.contains("停止"));
    }
}

#[cfg(test)]
mod transcript_tests{
    use super::*;
    #[test] fn combines_output_without_technical_headers(){
        let mut o=Output::default();
        o.append(false,b"one\n");o.append(true,b"warning\n");o.append(false,b"two\n");
        assert_eq!(o.transcript(),"one\nwarning\ntwo\n");
        assert_eq!(o.stderr,b"warning\n");
    }
    #[test] fn split_utf8_survives_interleaving(){
        let mut o=Output::default();let s="日".as_bytes();
        o.append(false,&s[..2]);o.append(true,b"warning\n");o.append(false,&s[2..]);
        assert_eq!(o.transcript(),"warning\n日");
    }
}

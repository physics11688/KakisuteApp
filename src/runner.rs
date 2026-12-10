use crate::editor::Lang;
use std::{io::{self,Read,Write},path::{Path,PathBuf},process::{Command,Child,Stdio},sync::{Arc,Mutex,mpsc,atomic::{AtomicBool,Ordering}},thread,time::Duration};
const LIMIT:usize=1024*1024;
#[derive(Default)]
pub struct Output { pub stdout:Vec<u8>,pub stderr:Vec<u8>,pub info:String,pub revision:u64,pub done:bool,pub truncated:bool }
impl Output{
    fn append(&mut self,err:bool,data:&[u8]){
        let left=LIMIT.saturating_sub(self.stdout.len()+self.stderr.len());
        if data.len()>left{self.truncated=true}
        if left>0{let dst=if err{&mut self.stderr}else{&mut self.stdout};dst.extend_from_slice(&data[..left.min(data.len())]);self.revision+=1}
    }
    fn log(&mut self,msg:&str){self.info.push_str(msg);self.info.push('\n');self.revision+=1}
}
pub fn decode(bytes:&[u8])->String{
    if let Ok(s)=std::str::from_utf8(bytes){return s.to_owned()}
    #[cfg(windows)] { let (s,_,bad)=encoding_rs::SHIFT_JIS.decode(bytes);if !bad{return s.into_owned()} }
    String::from_utf8_lossy(bytes).into_owned()
}
pub struct Job {pub output:Arc<Mutex<Output>>,stop:Arc<AtomicBool>,input:mpsc::Sender<String>,worker:Option<thread::JoinHandle<()>>}
impl Job{
    pub fn start(lang:Lang,code:String,args:String,interactive:bool,check:bool)->Self{
        let output=Arc::new(Mutex::new(Output::default()));let stop=Arc::new(AtomicBool::new(false));
        let (tx,rx)=mpsc::channel();let out=output.clone();let halt=stop.clone();
        let worker=thread::spawn(move||{
            let result=run(lang,&code,&args,interactive,check,&out,&halt,&rx);
            let mut o=out.lock().unwrap();
            if halt.load(Ordering::Relaxed){o.log("■ 停止しました")}
            else if let Err(e)=result{o.log(&format!("Error: {e}"))}
            else{o.log("✓ 完了")}
            o.done=true;
        });
        Self{output,stop,input:tx,worker:Some(worker)}
    }
    pub fn stop(&self){self.stop.store(true,Ordering::Relaxed)}
    pub fn send(&self,line:String){let _=self.input.send(line);}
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
    let result=loop{
        if stop.load(Ordering::Relaxed){terminate(&mut child);break Err("cancelled".to_owned())}
        if limit.is_some_and(|d|now.elapsed()>d){terminate(&mut child);break Err("検査・コンパイルがタイムアウトしました".into())}
        match child.try_wait(){
            Ok(Some(s))=>break if s.success(){Ok(())}else{Err(format!("終了コード: {s}"))},
            Ok(None)=>{},
            Err(e)=>{terminate(&mut child);break Err(e.to_string())}
        }
        while let Ok(line)=rx.try_recv(){if let Some(tx)=&input{let _=tx.try_send(line);}}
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
fn python()->(&'static str,Vec<&'static str>){
    #[cfg(windows)] {("py",vec!["-3"])}
    #[cfg(not(windows))] {("python3",vec![])}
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
            let (p,flags)=python();cmd=Command::new(p);cmd.args(flags).current_dir(dir).env("PYTHONUTF8","1").env("PYTHONIOENCODING","utf-8");
            if check{cmd.args(["-I","-m","py_compile"]).arg(&path);}
            else{cmd.arg("-u");if interactive{cmd.arg("-i");}cmd.arg(&path).args(args);}
            invoke(cmd,!check,if check{timeout}else{None})?;
        }
        Lang::C=>{
            cmd=Command::new(if cfg!(target_os="macos"){"clang"}else{"gcc"});
            cmd.current_dir(dir).env("LC_ALL","C").args(["-std=c17","-Wall","-Wextra","-Wshadow","-Wfloat-conversion","-fdiagnostics-color=never"]);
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
    if result.is_empty()&&info.contains("Error:"){result.push("処理に失敗しました。処理系のインストール・PATHや、実行結果を確認してください。".into())}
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

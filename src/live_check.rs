//! Debounced syntax checks, separate from user execution.
use crate::{editor::Lang, runner, diagnostic::{self,Diagnostic}};
use std::time::{Duration,Instant};
const DELAY:Duration=Duration::from_millis(800);
const MAX_CODE:usize=512*1024;
#[derive(Clone,Copy,Debug,PartialEq,Eq)]
pub enum State{Waiting,Checking,Ready,Unavailable,TooLarge}
struct Active{lang:Lang,source:String,job:runner::Job}
pub struct Live{
    lang:Lang,source:String,changed:Instant,active:Option<Active>,
    pub state:State,pub diagnostics:Vec<Diagnostic>,pub failure:String,
}
impl Live{
    pub fn new()->Self{Self{lang:Lang::Python,source:String::new(),changed:Instant::now(),active:None,state:State::Waiting,diagnostics:Vec::new(),failure:String::new()}}
    pub fn matches(&self,lang:Lang,code:&str)->bool{self.lang==lang&&self.source==code}
    pub fn tick(&mut self,lang:Lang,code:&str,suspended:bool,force:bool){
        if !self.matches(lang,code)||force{
            if let Some(a)=&self.active{a.job.stop();}
            self.lang=lang;self.source=code.into();self.changed=Instant::now();
            self.diagnostics.clear();self.failure.clear();self.state=State::Waiting;
        }
        // Do not join a running worker on the GUI thread. Wait until it has
        // finished, including when an old check has been cancelled.
        if self.active.as_ref().is_some_and(|a|a.job.done()){
            let a=self.active.take().unwrap();
            if a.lang==self.lang&&a.source==self.source&&self.state==State::Checking{
                let o=a.job.output.lock().unwrap();
                let raw=runner::decode(&o.stderr);
                self.diagnostics=diagnostic::parse(&raw,&o.info);
                if a.lang==Lang::Python&&o.info.contains("✓ 完了"){
                    match diagnostic::python_static(&runner::decode(&o.stdout)){
                        Ok(items)=>self.diagnostics=items,
                        Err(_)=>{self.state=State::Unavailable;self.failure="Python検査結果の読み取りに失敗しました".into();return}
                    }
                }
                let infrastructure=self.diagnostics.iter().any(|d|d.line==0&&d.is_error());
                let has_source_error=self.diagnostics.iter().any(|d|d.line>0&&d.is_error());
                if infrastructure&&!has_source_error{
                    self.failure=self.diagnostics.iter().filter(|d|d.line==0&&d.is_error()).map(|d|d.original.as_str()).collect::<Vec<_>>().join("\n");
                    self.diagnostics.retain(|d|d.line>0);
                    self.state=State::Unavailable;
                }else{self.state=State::Ready;}
            }
        }
        if suspended{
            if let Some(a)=&self.active{a.job.stop();}
            if self.state==State::Checking{self.state=State::Waiting;self.changed=Instant::now();}
            return
        }
        if self.state==State::Waiting&&self.active.is_none()&&(force||self.changed.elapsed()>=DELAY){
            if code.len()>MAX_CODE&&!force{self.state=State::TooLarge;return}
            if code.trim().is_empty(){self.state=State::Ready;return}
            self.active=Some(Active{lang,source:code.into(),job:runner::Job::start(lang,code.into(),String::new(),false,true)});
            self.state=State::Checking;
        }
    }
    pub fn pending(&self)->bool{self.active.is_some()||matches!(self.state,State::Waiting|State::Checking)}
}
#[cfg(test)]
mod tests{
    use super::*;
    fn wait(l:&mut Live,code:&str){
        let start=Instant::now();
        while l.pending()&&start.elapsed()<Duration::from_secs(25){l.tick(Lang::Python,code,false,false);std::thread::sleep(Duration::from_millis(20))}
        assert!(!l.pending(),"check timed out");
    }
    #[test]fn screenshot_syntax_errors_and_recovery(){
        let mut l=Live::new();
        let first="print(\"Hello, World!\")\nvar =\n\nif var=1:\n    print(\"Hello\")";
        l.tick(Lang::Python,first,false,true);wait(&mut l,first);
        if l.state==State::Unavailable&&l.failure.contains("見つかりません"){return}
        assert_eq!(l.state,State::Ready,"{}",l.failure);
        assert!(l.diagnostics.iter().any(|d|d.line==2&&d.is_error()),"{:?}",l.diagnostics);
        let second="print(\"Hello, World!\")\nvar = 1\n\nif var=1:\n    print(\"Hello\")";
        l.tick(Lang::Python,second,false,true);wait(&mut l,second);
        assert!(l.diagnostics.iter().any(|d|d.line==4&&d.is_error()),"{:?}",l.diagnostics);
        let fixed="print(\"Hello, World!\")\nvar = 1\n\nif var==1:\n    print(\"Hello\")";
        l.tick(Lang::Python,fixed,false,true);wait(&mut l,fixed);
        assert_eq!(l.state,State::Ready);assert!(l.diagnostics.is_empty());
        let undefined="print(unknown_variable)";
        l.tick(Lang::Python,undefined,false,true);wait(&mut l,undefined);
        assert!(l.diagnostics.iter().any(|d|d.line==1&&!d.is_error()&&d.original.contains("unknown_variable")));
    }
    #[test]fn stale_check_never_applies(){
        let mut l=Live::new();l.tick(Lang::Python,"var =",false,true);
        l.tick(Lang::Python,"",false,false);wait(&mut l,"");
        assert_eq!(l.state,State::Ready);assert!(l.diagnostics.is_empty());
    }
}

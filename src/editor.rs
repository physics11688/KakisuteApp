use serde::{Deserialize, Serialize};
use std::ops::Range;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Lang { Python, C, Java, Go }
impl Lang {
    pub const ALL: [Self; 4] = [Self::Python, Self::C, Self::Java, Self::Go];
    pub fn name(self) -> &'static str {
        match self { Self::Python=>"Python",Self::C=>"C",Self::Java=>"Java",Self::Go=>"Go" }
    }
    pub fn ext(self) -> &'static str {
        match self { Self::Python=>"py",Self::C=>"c",Self::Java=>"java",Self::Go=>"go" }
    }
    pub fn index(self) -> usize { match self {Self::Python=>0,Self::C=>1,Self::Java=>2,Self::Go=>3} }
    pub fn template(self) -> &'static str {
        match self {
            Self::Python=>"print(\"Hello, World!\")\n",
            Self::C=>"#include <stdio.h>\n\nint main(void) {\n    printf(\"Hello, World!\\n\");\n    return 0;\n}\n",
            Self::Java=>"public class Main {\n    public static void main(String[] args) {\n        System.out.println(\"Hello, World!\");\n    }\n}\n",
            Self::Go=>"package main\n\nimport \"fmt\"\n\nfunc main() {\n    fmt.Println(\"Hello, World!\")\n}\n",
        }
    }
    pub fn from_extension(ext:&str)->Option<Self> {
        match ext.to_ascii_lowercase().as_str() {"py"=>Some(Self::Python),"c"|"h"=>Some(Self::C),"java"=>Some(Self::Java),"go"=>Some(Self::Go),_=>None}
    }
    pub fn words(self)-> &'static str {
        match self {
            Self::Python=>"and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield print input range len list dict set tuple int float str enumerate zip sorted open sum min max math.sqrt math.sin random.randint",
            Self::C=>"auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while printf scanf puts fgets malloc calloc realloc free strlen strcmp strcpy NULL FILE include define",
            Self::Java=>"abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new null package private protected public return short static super switch synchronized this throw throws transient try void volatile while true false String System System.out.println System.out.print Scanner ArrayList Math.sqrt Math.sin",
            Self::Go=>"break default func interface select case defer go map struct chan else goto package switch const fallthrough if range type continue for import return var bool byte error float32 float64 int int64 rune string uint any true false nil len cap append make new copy delete close panic recover print println fmt.Println fmt.Printf fmt.Scan math.Sqrt",
        }
    }
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Selection { pub anchor: usize, pub caret: usize }
impl Selection {
    pub fn range(self)->Range<usize>{self.anchor.min(self.caret)..self.anchor.max(self.caret)}
    pub fn at(i:usize)->Self{Self{anchor:i,caret:i}}
}
pub fn byte_at(text:&str,index:usize)->usize{text.char_indices().nth(index).map(|(i,_)|i).unwrap_or(text.len())}
pub fn char_at(text:&str,index:usize)->usize{
    let mut i=index.min(text.len());
    while !text.is_char_boundary(i){i-=1}
    text[..i].chars().count()
}
pub fn normalize_newlines(s:&str)->String{s.replace("\r\n","\n").replace('\r',"\n")}
fn line_start(s:&str,i:usize)->usize{s[..i].rfind('\n').map_or(0,|v|v+1)}
fn line_end(s:&str,i:usize)->usize{s[i..].find('\n').map_or(s.len(),|v|v+i)}
pub fn cut(s:&str,sel:Selection)->(String,String,Selection){
    let r=sel.range();let mut a=byte_at(s,r.start);let mut b=byte_at(s,r.end);
    let clip=if a==b{
        a=line_start(s,a);b=line_end(s,b);
        if b<s.len(){b+=1;s[a..b].to_owned()}
        else{let c=format!("{}\n",&s[a..b]);if a>0{a-=1}c}
    }else{s[a..b].to_owned()};
    let mut out=s.to_owned();out.replace_range(a..b,"");
    (out,clip,Selection::at(char_at(s,a)))
}
pub fn toggle_comment(s:&str,sel:Selection,lang:Lang)->(String,Selection){
    let r=sel.range();let a=byte_at(s,r.start);let b=byte_at(s,r.end);
    let first=line_start(s,a);
    let last=line_end(s,if b>a&&b==line_start(s,b){b-1}else{b});
    let marker=if lang==Lang::Python{"#"}else{"//"};
    let lines:Vec<_>=s[first..last].split('\n').collect();
    let nonblank:Vec<_>=lines.iter().filter(|l|!l.trim().is_empty()).collect();
    let uncomment=!nonblank.is_empty()&&nonblank.iter().all(|l|l.trim_start_matches([' ','\t']).starts_with(marker));
    let indent=nonblank.iter().map(|l|l.len()-l.trim_start_matches([' ','\t']).len()).min().unwrap_or_else(||lines[0].len()-lines[0].trim_start_matches([' ','\t']).len());
    let mut out=String::new();let mut offset=first;let mut edits=Vec::new();
    out.push_str(&s[..first]);
    for (i,line) in lines.iter().enumerate(){
        if i>0{out.push('\n')}
        if line.trim().is_empty()&&lines.len()>1{out.push_str(line)}
        else if uncomment{
            let p=line.len()-line.trim_start_matches([' ','\t']).len();
            let mut n=marker.len();if line.as_bytes().get(p+n)==Some(&b' '){n+=1}
            out.push_str(&line[..p]);out.push_str(&line[p+n..]);edits.push((offset+p,n,0));
        }else{
            let p=indent.min(line.len());
            out.push_str(&line[..p]);out.push_str(marker);out.push(' ');out.push_str(&line[p..]);edits.push((offset+p,0,marker.len()+1));
        }
        offset+=line.len()+1;
    }
    out.push_str(&s[last..]);
    let map=|i:usize|{
        let i=byte_at(s,i);let mut delta=0isize;
        for &(p,removed,inserted) in &edits{
            if i<p{break}
            if i<p+removed{return char_at(&out,(p as isize+delta+inserted as isize) as usize)}
            delta+=inserted as isize-removed as isize;
        }
        char_at(&out,(i as isize+delta) as usize)
    };
    let selection=Selection{anchor:map(sel.anchor),caret:map(sel.caret)};
    (out,selection)
}
#[derive(Clone)]
struct Edit { start:usize, removed:String, inserted:String, before:Selection, after:Selection }
pub struct History { past:Vec<Edit>, future:Vec<Edit>, bytes:usize }
impl Default for History {fn default()->Self{Self{past:vec![],future:vec![],bytes:0}}}
impl Edit {fn size(&self)->usize{self.removed.len()+self.inserted.len()+64}}
impl History {
    pub fn can_undo(&self)->bool{!self.past.is_empty()}
    pub fn can_redo(&self)->bool{!self.future.is_empty()}
    pub fn record(&mut self,before:&str,after:&str,a:Selection,b:Selection){
        self.record_inner(before,after,a,b,false);
    }
    pub fn clear_to_template(&mut self,text:&mut String,lang:Lang,before:Selection)->Option<Selection>{
        let template=lang.template();
        if text==template{return None}
        let after=Selection::at(template.chars().count());
        self.record_inner(text,template,before,after,true);
        *text=template.to_owned();
        Some(after)
    }
    fn record_inner(&mut self,before:&str,after:&str,a:Selection,b:Selection,keep_clear:bool){
        if before==after{return}
        for e in self.future.drain(..){self.bytes-=e.size()}
        let prefix=before.chars().zip(after.chars()).take_while(|(x,y)|x==y).map(|(x,_)|x.len_utf8()).sum::<usize>();
        let suffix=before[prefix..].chars().rev().zip(after[prefix..].chars().rev()).take_while(|(x,y)|x==y).map(|(x,_)|x.len_utf8()).sum::<usize>();
        let edit=Edit{start:prefix,removed:before[prefix..before.len()-suffix].to_owned(),inserted:after[prefix..after.len()-suffix].to_owned(),before:a,after:b};
        self.bytes+=edit.size();self.past.push(edit);
        // Preserve the latest clear itself even when its diff exceeds the budget.
        // The usual limit applies again after another edit.
        while self.past.len()>150||(self.bytes>2*1024*1024&&(!keep_clear||self.past.len()>1)){self.bytes-=self.past.remove(0).size()}
    }
    pub fn undo(&mut self,text:&mut String)->Option<Selection>{
        let e=self.past.pop()?;
        if text.get(e.start..e.start+e.inserted.len())!=Some(e.inserted.as_str()){*self=Self::default();return None}
        text.replace_range(e.start..e.start+e.inserted.len(),&e.removed);let sel=e.before;self.future.push(e);Some(sel)
    }
    pub fn redo(&mut self,text:&mut String)->Option<Selection>{
        let e=self.future.pop()?;
        if text.get(e.start..e.start+e.removed.len())!=Some(e.removed.as_str()){*self=Self::default();return None}
        text.replace_range(e.start..e.start+e.removed.len(),&e.inserted);let sel=e.after;self.past.push(e);Some(sel)
    }
}
pub fn completion(text:&str,caret:usize,lang:Lang)->(Range<usize>,Vec<String>){
    let at=byte_at(text,caret);
    let start=text[..at].char_indices().rev().find(|(_,c)|!c.is_alphanumeric()&&*c!='_'&&*c!='.').map_or(0,|(i,c)|i+c.len_utf8());
    let end=text[at..].char_indices().find(|(_,c)|!c.is_alphanumeric()&&*c!='_').map_or(text.len(),|(i,_)|at+i);
    let prefix=&text[start..at];let mut words:Vec<String>=lang.words().split_whitespace().chain(text.split(|c:char|!c.is_alphanumeric()&&c!='_')).filter(|w|!w.is_empty()&&w.starts_with(prefix)&&*w!=prefix).map(str::to_owned).collect();
    words.sort();words.dedup();words.truncate(30);(start..end,words)
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test] fn line_cut(){assert_eq!(cut("a\nb\nc",Selection::at(2)),("a\nc".into(),"b\n".into(),Selection::at(2)));assert_eq!(cut("a\nb",Selection::at(3)).0,"a")}
    #[test] fn comment_unicode(){let s="  日本語\n    x";let sel=Selection{anchor:0,caret:s.chars().count()};let (next,r)=toggle_comment(s,sel,Lang::Python);assert_eq!(next,"  # 日本語\n  #   x");assert_eq!(toggle_comment(&next,r,Lang::Python).0,s)}
    #[test] fn undo_unicode(){let mut h=History::default();let mut s="新😀".to_owned();h.record("旧😺",&s,Selection::at(1),Selection::at(2));assert_eq!(h.undo(&mut s),Some(Selection::at(1)));assert_eq!(s,"旧😺");h.redo(&mut s);assert_eq!(s,"新😀")}
    #[test] fn suggestions(){assert!(completion("fmt.Pr",6,Lang::Go).1.contains(&"fmt.Println".to_owned()))}
}

#[cfg(test)]
mod regressions{
    use super::*;
    #[test] fn fullwidth_space_comment_no_panic(){
        let s="　# 日本語\n　# 変数";let sel=Selection{anchor:0,caret:s.chars().count()};
        let (t,r)=toggle_comment(s,sel,Lang::Python);
        assert_eq!(toggle_comment(&t,r,Lang::Python).0,s);
    }
    #[test] fn completion_replaces_suffix(){
        let (r,rows)=completion("fmt.PrXYZ()",6,Lang::Go);
        assert_eq!(r,0..9);assert!(rows.contains(&"fmt.Println".into()));
    }
    #[test] fn history_mismatch_does_not_panic(){
        let mut h=History::default();h.record("","日本語",Selection::at(0),Selection::at(3));
        let mut s="x".to_string();assert_eq!(h.undo(&mut s),None);assert_eq!(s,"x");
    }
    #[test] fn newline_normalization(){assert_eq!(normalize_newlines("a\r\nb\rc"),"a\nb\nc")}
}

#[cfg(test)]
mod clear_regressions {
    use super::*;
    #[test] fn clear_all_languages_and_restore_selection(){
        for lang in Lang::ALL{
            let original="日本語😀\ncustom code\n".to_owned();
            let mut text=original.clone();
            let mut history=History::default();
            let before=Selection{anchor:6,caret:2};
            let after=Selection::at(lang.template().chars().count());
            assert_eq!(history.clear_to_template(&mut text,lang,before),Some(after));
            assert_eq!(text,lang.template());
            assert_eq!(history.clear_to_template(&mut text,lang,after),None);
            assert_eq!(history.undo(&mut text),Some(before));
            assert_eq!(text,original);
            assert_eq!(history.redo(&mut text),Some(after));
            assert_eq!(text,lang.template());
        }
    }
    #[test] fn oversized_clear_is_reversible(){
        let original="日".repeat(800_000);
        let mut text=original.clone();
        let mut history=History::default();
        let before=Selection::at(123);
        history.clear_to_template(&mut text,Lang::Python,before);
        assert!(history.can_undo());
        assert_eq!(history.undo(&mut text),Some(before));
        assert_eq!(text,original);
        assert!(history.redo(&mut text).is_some());
        assert_eq!(text,Lang::Python.template());
    }
}

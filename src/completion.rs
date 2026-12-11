//! Offline, context-aware completion based on the Go edition's dictionary.
use crate::editor::{Lang,Selection,byte_at,char_at};
use serde::Deserialize;
use regex::Regex;
use std::{collections::BTreeMap,ops::Range,sync::OnceLock};
#[derive(Clone,Debug,Deserialize)]
pub struct Item{
    pub lang:String,pub scope:String,pub name:String,
    #[serde(default)] pub signature:String,
    #[serde(default)] pub description:String,
    #[serde(default)] pub detail:String,
    pub kind:String,pub call:bool,
}
fn dictionary()->&'static [Item]{
    static DATA:OnceLock<Vec<Item>>=OnceLock::new();
    DATA.get_or_init(||serde_json::from_str(include_str!("completion_data.json")).expect("valid completion dictionary"))
}
fn id(c:char)->bool{c.is_alphanumeric()||c=='_'||c=='$'}
fn ident_start(c:char)->bool{c.is_alphabetic()||c=='_'||c=='$'}
fn lang_key(lang:Lang)->&'static str{lang.ext()}
fn local(lang:Lang,name:&str,kind:&str)->Item{Item{lang:lang_key(lang).into(),scope:String::new(),name:name.into(),signature:String::new(),description:String::new(),detail:String::new(),kind:kind.into(),call:false}}
// Keep byte offsets intact, including Japanese identifiers. A masked Unicode
// codepoint occupies the same number of ASCII spaces as its UTF-8 bytes.
fn mask(text:&str,lang:Lang)->(String,bool){mask_with_literals(text,lang,false)}
fn mask_with_literals(text:&str,lang:Lang,preserve_literals:bool)->(String,bool){let (s,c)=lex_context(text,lang,preserve_literals);(s,c.is_some())}
fn lex_context(text:&str,lang:Lang,preserve_literals:bool)->(String,Option<&str>){
    let mut out=text.as_bytes().to_vec();
    let mut i=0;let mut context=None;
    while i<text.len(){
        let tail=&text[i..];let ch=tail.chars().next().unwrap();
        let line=(lang==Lang::Python&&ch=='#')||(lang!=Lang::Python&&tail.starts_with("//"));
        let block=lang!=Lang::Python&&tail.starts_with("/*");
        let quote=ch=='"'||ch=='\''||(lang==Lang::Go&&ch=='\x60');
        if !line&&!block&&!quote{i+=ch.len_utf8();continue}
        let start=i;let close=if block{"*/"}else if quote&&lang==Lang::Python&&tail.starts_with("\"\"\""){"\"\"\""}else if quote&&lang==Lang::Python&&tail.starts_with("'''"){"'''"}else if quote{&tail[..ch.len_utf8()]}else{""};
        i+=if line{if lang==Lang::Python{1}else{2}}else{close.len()};
        let mut closed=false;
        while i<text.len(){
            let rest=&text[i..];let c=rest.chars().next().unwrap();
            if line&&c=='\n'{closed=true;break}
            if !line&&rest.starts_with(close){i+=close.len();closed=true;break}
            if quote&&close.len()==1&&ch!='\x60'&&c=='\n'{closed=true;break}
            if quote&&ch!='\x60'&&c=='\\'{i+=1;if i<text.len(){i+=text[i..].chars().next().unwrap().len_utf8()}continue}
            i+=c.len_utf8();
        }
        for byte in &mut out[start..i]{if *byte!=b'\n'{*byte=if preserve_literals&&quote{b'x'}else{b' '}}}
        context=if i==text.len()&&!closed{Some(if line||block{"comment"}else{close})}else{None};
    }
    (String::from_utf8(out).unwrap(),context)
}
fn regex(slot:&'static OnceLock<Regex>,pat:&str)->&'static Regex{slot.get_or_init(||Regex::new(pat).unwrap())}
fn rows(lang:Lang,scope:&str)->Vec<Item>{dictionary().iter().filter(|r|r.lang==lang_key(lang)&&r.scope==scope).cloned().collect()}
fn resolve(lang:Lang,chain:&str,code:&str)->Vec<Item>{
    let direct=rows(lang,chain);if !direct.is_empty(){return direct}
    let first=chain.split('.').next().unwrap_or("");let tail=&chain[first.len()..];
    static PY_ALIAS:OnceLock<Regex>=OnceLock::new();
    static PY_ASSIGN:OnceLock<Regex>=OnceLock::new();
    static JAVA:OnceLock<Regex>=OnceLock::new();
    static GO_ALIAS:OnceLock<Regex>=OnceLock::new();
    match lang{
        Lang::Python=>{
            for m in regex(&PY_ALIAS,r"(?m)^[ \t]*import\s+([\w.]+)\s+as\s+(\w+)").captures_iter(code){
                if &m[2]==first{return rows(lang,&format!("{}{}", &m[1],tail))}
            }
            if tail.is_empty(){
                for m in regex(&PY_ASSIGN,r"(?m)^[ \t]*([\p{L}_][\p{L}\p{N}_]*)\s*=\s*([^\n]+)").captures_iter(code){
                    if &m[1]!=first{continue}
                    let expr=m[2].trim();let scope=if expr.starts_with('[')||expr.starts_with("list("){"list"}else if expr.starts_with('{')||expr.starts_with("dict("){"dict"}else if expr.starts_with('"')||expr.starts_with('\'')||expr.starts_with("str("){"str"}else{""};
                    if !scope.is_empty(){return rows(lang,scope)}
                }
            }
        }
        Lang::Java=>if tail.is_empty(){
            let masked=mask(code,lang).0;
            for m in regex(&JAVA,r"\b(String|Scanner|ArrayList|List)\s*(?:<[^>\n]+>)?\s+([\p{L}_$][\p{L}\p{N}_$]*)").captures_iter(&masked){
                if &m[2]==first{return rows(lang,&m[1])}
            }
        },
        Lang::Go=>if tail.is_empty(){
            for m in regex(&GO_ALIAS,r#"(?m)^[ \t]*(?:import[ \t]+)?([\w]+)[ \t]+"([^"\r\n]+)""#).captures_iter(code){
                if &m[1]==first{return dictionary().iter().filter(|r|r.lang=="go"&&r.detail==m[2]&&!r.scope.is_empty()).cloned().collect()}
            }
        },
        Lang::C=>{},
    }
    Vec::new()
}
fn globals(lang:Lang,code:&str)->Vec<Item>{
    let mut result=BTreeMap::new();
    for word in lang.words().split_whitespace().filter(|w|!w.contains('.')){result.insert(word.to_owned(),local(lang,word,"キーワード"));}
    for row in rows(lang,""){result.insert(row.name.clone(),row);}
    if matches!(lang,Lang::Python|Lang::Go){
        for row in dictionary().iter().filter(|r|r.lang==lang_key(lang)&&!r.scope.is_empty()&&!r.scope.contains('.')){
            if lang==Lang::Python&&matches!(row.scope.as_str(),"list"|"dict"|"str"){continue}
            let name=row.scope.as_str();
            result.entry(name.to_owned()).or_insert_with(||local(lang,name,if lang==Lang::Go{"パッケージ"}else{"モジュール"}));
        }
    }
    static PY_FN:OnceLock<Regex>=OnceLock::new();
    static OTHER_FN:OnceLock<Regex>=OnceLock::new();
    static IDS:OnceLock<Regex>=OnceLock::new();
    let masked=mask(code,lang).0;
    let functions=if lang==Lang::Python{regex(&PY_FN,r"\bdef\s+([\p{L}_][\p{L}\p{N}_]*)\s*(\([^\n)]*\))")}else{regex(&OTHER_FN,r"\b([\p{L}_$][\p{L}\p{N}_$]*)\s*(\([^\n)]*\))\s*(?:[^{\n]*)\{")};
    for m in functions.captures_iter(&masked){
        if matches!(&m[1],"if"|"for"|"while"|"switch"|"catch"|"with"|"main"){continue}
        let mut item=local(lang,&m[1],"関数");item.signature=format!("{}{}",&m[1],&m[2]);item.call=true;item.description="編集中の関数".into();result.entry(item.name.clone()).or_insert(item);
    }
    for m in regex(&IDS,r"[\p{L}_$][\p{L}\p{N}_$]*").find_iter(&masked){
        result.entry(m.as_str().to_owned()).or_insert_with(||local(lang,m.as_str(),"識別子"));
    }
    result.into_values().collect()
}
pub fn complete(code:&str,selection:Selection,lang:Lang,force:bool)->(Range<usize>,Vec<Item>){
    let at=byte_at(code,selection.caret);
    if selection.anchor!=selection.caret||(!force&&code.len()>256*1024)||mask(&code[..at],lang).1{return (at..at,vec![])}
    let start=code[..at].char_indices().rev().find(|(_,c)|!id(*c)).map_or(0,|(i,c)|i+c.len_utf8());
    let end=code[at..].char_indices().find(|(_,c)|!id(*c)).map_or(code.len(),|(i,_)|at+i);
    let word=&code[start..at];
    let chain=code[..start].strip_suffix('.').map(|s|{
        let a=s.char_indices().rev().find(|(_,c)|!id(*c)&&*c!='.').map_or(0,|(i,c)|i+c.len_utf8());&s[a..]
    });
    if chain.is_none()&&!force&&(word.is_empty()||!word.chars().next().is_some_and(ident_start)){return (start..end,vec![])}
    let mut pool=if let Some(chain)=chain{resolve(lang,chain,code)}else{globals(lang,code)};
    pool.retain(|r|r.name.starts_with(word)&&(force||r.name!=word||r.call&&!code[end..].trim_start().starts_with('(')));
    pool.sort_by(|a,b|(a.name!=word).cmp(&(b.name!=word)).then(a.signature.is_empty().cmp(&b.signature.is_empty())).then(a.name.cmp(&b.name)));
    pool.truncate(30);(start..end,pool)
}
pub fn insert(code:&str,range:Range<usize>,item:&Item,lang:Lang)->Option<(String,Selection)>{
    let qualifier=code.get(..range.start)?.ends_with(&format!("{}.",item.scope));
    let suffix=code.get(range.end..)?;
    code.get(range.clone())?;
    let mut result=code.to_owned();
    let call=item.call&&!suffix.trim_start().starts_with('(');
    let text=if call{format!("{}()",item.name)}else{item.name.clone()};
    let existing=if item.call&&!call{suffix.find('(').map_or(0,|n|n+1)}else{0};
    let caret=range.start+item.name.len()+usize::from(call)+existing;
    result.replace_range(range,&text);
    let mut caret=char_at(&result,caret);
    // Insert known C standard headers in the same undo transaction. Ignore
    // commented-out directives and avoid injecting into conditional branches.
    if lang==Lang::C&&!item.detail.is_empty()&&item.detail.ends_with(".h"){
        static HEADER:OnceLock<Regex>=OnceLock::new();
        let re=regex(&HEADER,r#"(?m)^[ \t]*#[ \t]*include[ \t]*[<"]([^>"]+)[>"]"#);
        let masked=mask(&result,lang).0;
        let mut found=false;let mut offset=0;
        for m in re.captures_iter(&result){
            let full=m.get(0).unwrap();
            if !masked[full.start()..full.end()].trim_start().starts_with('#'){continue}
            if &m[1]==item.detail.as_str(){found=true;break}
            // Appending at the very top avoids conditional include blocks.
        }
        if !found{let header=format!("#include <{}>\n",item.detail);offset+=header.chars().count();result.insert_str(0,&header);caret+=offset;}
    }
    // Insert standard Go packages only if the qualifier is the canonical
    // package name and no import for that path exists.
    if lang==Lang::Go&&!item.scope.is_empty()&&!item.detail.is_empty(){
        // Use the original qualifier, not inferred aliases.
        let before=code;
        let quoted=format!("\"{}\"",item.detail);
        static PACKAGE:OnceLock<Regex>=OnceLock::new();
        if qualifier&&!before.contains(&quoted){
            if let Some(m)=regex(&PACKAGE,r"(?m)^[ \t]*package[ \t]+main\b[^\n]*").find(&mask(&result,lang).0){
                let at=m.end();let insertion=format!("\n\nimport {quoted}");
                let shift=char_at(&result,at)<=caret;result.insert_str(at,&insertion);if shift{caret+=insertion.chars().count()}
            }
        }
    }
    Some((result,Selection::at(caret)))
}
#[cfg(test)]
mod tests{
    use super::*;
    fn get(s:&str,l:Lang)->(Range<usize>,Vec<Item>){complete(s,Selection::at(s.chars().count()),l,false)}
    #[test]fn standard_members(){
        for (s,l,name) in [("System.out.pr",Lang::Java,"println"),("fmt.Pr",Lang::Go,"Println"),("math.sq",Lang::Python,"sqrt"),("pri",Lang::C,"printf"),("pri",Lang::Python,"print")]{assert!(get(s,l).1.iter().any(|r|r.name==name),"{s}")}
    }
    #[test]fn aliases_and_inferred_types(){
        for (s,l,n) in [("import math as m\nm.sq",Lang::Python,"sqrt"),("a = []\na.ap",Lang::Python,"append"),("Scanner sc;\nsc.next",Lang::Java,"nextInt")]{assert!(get(s,l).1.iter().any(|r|r.name==n),"{s}")}
    }
    #[test]fn no_completion_in_strings_or_comments(){
        for s in ["# pri","print(\"pri","'''pri"]{assert!(get(s,Lang::Python).1.is_empty(),"{s}")}
        assert!(get("// pri",Lang::C).1.is_empty());assert!(get("a // pri",Lang::Python).1.iter().any(|r|r.name=="print"));
    }
    #[test]fn insertion_and_existing_parenthesis(){
        let s="pri";let (r,v)=get(s,Lang::Python);let i=v.iter().find(|r|r.name=="print").unwrap();let (out,sel)=insert(s,r,i,Lang::Python).unwrap();assert_eq!(out,"print()");assert_eq!(sel.caret,6);
        let s="pri(1)";let(r,v)=complete(s,Selection::at(3),Lang::Python,false);assert_eq!(insert(s,r,v.iter().find(|r|r.name=="print").unwrap(),Lang::Python).unwrap().0,"print(1)");
    }
    #[test]fn c_include_and_go_import(){
        let s="int main(){\npri";let(r,v)=get(s,Lang::C);let(o,_)=insert(s,r,v.iter().find(|r|r.name=="printf").unwrap(),Lang::C).unwrap();assert!(o.starts_with("#include <stdio.h>\n"));
        let s="package main\nfunc main(){fmt.Pr";let(r,v)=get(s,Lang::Go);let(o,_)=insert(s,r,v.iter().find(|r|r.name=="Println").unwrap(),Lang::Go).unwrap();assert!(o.contains("import \"fmt\""));assert!(o.contains("fmt.Println()"));
    }
}

#[cfg(test)]
mod typing_tests{
    use super::*;
    #[test] fn first_letter_and_exact_callable(){
        let (_,rows)=complete("p",Selection::at(1),Lang::Python,false);
        assert!(rows.iter().any(|r|r.name=="print"));
        let (range,rows)=complete("print",Selection::at(5),Lang::Python,false);
        assert_eq!(rows[0].name,"print");
        assert_eq!(insert("print",range,&rows[0],Lang::Python).unwrap().0,"print()");
        assert!(!complete("print()",Selection::at(5),Lang::Python,false).1.iter().any(|r|r.name=="print"));
    }
    #[test] fn existing_bracket_places_caret_inside(){
        let code="pri(42)";
        let (r,rows)=complete(code,Selection::at(3),Lang::Python,false);
        let (s,sel)=insert(code,r,rows.iter().find(|r|r.name=="print").unwrap(),Lang::Python).unwrap();
        assert_eq!(s,"print(42)");assert_eq!(sel.caret,6);
    }
}

// A single reversible Enter edit, using UTF-8-safe byte offsets.
pub fn newline_edit(code:&str,selection:Selection,lang:Lang)->(String,Selection){
    let r=selection.range();let start=byte_at(code,r.start);let mut end=byte_at(code,r.end);
    let pre=&code[..start];let line=pre.rsplit('\n').next().unwrap_or("");
    let indent=&line[..line.len()-line.trim_start_matches([' ','\t']).len()];
    let unit=if indent.contains('\t'){"\t"}else{"    "};
    let masked=mask_with_literals(pre,lang,true).0;
    let syntax=masked.rsplit('\n').next().unwrap_or("").trim_end();
    let opener=syntax.chars().last().unwrap_or('\0');
    let closer=match opener{'('=>Some(')'), '['=>Some(']'), '{'=>Some('}'),_=>None};
    static PY_HEADER:OnceLock<Regex>=OnceLock::new();
    static CASE_HEADER:OnceLock<Regex>=OnceLock::new();
    let colon=opener==':'&&if lang==Lang::Python{
        regex(&PY_HEADER,r"^[ \t]*(?:(?:async\s+)?(?:if|elif|else|for|while|def|class|try|except|finally|with|match|case)\b|[)\]}])").is_match(syntax)
    }else{regex(&CASE_HEADER,r"^[ \t]*(?:case\b|default\b)").is_match(syntax)};
    let more=if closer.is_some()||colon{unit}else{""};
    let after=&code[end..];let trimmed=after.trim_start_matches([' ','\t']);
    let paired=closer.is_some_and(|c|line.trim_end().ends_with(opener)&&trimmed.starts_with(c));
    let first=format!("\n{indent}{more}");
    let caret=r.start+first.chars().count();
    let mut inserted=first;
    if paired{end+=after.len()-trimmed.len();inserted.push('\n');inserted.push_str(indent);}
    let mut output=code.to_owned();output.replace_range(start..end,&inserted);
    (output,Selection::at(caret))
}
#[cfg(test)]
mod indentation_tests{
    use super::*;
    #[test]fn newline_preserves_indentation_and_ignores_literals(){
        for (lang,before,after,insert,tail) in [
            (Lang::Python,"if x: # comment","","\n    ",""),
            (Lang::Python,"    print('日本語')","","\n    ",""),
            (Lang::Python,"    # if x:","","\n    ",""),
            (Lang::Python,"x = ':'","","\n",""),
            (Lang::Python,"if x: print('a')","","\n",""),
            (Lang::C,"    if (x) {","}","\n        ","\n    }"),
            (Lang::Java,"    if (x) { // note","","\n        ",""),
            (Lang::Go,"\tif x {","}","\n\t\t","\n\t}"),
        ]{
            let code=format!("{before}{after}");
            let (text,sel)=newline_edit(&code,Selection::at(before.chars().count()),lang);
            assert_eq!(text,format!("{before}{insert}{tail}"),"{code}");
            assert_eq!(sel.caret,before.chars().count()+insert.chars().count(),"{code}");
        }
    }
    #[test]fn selection_replacement_and_undo(){
        use crate::editor::History;
        let before="if True:余計";let sel=Selection{anchor:8,caret:10};
        let (mut text,after)=newline_edit(before,sel,Lang::Python);
        assert_eq!(text,"if True:\n    ");
        let mut history=History::default();history.record(before,&text,sel,after);
        assert_eq!(history.undo(&mut text),Some(sel));assert_eq!(text,before);
    }
}

fn matching(c:char,lang:Lang)->Option<char>{
    match c{'('=>Some(')'), '['=>Some(']'), '{'=>Some('}'), '\''=>Some('\''), '"'=>Some('"'), '\x60' if lang==Lang::Go=>Some('\x60'), _=>None}
}
fn escaped(s:&str)->bool{s.bytes().rev().take_while(|b|*b==b'\\').count()%2==1}
pub fn pair_edit(code:&str,sel:Selection,lang:Lang,key:Option<char>)->Option<(String,Selection)>{
    let r=sel.range();let start=byte_at(code,r.start);let end=byte_at(code,r.end);
    let pre=&code[..start];let next=code[end..].chars().next();
    let (masked,context)=lex_context(pre,lang,false);
    let make=|a:usize,b:usize,text:&str,selection:Selection|{
        let mut s=code.to_owned();s.replace_range(a..b,text);Some((s,selection))
    };
    let Some(key)=key else{
        if start!=end{return None}
        let prev=pre.chars().last()?;
        let matching=matching(prev,lang)?;
        if next!=Some(matching){return None}
        let a=start-prev.len_utf8();let prior=&code[..a];
        if lex_context(prior,lang,false).1.is_some()||(prev==matching&&escaped(prior)){return None}
        return make(a,end+matching.len_utf8(),"",Selection::at(r.start-1))
    };
    let close=matching(key,lang);let quoted=close==Some(key);
    if close.is_none()&&!matches!(key,')'|']'|'}'){return None}
    if start!=end{
        let close=close?;if context.is_some(){return None}
        let s=format!("{key}{}{close}",&code[start..end]);
        let selection=Selection{anchor:sel.anchor+1,caret:sel.caret+1};
        return make(start,end,&s,selection)
    }
    if let Some(context)=context{
        if quoted&&!escaped(pre)&&context==key.to_string()&&next==Some(key){return Some((code.to_owned(),Selection::at(r.start+1)))}
        return None
    }
    if !quoted&&matches!(key,')'|']'|'}')&&next==Some(key){
        let mut stack=Vec::new();
        for c in masked.chars(){
            if matches!(c,'('| '['|'{'){stack.push(c)}
            else if matches!(c,')'|']'|'}')&&stack.last().and_then(|c|matching(*c,lang))==Some(c){stack.pop();}
        }
        if stack.last().and_then(|c|matching(*c,lang))==Some(key){return Some((code.to_owned(),Selection::at(r.start+1)))}
    }
    let close=close?;
    if quoted&&escaped(pre){return None}
    if key=='('&&next==Some('(')&&pre.chars().last().is_some_and(id){return Some((code.to_owned(),Selection::at(r.start+1)))}
    if next.is_some_and(|c|!c.is_whitespace()&&!matches!(c,')'|']'|'}'|';'|','|':')){return None}
    if quoted&&pre.chars().last().is_some_and(id){
        let a=pre.char_indices().rev().find(|(_,c)|!id(*c)).map_or(0,|(i,c)|i+c.len_utf8());
        if lang!=Lang::Python||!matches!(pre[a..].to_ascii_lowercase().as_str(),"r"|"u"|"b"|"f"|"br"|"rb"|"fr"|"rf"){return None}
    }
    make(start,end,&format!("{key}{close}"),Selection::at(r.start+1))
}
#[cfg(test)]
mod pair_tests{
    use super::*;
    fn at(s:&str,i:usize,key:Option<char>)->Option<(String,Selection)>{pair_edit(s,Selection::at(i),Lang::Python,key)}
    #[test]fn pairs_and_caret(){
        assert_eq!(at("print",5,Some('(')),Some(("print()".into(),Selection::at(6))));
        assert_eq!(at("print()",5,Some('(')),Some(("print()".into(),Selection::at(6))));
        assert_eq!(at("print()",6,Some(')')),Some(("print()".into(),Selection::at(7))));
        assert_eq!(at("print()",6,Some('(')),Some(("print(())".into(),Selection::at(7))));
        assert_eq!(at("x = \"\"",5,Some('"')),Some(("x = \"\"".into(),Selection::at(6))));
        assert_eq!(at("x = \"\"",5,None),Some(("x = ".into(),Selection::at(4))));
    }
    #[test]fn contexts(){
        for (s,key) in [("# comment",'('),("print(\"abc",'\''),("x = \"a\\",'"')]{assert!(at(s,s.chars().count(),Some(key)).is_none(),"{s}")}
        assert!(at("x = \"()\"",6,None).is_none());
        assert!(at("x",0,Some('(')).is_none());
        assert_eq!(pair_edit("日本語",Selection{anchor:0,caret:3},Lang::Java,Some('"')),Some(("\"日本語\"".into(),Selection{anchor:1,caret:4})));
        assert_eq!(pair_edit("",Selection::at(0),Lang::Go,Some('\x60')),Some(("\x60\x60".into(),Selection::at(1))));
    }
}

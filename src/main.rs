#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod editor;
mod runner;
mod appearance;
mod diagnostic;
mod completion;
mod live_check;
mod shortcuts;

use eframe::egui::{self, Color32, FontId, FontFamily, Key, Modifiers, RichText, TextEdit};
use egui::text::{CCursor, CCursorRange, LayoutJob, TextFormat};
use editor::{Lang, History, Selection, byte_at};
use serde::{Serialize,Deserialize};
use std::{path::{Path,PathBuf},time::{Duration,Instant}};

use appearance::{Theme,Palette};

#[derive(Serialize,Deserialize)]
#[serde(default)]
struct Settings { lang:Lang, drafts:[String;4], theme:Theme, font:f32, interactive:bool }
impl Default for Settings {
    fn default()->Self{Self{lang:Lang::Python,drafts:Lang::ALL.map(|l|l.template().into()),theme:Theme::Dark,font:16.,interactive:true}}
}
fn config_dir()->PathBuf{
    directories::BaseDirs::new().map(|d|d.config_dir().join("KakisuteRust")).unwrap_or_else(||std::env::temp_dir().join("KakisuteRust"))
}
fn save_settings(path:&Path,s:&Settings)->Result<(),String>{
    std::fs::create_dir_all(path).map_err(|e|e.to_string())?;
    let content=serde_json::to_vec_pretty(s).map_err(|e|e.to_string())?;
    let mut temp=tempfile::NamedTempFile::new_in(path).map_err(|e|e.to_string())?;
    use std::io::Write;
    temp.write_all(&content).map_err(|e|e.to_string())?;
    temp.persist(path.join("settings.json")).map_err(|e|e.to_string())?;
    Ok(())
}
fn setup_fonts(ctx:&egui::Context)->bool{
    let mut paths=Vec::new();
    if let Some(w)=std::env::var_os("WINDIR"){paths.push(PathBuf::from(w).join("Fonts").join("meiryo.ttc"));}
    paths.extend([
        "/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc",
        "/System/Library/Fonts/Hiragino Sans GB.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/truetype/fonts-japanese-gothic.ttf",
    ].into_iter().map(PathBuf::from));
    if let Some(p)=std::env::var_os("KAKISUTE_FONT"){paths.insert(0,p.into())}
    let Some(data)=paths.iter().find_map(|p|std::fs::read(p).ok())else{return false};
    let mut fonts=egui::FontDefinitions::default();
    fonts.font_data.insert("japanese".into(),egui::FontData::from_owned(data).into());
    for family in [FontFamily::Proportional,FontFamily::Monospace]{
        fonts.families.entry(family).or_default().push("japanese".into());
    }
    ctx.set_fonts(fonts);true
}
fn layout_code(text:&str,lang:Lang,font:f32,theme:Theme)->LayoutJob{
    let mut job=LayoutJob::default();
    let p=theme.palette();
    let (keyword,string,comment,number,fg)=(p.keyword,p.string,p.comment,p.number,p.fg);
    let append=|job:&mut LayoutJob,t:&str,color|job.append(t,0.,TextFormat{font_id:FontId::monospace(font),color,line_height:Some(font*1.45),..Default::default()});
    // Deliberately simple lexer: bounded linear scanning, no background parser.
    let mut i=0;
    while i<text.len(){
        let tail=&text[i..];let ch=tail.chars().next().unwrap();
        let (len,color)=if (lang==Lang::Python&&ch=='#')||(lang!=Lang::Python&&tail.starts_with("//")) {
            (tail.find('\n').unwrap_or(tail.len()),comment)
        }else if lang!=Lang::Python&&tail.starts_with("/*"){
            (tail[2..].find("*/").map_or(tail.len(),|p|p+4),comment)
        }else if ch=='"'||ch=='\''||ch=='\u{60}'{
            let mut end=ch.len_utf8();let mut escaped=false;
            for c in tail[ch.len_utf8()..].chars(){
                end+=c.len_utf8();
                if c==ch&&!escaped{break}
                if c=='\n'&&ch!='\u{60}'{break}
                escaped=c=='\\'&&!escaped;
            }
            (end,string)
        }else if ch.is_ascii_digit(){
            (tail.bytes().take_while(|b|b.is_ascii_digit()||*b==b'.').count(),number)
        }else if ch.is_alphanumeric()||ch=='_'{
            let n=tail.char_indices().find(|(_,c)|!c.is_alphanumeric()&&*c!='_').map_or(tail.len(),|(i,_)|i);
            (n,if lang.words().split_whitespace().any(|w|w==&tail[..n]){keyword}else{fg})
        }else{
            (ch.len_utf8(),fg)
        };
        append(&mut job,&tail[..len],color);i+=len;
    }
    job.wrap.max_width=f32::INFINITY;job
}
struct App{
    settings:Settings,dir:PathBuf,histories:[History;4],selections:[Selection;4],
    restore:bool,dirty:Option<Instant>,job:Option<runner::Job>,revision:u64,output:String,diagnostics:Vec<diagnostic::Diagnostic>,show_raw:bool,run_lang:Lang,run_source:String,
    args:String,input:String,status:String,open_path:String,show_open:bool,show_completion:bool,
    suggestions:Vec<completion::Item>,completion_range:std::ops::Range<usize>,completion_selection:Selection,selected:usize,ime_active:bool,completion_rect:Option<egui::Rect>,scroll_completion:bool,
    live:live_check::Live,show_live:bool,force_live:bool,show_shortcuts:bool,reset_shortcut_scroll:bool,
    bench_ready:Option<PathBuf>,layout_cache:Option<(Lang,Theme,f32,String,LayoutJob)>,
}
impl App{
    fn new(cc:&eframe::CreationContext<'_>)->Self{
        let dir=config_dir();
        let mut settings:Settings=std::fs::read(dir.join("settings.json")).ok().and_then(|v|serde_json::from_slice(&v).ok()).unwrap_or_default();
        settings.font=if settings.font.is_finite(){settings.font.clamp(12.,32.)}else{16.};
        for draft in &mut settings.drafts{*draft=editor::normalize_newlines(draft);}
        let has_font=setup_fonts(&cc.egui_ctx);settings.theme.apply(&cc.egui_ctx);
        let selections=std::array::from_fn(|i|Selection::at(settings.drafts[i].chars().count()));
        Self{settings,dir,histories:std::array::from_fn(|_|History::default()),selections,restore:true,dirty:None,
            job:None,revision:u64::MAX,output:String::new(),diagnostics:Vec::new(),show_raw:false,run_lang:Lang::Python,run_source:String::new(),args:String::new(),input:String::new(),
            status:if has_font{"準備完了".into()}else{"Japanese font not found. Set KAKISUTE_FONT or install Noto Sans CJK.".into()},
            open_path:String::new(),show_open:false,show_completion:false,suggestions:vec![],completion_range:0..0,completion_selection:Selection::default(),selected:0,ime_active:false,completion_rect:None,scroll_completion:false,
            live:live_check::Live::new(),show_live:false,force_live:false,show_shortcuts:false,reset_shortcut_scroll:false,
            bench_ready:std::env::var_os("KAKISUTE_BENCH_READY").map(PathBuf::from),layout_cache:None}
    }
    fn index(&self)->usize{self.settings.lang.index()}
    fn id(&self)->egui::Id{egui::Id::new(("source",self.index()))}
    fn source(&self)->&str{&self.settings.drafts[self.index()]}
    fn mark_dirty(&mut self){self.dirty=Some(Instant::now());}
    fn replace(&mut self,text:String,sel:Selection){
        let i=self.index();
        self.histories[i].record(&self.settings.drafts[i],&text,self.selections[i],sel);
        self.settings.drafts[i]=text;self.selections[i]=sel;
        self.restore=true;self.show_completion=false;self.mark_dirty();
    }
    fn insert(&mut self,text:&str){
        let normalized=editor::normalize_newlines(text);let text=normalized.as_str();
        let i=self.index();let r=self.selections[i].range();let mut code=self.source().to_owned();
        let a=byte_at(&code,r.start);let b=byte_at(&code,r.end);
        code.replace_range(a..b,text);self.replace(code,Selection::at(r.start+text.chars().count()));
    }
    fn clear(&mut self){
        let i=self.index();
        if let Some(sel)=self.histories[i].clear_to_template(&mut self.settings.drafts[i],self.settings.lang,self.selections[i]){
            self.selections[i]=sel;self.restore=true;self.show_completion=false;self.mark_dirty();
            self.status="クリアしました（戻す / Ctrl・Cmd + Z で復元）".into();
        }
    }
    fn undo(&mut self,redo:bool){
        let i=self.index();
        let sel=if redo{self.histories[i].redo(&mut self.settings.drafts[i])}else{self.histories[i].undo(&mut self.settings.drafts[i])};
        if let Some(sel)=sel{self.selections[i]=sel;self.restore=true;self.show_completion=false;self.mark_dirty()}
    }
    fn cut(&mut self,ctx:&egui::Context){
        if self.source().is_empty(){return}
        let (code,clip,sel)=editor::cut(self.source(),self.selections[self.index()]);
        ctx.copy_text(clip);self.replace(code,sel);
    }
    fn comment(&mut self){
        let (code,sel)=editor::toggle_comment(self.source(),self.selections[self.index()],self.settings.lang);
        self.replace(code,sel);
    }
    fn paste(&mut self){
        match arboard::Clipboard::new().and_then(|mut c|c.get_text()){
            Ok(s)=>self.insert(&s),Err(e)=>self.status=format!("クリップボード: {e}")
        }
    }
    fn complete(&mut self,force:bool){
        if self.ime_active{return}
        let (r,rows)=completion::complete(self.source(),self.selections[self.index()],self.settings.lang,force);
        self.completion_range=r;self.completion_selection=self.selections[self.index()];self.suggestions=rows;self.selected=0;self.scroll_completion=true;self.show_completion=!self.suggestions.is_empty();
    }
    fn accept(&mut self,n:usize){
        if self.completion_selection!=self.selections[self.index()]{self.show_completion=false;return}
        if let Some(item)=self.suggestions.get(n){
            if let Some((code,sel))=completion::insert(self.source(),self.completion_range.clone(),item,self.settings.lang){self.replace(code,sel);}
        }
        self.show_completion=false;
    }
    fn running(&self)->bool{self.job.as_ref().is_some_and(|j|!j.done())}
    fn run(&mut self,check:bool){
        if self.running(){return}
        self.show_live=false;
        self.output.clear();self.diagnostics.clear();self.revision=u64::MAX;self.status="実行中".into();self.show_raw=false;self.run_lang=self.settings.lang;self.run_source=self.source().to_owned();
        self.job=Some(runner::Job::start(self.settings.lang,self.source().into(),self.args.clone(),self.settings.interactive,check));
    }
    fn refresh_output(&mut self){
        if let Some(j)=&self.job{
            let o=j.output.lock().unwrap();
            if o.revision!=self.revision{
                self.revision=o.revision;
                let stderr=runner::decode(&o.stderr);
                self.output=o.transcript();
                // Completion and failure belong in the status bar, not the user's program output.
                if o.done{self.status=o.info.trim().to_owned();if self.status.is_empty(){self.status="完了".into()}}
                if o.truncated{self.output.push_str("\n[出力上限 1 MiB]")}
                self.diagnostics=diagnostic::parse(&stderr,&o.info);
            }
        }
    }
    fn open(&mut self,path:&Path){
        match std::fs::metadata(path).and_then(|m|if m.len()>1024*1024{Err(std::io::Error::new(std::io::ErrorKind::InvalidData,"file exceeds 1 MiB"))}else{std::fs::read(path)}){
            Ok(bytes)=>{
                if let Some(lang)=path.extension().and_then(|x|x.to_str()).and_then(Lang::from_extension){self.settings.lang=lang}
                let code=editor::normalize_newlines(&runner::decode_file(&bytes));let caret=code.chars().count();
                self.replace(code,Selection::at(caret));self.show_open=false;
            }
            Err(e)=>self.status=format!("ファイル: {e}")
        }
    }
    fn vscode(&mut self){
        match runner::save_source(&self.dir.join("sources"),self.settings.lang,self.source()){
            Ok(p)=>{
                let mut cmd=match runner::vscode_command(&p){
                    Ok(cmd)=>cmd,Err(e)=>{self.status=e;return}
                };
                match cmd.spawn(){Ok(mut c)=>{std::thread::spawn(move||{let _=c.wait();});self.status="VS Codeへ送信".into()},Err(e)=>self.status=format!("VS Code: {e}")}
            }
            Err(e)=>self.status=e.to_string()
        }
    }
    fn keyboard(&mut self,ctx:&egui::Context){
        let focused=ctx.memory(|m|m.has_focus(self.id()));
        // Do not consume candidate selection keys while the IME is composing.
        let ime_event=ctx.input(|i|{
            let mut seen=false;
            for e in &i.events{if let egui::Event::Ime(event)=e{seen=true;match event{
                egui::ImeEvent::Preedit(s)=>self.ime_active=!s.is_empty(),
                egui::ImeEvent::Commit(_)|egui::ImeEvent::Disabled=>self.ime_active=false,
                _=>{}
            }}}
            seen
        });
        if ime_event||self.ime_active{self.show_completion=false;return}
        if self.show_shortcuts{return}
        if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND|Modifiers::SHIFT,Key::Enter)){self.run(false);return}
        if !focused{
            let in_popup=ctx.input(|i|i.pointer.hover_pos().is_some_and(|pos|self.completion_rect.is_some_and(|r|r.contains(pos))));
            if !in_popup{self.show_completion=false;}
            return
        }
        if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND|Modifiers::SHIFT,Key::Z)||i.consume_key(Modifiers::COMMAND,Key::Y)){self.undo(true)}
        else if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND,Key::Z)){self.undo(false)}
        if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND,Key::Slash)){self.comment()}
        if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND,Key::Space)){self.complete(true)}
        if ctx.input_mut(|i|{
            let cut=i.events.iter().any(|e|matches!(e,egui::Event::Cut));
            if cut{i.events.retain(|e|!matches!(e,egui::Event::Cut));}cut
        }){self.cut(ctx)}
        if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::Enter)||i.consume_key(Modifiers::SHIFT,Key::Enter)){
            let (code,sel)=completion::newline_edit(self.source(),self.selections[self.index()],self.settings.lang);
            self.replace(code,sel);return
        }
        let pair_key=ctx.input(|i|{
            if i.events.iter().any(|e|matches!(e,egui::Event::Paste(_)|egui::Event::Cut|egui::Event::Ime(_))){return None}
            let mut text=i.events.iter().filter_map(|e|if let egui::Event::Text(s)=e{Some(s.as_str())}else{None});
            if let Some(s)=text.next(){
                let mut chars=s.chars();let c=chars.next()?;
                if chars.next().is_none()&&text.next().is_none()&&"()[]{}\"'\x60".contains(c){return Some(Some(c))}
            }else if !i.modifiers.command&&!i.modifiers.ctrl&&!i.modifiers.alt&&i.key_pressed(Key::Backspace){return Some(None)}
            None
        });
        if let Some(key)=pair_key{
            if let Some((code,sel))=completion::pair_edit(self.source(),self.selections[self.index()],self.settings.lang,key){
                ctx.input_mut(|i|{
                    if let Some(c)=key{i.events.retain(|e|!matches!(e,egui::Event::Text(s) if s.chars().eq(std::iter::once(c))));}
                    else{i.consume_key(Modifiers::NONE,Key::Backspace);}
                });
                self.replace(code,sel);return
            }
        }
        if self.show_completion&&self.completion_selection!=self.selections[self.index()]{self.show_completion=false;}
        if self.show_completion{
            if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::Escape)){self.show_completion=false;return}
            if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::ArrowDown)){self.selected=(self.selected+1)%self.suggestions.len();self.scroll_completion=true}
            if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::ArrowUp)){self.selected=(self.selected+self.suggestions.len()-1)%self.suggestions.len();self.scroll_completion=true}
            if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::Tab)){self.accept(self.selected);return}
            if ctx.input(|i|[Key::Enter,Key::ArrowLeft,Key::ArrowRight,Key::Home,Key::End,Key::PageUp,Key::PageDown].iter().any(|k|i.key_pressed(*k))){self.show_completion=false;}
        }
    }
    fn save_if_needed(&mut self,force:bool){
        if self.dirty.is_some_and(|t|force||t.elapsed()>Duration::from_millis(500)){
            self.dirty=None;
            if let Err(e)=save_settings(&self.dir,&self.settings){self.status=format!("設定保存: {e}");self.dirty=Some(Instant::now());}
        }
    }
}
impl App{
    fn jump_to_diagnostic(&mut self,line:usize,column:usize){
        if line==0{return}
        if self.settings.drafts[self.run_lang.index()]!=self.run_source{
            self.status="実行後にコードが変更されました。再検査してください。".into();return
        }
        self.settings.lang=self.run_lang;
        self.jump_to_line(line,column);
    }
    fn jump_to_line(&mut self,line:usize,column:usize){
        if line==0{return}
        let i=self.index();
        let mut lines=self.settings.drafts[i].split_inclusive('\n');
        let start:usize=lines.by_ref().take(line.saturating_sub(1)).map(|s|s.chars().count()).sum();
        let len=lines.next().unwrap_or("").trim_end_matches('\n').chars().count();
        let caret=start+column.saturating_sub(1).min(len);
        self.selections[i]=Selection::at(caret);self.restore=true;self.mark_dirty();
    }
    fn live_ui(&mut self,ui:&mut egui::Ui,p:Palette){
        ui.horizontal(|ui|{
            ui.label(RichText::new("コード診断").size(14.).strong().color(p.fg));
            if ui.add(appearance::quiet("実行結果",p)).clicked(){self.show_live=false;}
            if ui.add(appearance::quiet("再検査",p)).clicked(){self.force_live=true;}
        });
        ui.separator();
        let valid=self.live.matches(self.settings.lang,self.source());
        let mut jump=None;
        if !valid||matches!(self.live.state,live_check::State::Waiting|live_check::State::Checking){
            ui.label(RichText::new("検査中…").color(p.muted));
        }else if self.live.state==live_check::State::Unavailable{
            ui.label(RichText::new("検査できません").color(p.warning).strong());
            ui.label(&self.live.failure);
        }else if self.live.state==live_check::State::TooLarge{
            ui.label("自動検査の容量上限を超えています。「再検査」で手動検査できます。");
        }else if self.live.diagnostics.is_empty(){
            ui.label(RichText::new("検査でエラー・警告は見つかりませんでした").color(p.good));
        }else{
            egui::ScrollArea::vertical().id_salt("live-diagnostics").show(ui,|ui|{
                for d in &self.live.diagnostics{
                    let color=if d.is_error(){p.error}else{p.warning};
                    egui::Frame::default().fill(p.surface).corner_radius(egui::CornerRadius::same(7)).inner_margin(egui::Margin::same(10)).show(ui,|ui|{
                        ui.set_min_width(ui.available_width());
                        ui.horizontal_wrapped(|ui|{
                            ui.label(RichText::new(if d.is_error(){"● エラー"}else{"▲ 警告"}).color(color).strong());
                            if d.line>0&&ui.link(format!("{}行目",d.line)).on_hover_text("該当行に移動").clicked(){jump=Some((d.line,d.column));}
                        });
                        ui.label(&d.help);ui.label(RichText::new(&d.original).color(p.muted).small());
                    });
                    ui.add_space(5.);
                }
            });
        }
        if let Some((line,column))=jump{self.jump_to_line(line,column);}
    }
    fn console_ui(&mut self,ui:&mut egui::Ui,p:Palette){
        if self.show_live{self.live_ui(ui,p);return}
        ui.horizontal(|ui|{
            ui.label(RichText::new("実行結果").size(14.).strong().color(p.fg));
            if ui.add(appearance::quiet("コード診断",p)).clicked(){self.show_live=true;}
            if self.running(){ui.label(RichText::new("● 実行中").color(p.good).small());}
            let errors=self.diagnostics.iter().filter(|d|d.is_error()).count();
            let warnings=self.diagnostics.len()-errors;
            if !self.diagnostics.is_empty(){
                ui.label(RichText::new(format!("エラー {errors}")).color(if errors>0{p.error}else{p.muted}).small());
                ui.label(RichText::new(format!("警告 {warnings}")).color(if warnings>0{p.warning}else{p.muted}).small());
            }
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center),|ui|{
                if ui.add(appearance::quiet("消去",p)).clicked(){self.output.clear();self.diagnostics.clear()}
            });
        });
        ui.separator();
        if !self.diagnostics.is_empty(){
            ui.horizontal(|ui|{
                ui.selectable_value(&mut self.show_raw,false,"エラー・警告");
                ui.selectable_value(&mut self.show_raw,true,"実行ログ");
            });
        }
        let mut jump=None;
        if !self.diagnostics.is_empty()&&self.settings.drafts[self.run_lang.index()]!=self.run_source{
            ui.label(RichText::new("コード変更前の診断です。再検査してください。").color(p.muted).small());
        }
        let height=(ui.available_height()-48.).max(25.);
        egui::ScrollArea::vertical().id_salt("console-text").stick_to_bottom(true).max_height(height).auto_shrink([false,false]).show(ui,|ui|{
            if self.show_raw||self.diagnostics.is_empty(){
                if self.output.is_empty(){
                    ui.label(RichText::new("実行するとここに結果が表示されます").color(p.muted).small());
                }else{
                    ui.add(egui::Label::new(RichText::new(&self.output).monospace().size(14.).color(p.fg)).selectable(true));
                }
            }else{
                for d in &self.diagnostics{
                    let color=if d.is_error(){p.error}else{p.warning};
                    egui::Frame::default().fill(p.surface).corner_radius(egui::CornerRadius::same(7)).inner_margin(egui::Margin::same(12)).show(ui,|ui|{
                        ui.set_min_width(ui.available_width());
                        ui.horizontal_wrapped(|ui|{
                            ui.label(RichText::new(if d.is_error(){"● エラー"}else{"▲ 警告"}).color(color).strong());
                            if d.line>0{
                                let position=if d.column>0{format!("{}行 {}列",d.line,d.column)}else{format!("{}行",d.line)};
                                if ui.link(position).on_hover_text("コードの該当行へ移動").clicked(){jump=Some((d.line,d.column))}
                            }
                        });
                        ui.add_space(3.);
                        ui.add(egui::Label::new(RichText::new(&d.help).color(p.fg).size(14.)).selectable(true));
                        ui.add_space(4.);
                        ui.add(egui::Label::new(RichText::new(&d.original).color(p.muted).size(12.)).selectable(true));
                    });
                    ui.add_space(6.);
                }
            }
        });
        if let Some((line,column))=jump{self.jump_to_diagnostic(line,column)}
        ui.separator();
        ui.horizontal(|ui|{
            appearance::input_style(ui,p);
            let width=(ui.available_width()-68.).max(75.);
            let r=ui.add(TextEdit::singleline(&mut self.input).hint_text(if self.settings.lang==Lang::Python{"標準入力 / Python の式"}else{"標準入力"}).desired_width(width).min_size(egui::vec2(75.,32.)));
            if ui.add(appearance::quiet("送信",p)).clicked()||(r.lost_focus()&&ui.input(|i|i.key_pressed(Key::Enter))){
                if let Some(j)=&self.job{
                    if let Err(e)=j.send(self.input.clone()){self.status=e}
                    else{self.input.clear();}
                }else{self.status="実行中ではありません".into()}
                r.request_focus();
            }
        });
    }
}
impl eframe::App for App{
    fn update(&mut self,ctx:&egui::Context,_frame:&mut eframe::Frame){
        self.keyboard(ctx);
        // Sample running state before refreshing to avoid missing a job's final
        // output when it completes between two separate mutex acquisitions.
        let was_running=self.running();
        self.refresh_output();
        if was_running||self.running(){ctx.request_repaint_after(Duration::from_millis(50))}
        if self.dirty.is_some(){ctx.request_repaint_after(Duration::from_millis(500))}
        self.save_if_needed(false);
        let lang=self.settings.lang;
        let source=&self.settings.drafts[lang.index()];
        let force=std::mem::take(&mut self.force_live);
        self.live.tick(lang,source,self.ime_active,force);
        if self.live.pending(){ctx.request_repaint_after(Duration::from_millis(80));}
        let dropped=ctx.input(|i|i.raw.dropped_files.iter().filter_map(|f|f.path.clone()).next());
        if let Some(path)=dropped{self.open(&path)}
        // Keep a single immutable theme snapshot for the whole frame. A theme
        // selection is committed only after all panels have been laid out.
        let mut next_theme=self.settings.theme;
        let p=self.settings.theme.palette();
        // Repair the style if a backend changes it after initialisation.
        if ctx.style().visuals.override_text_color!=Some(p.fg){self.settings.theme.apply(ctx);}
        egui::TopBottomPanel::top("header").frame(appearance::bar(p.background)).show(ctx,|ui|{
            ui.horizontal_wrapped(|ui|{

                for lang in Lang::ALL{
                    let clicked=if self.settings.lang==lang{ui.add(appearance::tab(lang.name(),p)).clicked()}else{ui.add(appearance::quiet(lang.name(),p)).clicked()};
                    if clicked{
                        if self.settings.lang!=lang{self.settings.lang=lang;self.restore=true;self.show_completion=false;self.mark_dirty()}
                    }
                }
                let args_width=(ui.available_width()-490.).clamp(110.,360.);
                ui.add(TextEdit::singleline(&mut self.args).hint_text("コマンドライン引数").desired_width(args_width).min_size(egui::vec2(120.,32.)));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center),|ui|{
                if ui.add(appearance::quiet("ショートカット",p)).on_hover_text("使えるキー操作を確認").clicked(){
                    self.show_shortcuts=true;self.reset_shortcut_scroll=true;self.show_completion=false;
                    ctx.memory_mut(|mem|mem.surrender_focus(self.id()));
                }
                let mut theme=self.settings.theme;
                egui::ComboBox::from_id_salt("theme").width(95.).selected_text(theme.name()).show_ui(ui,|ui|{
                    for t in [Theme::Dark,Theme::Light,Theme::Ocean]{ui.selectable_value(&mut theme,t,t.name());}
                });
                next_theme=theme;
                ui.label(RichText::new("テーマ").color(p.muted).small());
                let mut font=self.settings.font;
                egui::ComboBox::from_id_salt("font-size").width(56.).selected_text(format!("{font:.0}")).show_ui(ui,|ui|{
                    for size in [12.,14.,16.,18.,20.,24.,28.,32.]{ui.selectable_value(&mut font,size,format!("{size:.0}"));}
                });
                if font!=self.settings.font{self.settings.font=font;self.mark_dirty()}
                ui.label(RichText::new("文字").color(p.muted).small());
                });
            });
        });
        egui::TopBottomPanel::top("actions").frame(appearance::bar(p.background)).show(ctx,|ui|{
            ui.horizontal_wrapped(|ui|{
                let running=self.running();
                if ui.add_enabled(!running,appearance::accent("▶ 実行",p)).on_hover_text("Ctrl / Cmd + Shift + Enter").clicked(){self.run(false)}
                if ui.add(appearance::button("検査",p)).clicked(){self.force_live=true;self.show_live=true;ctx.request_repaint()}
                if ui.add_enabled(running,appearance::button("■ 停止",p)).clicked(){if let Some(j)=&self.job{j.stop()}}
                if self.settings.lang==Lang::Python&&ui.checkbox(&mut self.settings.interactive,"Python 対話").changed(){self.mark_dirty()}
                ui.separator();
                let i=self.index();
                if ui.add_enabled(self.histories[i].can_undo(),appearance::icon_button("戻す",appearance::Glyph::Undo,p)).on_hover_text("Ctrl / Cmd + Z").clicked(){self.undo(false)}
                if ui.add_enabled(self.histories[i].can_redo(),appearance::icon_button("やり直す",appearance::Glyph::Redo,p)).on_hover_text("Ctrl + Y / Cmd + Shift + Z").clicked(){self.undo(true)}
                if ui.add(appearance::icon_button("カット",appearance::Glyph::Cut,p)).on_hover_text("Ctrl / Cmd + X：未選択時は行").clicked(){self.cut(ctx)}
                if ui.add(appearance::quiet("// コメント",p)).on_hover_text("Ctrl / Cmd + /").clicked(){self.comment()}
                if ui.add(appearance::quiet("貼り付け",p)).clicked(){self.paste()}
                ui.separator();
                if ui.add(appearance::quiet("ファイル",p)).clicked(){self.show_open=!self.show_open}
                if ui.add(appearance::quiet("VS Code",p)).clicked(){self.vscode()}
                if ui.add(appearance::quiet("クリア",p)).on_hover_text("初期コードに戻す（Undo可能）").clicked(){self.clear()}
            });
            if self.show_open{
                ui.horizontal_wrapped(|ui|{
                    ui.add(TextEdit::singleline(&mut self.open_path).hint_text("ファイルパス").desired_width(300.));
                    if ui.add(appearance::button("開く",p)).clicked(){let p=PathBuf::from(&self.open_path);self.open(&p)}
                    ui.label(RichText::new("ドラッグ＆ドロップも可能").color(p.muted).small());
                });
            }
        });
        egui::TopBottomPanel::bottom("status").frame(egui::Frame::default().fill(p.surface).inner_margin(egui::Margin::symmetric(12,6))).show(ctx,|ui|{
            let caret=byte_at(self.source(),self.selections[self.index()].caret);let pre=&self.source()[..caret];
            let position=format!("{} 行  {} 列",pre.bytes().filter(|b|*b==b'\n').count()+1,pre.rsplit('\n').next().unwrap_or("").chars().count()+1);
            ui.horizontal_wrapped(|ui|{
                ui.label(RichText::new(self.settings.lang.name()).color(p.good).strong().small());
                ui.label(RichText::new(position).color(p.muted).small());
                ui.separator();
                let valid=self.live.matches(self.settings.lang,self.source());
                let (label,color)=if !valid{("検査待ち".into(),p.muted)}else{match self.live.state{
                    live_check::State::Waiting=>("検査待ち".into(),p.muted),
                    live_check::State::Checking=>("検査中…".into(),p.muted),
                    live_check::State::Unavailable=>("検査不可".into(),p.warning),
                    live_check::State::TooLarge=>("自動検査対象外".into(),p.muted),
                    live_check::State::Ready=>{
                        let e=self.live.diagnostics.iter().filter(|d|d.is_error()).count();
                        let w=self.live.diagnostics.len()-e;
                        (format!("エラー {e} / 警告 {w}"),if e>0{p.error}else if w>0{p.warning}else{p.good})
                    }
                }};
                if ui.add(egui::Button::new(RichText::new(label).color(color).small()).frame(false)).on_hover_text("コード診断を表示").clicked(){self.show_live=true;}
                ui.separator();ui.label(RichText::new(&self.status).color(p.muted).small());
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center),|ui|{
                    ui.label(RichText::new("UTF-8").color(p.muted).small());
                });
            });
        });
        let wide=ctx.screen_rect().width()>=1000.;
        if wide{
            egui::SidePanel::right("console-side").resizable(true).default_width(ctx.screen_rect().width()*0.40).min_width(290.).max_width(ctx.screen_rect().width()*0.55)
                .frame(appearance::panel(p.editor)).show(ctx,|ui|self.console_ui(ui,p));
        }else{
            egui::TopBottomPanel::bottom("console-bottom").resizable(true).default_height(225.).min_height(125.)
                .frame(appearance::panel(p.editor)).show(ctx,|ui|self.console_ui(ui,p));
        }
        egui::CentralPanel::default().frame(appearance::panel(p.editor)).show(ctx,|ui|{
            ui.horizontal(|ui|{
                ui.label(RichText::new(format!("Kakisute_code.{}",self.settings.lang.ext())).size(13.).color(p.fg).strong());
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center),|ui|{
                    ui.label(RichText::new(self.settings.lang.name()).color(p.muted).small());
                });
            });
            ui.separator();
            let i=self.index();let id=self.id();let lang=self.settings.lang;let theme=self.settings.theme;let font=self.settings.font;
            let before_sel=self.selections[i];
            let before=self.settings.drafts[i].clone();
            let marks=if self.live.matches(lang,&before){self.live.diagnostics.clone()}else{Vec::new()};
            if self.restore{
                let mut state=TextEdit::load_state(ctx,id).unwrap_or_default();
                state.cursor.set_char_range(Some(CCursorRange::two(CCursor::new(before_sel.anchor),CCursor::new(before_sel.caret))));
                state.store(ctx,id);ctx.memory_mut(|m|m.request_focus(id));self.restore=false;
            }
            let rows=before.bytes().filter(|b|*b==b'\n').count()+1;
            let height=ui.available_height().max(1.);
            let visible_rows=((height-8.)/(font*1.45)).floor().max(1.) as usize;
            let width=ui.available_width();
            let mut popup_anchor=None;
            // Use the actual edit, not only Event::Text (IME commits and
            // native key backends may deliver edits through other events).
            let ordinary_input=ctx.input(|i|{
                !i.events.iter().any(|e|matches!(e,egui::Event::Paste(_)|egui::Event::Cut))
                &&(i.events.iter().any(|e|matches!(e,egui::Event::Text(_)|egui::Event::Ime(egui::ImeEvent::Commit(_))))
                    ||i.key_pressed(Key::Backspace)||i.key_pressed(Key::Delete))
            });
            egui::ScrollArea::both().id_salt("editor-scroll").auto_shrink([false,false]).show(ui,|ui|{
                ui.horizontal_top(|ui|{
                    // Both gutter and source use exactly the same row height.
                    let digits=rows.to_string().len().max(2);
                    let mut gutter=LayoutJob::default();
                    for n in 1..=rows{
                        let color=if marks.iter().any(|d|d.line==n&&d.is_error()){p.error}else if marks.iter().any(|d|d.line==n){p.warning}else{p.muted};
                        let number=format!("{n:>digits$}{}",if n<rows{"\n"}else{""});
                        gutter.append(&number,0.,TextFormat{font_id:FontId::monospace(font),color,line_height:Some(font*1.45),..Default::default()});
                    }
                    gutter.wrap.max_width=f32::INFINITY;
                    ui.add(egui::Label::new(gutter).selectable(false));
                    ui.add_space(8.);
                    let width=(width-ui.spacing().item_spacing.x*2.-(digits as f32+2.)*font*0.65).max(100.);
                    let cache=&mut self.layout_cache;
                    let mut layouter=|ui:&egui::Ui,text:&str,_width:f32|{
                        if cache.as_ref().is_none_or(|(l,t,f,s,_)|*l!=lang||*t!=theme||*f!=font||s!=text){
                            *cache=Some((lang,theme,font,text.to_owned(),layout_code(text,lang,font,theme)));
                        }
                        ui.fonts(|fonts|fonts.layout_job(cache.as_ref().unwrap().4.clone()))
                    };
                    let output=TextEdit::multiline(&mut self.settings.drafts[i]).id(id).code_editor().font(FontId::monospace(font))
                        .frame(false).margin(egui::Margin::ZERO).desired_width(width).desired_rows(rows.max(visible_rows)).layouter(&mut layouter).show(ui);
                    if let Some(r)=output.state.cursor.char_range(){
                        self.selections[i]=Selection{anchor:r.secondary.index,caret:r.primary.index};
                    }
                    if self.show_completion&&self.selections[i]!=self.completion_selection{self.show_completion=false;}
                    if output.response.changed(){
                        self.histories[i].record(&before,&self.settings.drafts[i],before_sel,self.selections[i]);
                        self.show_completion=false;self.mark_dirty();ctx.request_repaint();
                        if ordinary_input&&output.response.has_focus()&&!self.ime_active{self.complete(false);}
                    }
                    // Paint squiggles above the editor without mutating its
                    // galley, cursor offsets, syntax colors or undo history.
                    if !output.response.changed()&&!marks.is_empty(){
                        let painter=ui.painter().with_clip_rect(output.text_clip_rect);
                        let mut offset=0;
                        let pointer=ctx.input(|i|i.pointer.hover_pos());
                        let mut hovered=None;
                        for (index,line) in before.split('\n').enumerate(){
                            let count=line.chars().count();
                            if let Some(d)=marks.iter().filter(|d|d.line==index+1).min_by_key(|d|!d.is_error()){
                                let leading=line.chars().take_while(|c|c.is_whitespace()).count();
                                // Compiler columns use different units. Mark the
                                // complete non-blank line rather than invent a
                                // precise source span.
                                let a=output.galley.pos_from_cursor(&output.galley.from_ccursor(CCursor::new(offset+leading))).translate(output.galley_pos.to_vec2());
                                let b=output.galley.pos_from_cursor(&output.galley.from_ccursor(CCursor::new(offset+count))).translate(output.galley_pos.to_vec2());
                                let left=a.left();let right=b.left().max(left+font*0.6);
                                let y=a.bottom()-1.;
                                let rect=egui::Rect::from_min_max(egui::pos2(left,a.top()),egui::pos2(right,a.bottom()+3.));
                                if output.text_clip_rect.intersects(rect){
                                    let color=if d.is_error(){p.error}else{p.warning};
                                    let mut points=Vec::new();let mut x=left;let mut up=false;
                                    // Bound paint work to the visible horizontal range.
                                    if x<output.text_clip_rect.left(){x=output.text_clip_rect.left();}
                                    let right=right.min(output.text_clip_rect.right());
                                    while x<right{points.push(egui::pos2(x,y+if up{-1.3}else{1.3}));x+=2.5;up=!up;}
                                    points.push(egui::pos2(right,y));
                                    if points.len()>1{painter.add(egui::Shape::line(points,egui::Stroke::new(1.25,color)));}
                                    if pointer.is_some_and(|pos|rect.contains(pos)&&output.text_clip_rect.contains(pos)){hovered=Some(d);}
                                }
                            }
                            offset+=count+1;
                        }
                        if let Some(d)=hovered{
                            if !self.show_completion{
                                output.response.clone().on_hover_text(format!("{}\n{}",d.help,d.original));
                            }
                        }
                    }
                    if self.show_completion{
                        let cursor=output.galley.from_ccursor(CCursor::new(self.selections[i].caret));
                        let rect=output.galley.pos_from_cursor(&cursor).translate(output.galley_pos.to_vec2());
                        if output.text_clip_rect.intersects(rect){popup_anchor=Some(rect);}
                        else{self.show_completion=false;}
                    }
                });
            });
            if let Some(rect)=popup_anchor{
                let screen=ctx.screen_rect();
                let width=380_f32.min(screen.width()-24.);
                let height=(self.suggestions.len().min(7) as f32*34.+68.).min(310.);
                let x=rect.left().clamp(screen.left()+8.,(screen.right()-width-16.).max(screen.left()+8.));
                let y=if rect.bottom()+height+8.>screen.bottom(){(rect.top()-height-5.).max(screen.top()+8.)}else{rect.bottom()+5.};
                let mut choose=None;
                let scroll_selected=std::mem::take(&mut self.scroll_completion);
                let area=egui::Area::new(egui::Id::new("completion-popup")).order(egui::Order::Foreground).fixed_pos(egui::pos2(x,y)).show(ctx,|ui|{
                    egui::Frame::popup(ui.style()).fill(p.surface).stroke(egui::Stroke::new(1.,p.border)).inner_margin(egui::Margin::same(6)).show(ui,|ui|{
                        ui.set_width(width);
                        egui::ScrollArea::vertical().max_height(height).id_salt("completion-list").show(ui,|ui|{
                            for (n,item) in self.suggestions.iter().enumerate(){
                                let title=format!("{}{}   ·   {}",item.name,if item.call{"()"}else{""},item.kind);
                                let response=ui.add(egui::Button::new(RichText::new(title).monospace().size(14.)).selected(n==self.selected).min_size(egui::vec2(ui.available_width(),28.))).on_hover_cursor(egui::CursorIcon::PointingHand);
                                if n==self.selected{
                                    if scroll_selected{response.scroll_to_me(Some(egui::Align::Center));}
                                }
                                if response.clicked(){choose=Some(n)}
                            }
                        });
                        if let Some(item)=self.suggestions.get(self.selected){
                            ui.separator();
                            if !item.signature.is_empty(){ui.label(RichText::new(&item.signature).monospace().size(12.).color(p.good));}
                            if !item.description.is_empty(){ui.label(RichText::new(&item.description).size(12.).color(p.muted));}
                        }
                        ui.label(RichText::new("↑ ↓ 選択   Tab 確定   Esc 閉じる").small().color(p.muted));
                    });
                });
                self.completion_rect=Some(area.response.rect);
                if let Some(n)=choose{self.accept(n);}
            }else{self.completion_rect=None;}
        });
        if self.show_shortcuts{
            let reset=std::mem::take(&mut self.reset_shortcut_scroll);
            if shortcuts::show(ctx,p,reset){self.show_shortcuts=false;self.restore=true;ctx.request_repaint();}
        }
        if next_theme!=self.settings.theme{
            self.settings.theme=next_theme;
            next_theme.apply(ctx);
            self.layout_cache=None;
            self.mark_dirty();
            ctx.request_repaint();
        }
        // Optional CI readiness marker, written once after laying out the editor.
        if let Some(path)=self.bench_ready.take(){let _=std::fs::write(path,b"ready");}
    }
}
impl Drop for App{
    fn drop(&mut self){if let Some(j)=&self.job{j.stop()}self.save_if_needed(true);}
}
fn main()->eframe::Result{
    let options=eframe::NativeOptions{
        viewport:egui::ViewportBuilder::default().with_inner_size([1220.,800.]).with_min_inner_size([700.,500.]),
        ..Default::default()
    };
    eframe::run_native("Kakisute — Rust v0.2.3",options,Box::new(|cc|Ok(Box::new(App::new(cc)))))
}

#[cfg(test)]
mod theme_regressions{
    use super::*;
    #[test]
    fn code_colors_follow_each_theme_in_both_switch_directions(){
        let code="package main\n// comment\nfunc main() { fmt.Println(\"Hello\", 42) }\n";
        for theme in [Theme::Dark,Theme::Light,Theme::Ocean,Theme::Light,Theme::Dark,Theme::Ocean]{
            let p=theme.palette();
            let job=layout_code(code,Lang::Go,16.,theme);
            assert_eq!(job.text,code);
            for (word,color) in [("package",p.keyword),("main",p.fg),("// comment",p.comment),("fmt",p.fg),(".",p.fg),("\"Hello\"",p.string),("42",p.number),("}",p.fg)]{
                let pos=code.find(word).unwrap();
                let section=job.sections.iter().find(|s|s.byte_range.contains(&pos)).unwrap();
                assert_eq!(section.format.color,color,"wrong color for {word} in {}",theme.name());
            }
        }
    }
}

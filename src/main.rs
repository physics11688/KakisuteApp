#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod editor;
mod runner;

use eframe::egui::{self, Color32, FontId, FontFamily, Key, Modifiers, RichText, TextEdit};
use egui::text::{CCursor, CCursorRange, LayoutJob, TextFormat};
use editor::{Lang, History, Selection, byte_at};
use serde::{Serialize,Deserialize};
use std::{path::{Path,PathBuf},time::{Duration,Instant}};

#[derive(Clone,Copy,PartialEq,Eq,Serialize,Deserialize)]
enum Theme{Dark,Light,Ocean}
impl Theme {
    fn name(self)->&'static str{match self{Self::Dark=>"ダーク",Self::Light=>"ライト",Self::Ocean=>"オーシャン"}}
    fn apply(self,ctx:&egui::Context){
        let mut v=if self==Self::Light{egui::Visuals::light()}else{egui::Visuals::dark()};
        if self==Self::Ocean{
            v.panel_fill=Color32::from_rgb(29,41,59);
            v.window_fill=v.panel_fill;
            v.extreme_bg_color=Color32::from_rgb(22,34,53);
            v.widgets.inactive.bg_fill=Color32::from_rgb(41,60,82);
            v.widgets.hovered.bg_fill=Color32::from_rgb(58,82,110);
        }
        ctx.set_visuals(v);
    }
}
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
fn layout_code(text:&str,lang:Lang,font:f32,theme:Theme,fg:Color32)->LayoutJob{
    let mut job=LayoutJob::default();
    let light=theme==Theme::Light;
    let keyword=if light{Color32::from_rgb(112,40,147)}else{Color32::from_rgb(200,164,243)};
    let string=if light{Color32::from_rgb(36,105,51)}else{Color32::from_rgb(167,214,139)};
    let comment=if light{Color32::from_rgb(85,103,123)}else{Color32::from_rgb(130,147,164)};
    let number=if light{Color32::from_rgb(155,75,24)}else{Color32::from_rgb(234,183,131)};
    let append=|job:&mut LayoutJob,t:&str,color|job.append(t,0.,TextFormat{font_id:FontId::monospace(font),color,..Default::default()});
    // Deliberately simple lexer: bounded linear scanning, no background parser.
    let mut i=0;
    while i<text.len(){
        let tail=&text[i..];let ch=tail.chars().next().unwrap();
        let (len,color)=if (lang==Lang::Python&&ch=='#')||tail.starts_with("//") {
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
    restore:bool,dirty:Option<Instant>,job:Option<runner::Job>,revision:u64,output:String,diagnostics:String,
    args:String,input:String,status:String,open_path:String,show_open:bool,confirm_clear:bool,show_completion:bool,
    suggestions:Vec<String>,completion_range:std::ops::Range<usize>,completion_selection:Selection,selected:usize,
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
            job:None,revision:u64::MAX,output:String::new(),diagnostics:String::new(),args:String::new(),input:String::new(),
            status:if has_font{"準備完了".into()}else{"Japanese font not found. Set KAKISUTE_FONT or install Noto Sans CJK.".into()},
            open_path:String::new(),show_open:false,confirm_clear:false,show_completion:false,suggestions:vec![],completion_range:0..0,completion_selection:Selection::default(),selected:0,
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
    fn complete(&mut self){
        let (r,rows)=editor::completion(self.source(),self.selections[self.index()].caret,self.settings.lang);
        self.completion_range=r;self.completion_selection=self.selections[self.index()];self.suggestions=rows;self.selected=0;self.show_completion=!self.suggestions.is_empty();
    }
    fn accept(&mut self,n:usize){
        if self.completion_selection!=self.selections[self.index()]{self.show_completion=false;return}
        if let Some(word)=self.suggestions.get(n).cloned(){
            let mut code=self.source().to_owned();let r=self.completion_range.clone();
            if r.end>code.len()||!code.is_char_boundary(r.start)||!code.is_char_boundary(r.end){self.show_completion=false;return}
            let caret=code[..r.start].chars().count()+word.chars().count();code.replace_range(r,&word);
            self.replace(code,Selection::at(caret));
        }
    }
    fn running(&self)->bool{self.job.as_ref().is_some_and(|j|!j.done())}
    fn run(&mut self,check:bool){
        if self.running(){return}
        self.output.clear();self.diagnostics.clear();self.revision=u64::MAX;
        self.job=Some(runner::Job::start(self.settings.lang,self.source().into(),self.args.clone(),self.settings.interactive,check));
    }
    fn refresh_output(&mut self){
        if let Some(j)=&self.job{
            let o=j.output.lock().unwrap();
            if o.revision!=self.revision{
                self.revision=o.revision;
                let stderr=runner::decode(&o.stderr);
                self.output=runner::decode(&o.stdout);
                if !stderr.is_empty(){self.output.push_str("\n--- stderr ---\n");self.output.push_str(&stderr)}
                if !o.info.is_empty(){self.output.push('\n');self.output.push_str(&o.info)}
                if o.truncated{self.output.push_str("\n[出力上限 1 MiB]")}
                self.diagnostics=runner::japanese(&stderr,&o.info);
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
        let ime_event=ctx.input(|i|i.events.iter().any(|e|matches!(e,egui::Event::Ime(_))));
        if ime_event{return}
        if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND|Modifiers::SHIFT,Key::Enter)){self.run(false)}
        if !focused{return}
        if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND|Modifiers::SHIFT,Key::Z)||i.consume_key(Modifiers::COMMAND,Key::Y)){self.undo(true)}
        else if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND,Key::Z)){self.undo(false)}
        if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND,Key::Slash)){self.comment()}
        if ctx.input_mut(|i|i.consume_key(Modifiers::COMMAND,Key::Space)){self.complete()}
        if ctx.input_mut(|i|{
            let cut=i.events.iter().any(|e|matches!(e,egui::Event::Cut));
            if cut{i.events.retain(|e|!matches!(e,egui::Event::Cut));}cut
        }){self.cut(ctx)}
        if self.show_completion{
            if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::Escape)){self.show_completion=false;return}
            if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::ArrowDown)){self.selected=(self.selected+1)%self.suggestions.len()}
            if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::ArrowUp)){self.selected=(self.selected+self.suggestions.len()-1)%self.suggestions.len()}
            if ctx.input_mut(|i|i.consume_key(Modifiers::NONE,Key::Tab)||i.consume_key(Modifiers::NONE,Key::Enter)){self.accept(self.selected)}
        }
    }
    fn save_if_needed(&mut self,force:bool){
        if self.dirty.is_some_and(|t|force||t.elapsed()>Duration::from_millis(500)){
            self.dirty=None;
            if let Err(e)=save_settings(&self.dir,&self.settings){self.status=format!("設定保存: {e}");self.dirty=Some(Instant::now());}
        }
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
        let dropped=ctx.input(|i|i.raw.dropped_files.iter().filter_map(|f|f.path.clone()).next());
        if let Some(path)=dropped{self.open(&path)}
        egui::TopBottomPanel::top("toolbar").show(ctx,|ui|{
            ui.horizontal_wrapped(|ui|{
                ui.heading("書き捨て.app");
                for lang in Lang::ALL{
                    if ui.selectable_label(self.settings.lang==lang,lang.name()).clicked(){
                        self.settings.lang=lang;self.restore=true;self.show_completion=false;self.mark_dirty()
                    }
                }
                ui.separator();ui.label("引数");ui.add(TextEdit::singleline(&mut self.args).desired_width(100.));
                let mut theme=self.settings.theme;
                egui::ComboBox::from_id_salt("theme").selected_text(theme.name()).show_ui(ui,|ui|{
                    for t in [Theme::Dark,Theme::Light,Theme::Ocean]{ui.selectable_value(&mut theme,t,t.name());}
                });
                if theme!=self.settings.theme{self.settings.theme=theme;theme.apply(ctx);self.mark_dirty()}
                if ui.add(egui::DragValue::new(&mut self.settings.font).range(12.0..=32.0).prefix("文字 ")).changed(){self.mark_dirty()}
            });
            ui.separator();
            ui.horizontal_wrapped(|ui|{
                let running=self.running();
                if ui.add_enabled(!running,egui::Button::new("▶ 実行")).on_hover_text("Ctrl / Cmd + Shift + Enter").clicked(){self.run(false)}
                if ui.add_enabled(!running,egui::Button::new("検査")).clicked(){self.run(true)}
                if ui.add_enabled(running,egui::Button::new("■ 停止")).clicked(){if let Some(j)=&self.job{j.stop()}}
                if ui.add_enabled(self.settings.lang==Lang::Python,egui::Checkbox::new(&mut self.settings.interactive,"Python対話")).changed(){self.mark_dirty()}
                ui.separator();
                let i=self.index();
                if ui.add_enabled(self.histories[i].can_undo(),egui::Button::new("戻す")).on_hover_text("Ctrl / Cmd + Z").clicked(){self.undo(false)}
                if ui.add_enabled(self.histories[i].can_redo(),egui::Button::new("やり直す")).on_hover_text("Ctrl + Y / Cmd + Shift + Z").clicked(){self.undo(true)}
                if ui.button("カット").on_hover_text("Ctrl / Cmd + X：未選択時は行").clicked(){self.cut(ctx)}
                if ui.button("コメント").on_hover_text("Ctrl / Cmd + /").clicked(){self.comment()}
                if ui.button("貼り付け").clicked(){self.paste()}
                if ui.button("補完").on_hover_text("Ctrl / Cmd + Space").clicked(){self.complete()}
                if ui.button("ファイル").clicked(){self.show_open=!self.show_open}
                if ui.button("VS Code").clicked(){self.vscode()}
                if ui.button("クリア").clicked(){self.confirm_clear=true}
            });
            if self.show_open{
                ui.horizontal(|ui|{
                    ui.label("ファイルパス");
                    ui.add(TextEdit::singleline(&mut self.open_path).desired_width(350.));
                    if ui.button("開く").clicked(){let p=PathBuf::from(&self.open_path);self.open(&p)}
                    ui.label("またはファイルをドラッグ＆ドロップ");
                });
            }
            if self.confirm_clear{
                ui.horizontal(|ui|{
                    ui.label("現在のコードを初期化しますか？");
                    if ui.button("初期化").clicked(){let text=self.settings.lang.template().to_owned();let caret=text.chars().count();self.replace(text,Selection::at(caret));self.confirm_clear=false}
                    if ui.button("キャンセル").clicked(){self.confirm_clear=false}
                });
            }
        });
        egui::TopBottomPanel::bottom("status").show(ctx,|ui|{
            let caret=byte_at(self.source(),self.selections[self.index()].caret);let pre=&self.source()[..caret];
            ui.horizontal_wrapped(|ui|{
                ui.label(format!("{}  {}:{}",self.settings.lang.name(),pre.bytes().filter(|b|*b==b'\n').count()+1,pre.rsplit('\n').next().unwrap_or("").chars().count()+1));
                ui.separator();ui.label(&self.status);
            });
        });
        egui::TopBottomPanel::bottom("output").resizable(true).default_height(210.).min_height(100.).show(ctx,|ui|{
            ui.horizontal(|ui|{
                ui.heading("実行結果");if ui.button("消去").clicked(){self.output.clear();self.diagnostics.clear()}
                if self.running(){ui.label("実行中…");}
            });
            ui.horizontal(|ui|{
                ui.label("標準入力");
                let r=ui.add(TextEdit::singleline(&mut self.input).desired_width(350.));
                if ui.button("送信").clicked()||(r.lost_focus()&&ui.input(|i|i.key_pressed(Key::Enter))){
                    if let Some(j)=&self.job{
                        if let Err(e)=j.send(self.input.clone()){self.status=e}
                        else{self.input.clear();}
                    }else{self.status="実行中ではありません".into()}
                    r.request_focus();
                }
            });
            egui::ScrollArea::vertical().stick_to_bottom(true).show(ui,|ui|{
                if !self.diagnostics.is_empty(){
                    ui.label(RichText::new("エラー・警告の日本語解説").strong().color(Color32::from_rgb(202,134,42)));
                    ui.label(&self.diagnostics);ui.separator();
                }
                ui.add(egui::Label::new(RichText::new(&self.output).monospace()).selectable(true));
            });
        });
        egui::CentralPanel::default().show(ctx,|ui|{
            let i=self.index();let id=self.id();let lang=self.settings.lang;let theme=self.settings.theme;let font=self.settings.font;
            let before_sel=self.selections[i];
            let before=self.settings.drafts[i].clone();
            if self.restore{
                let mut state=TextEdit::load_state(ctx,id).unwrap_or_default();
                state.cursor.set_char_range(Some(CCursorRange::two(CCursor::new(before_sel.anchor),CCursor::new(before_sel.caret))));
                state.store(ctx,id);ctx.memory_mut(|m|m.request_focus(id));self.restore=false;
            }
            if self.show_completion{
                let mut choose=None;
                ui.horizontal_wrapped(|ui|{
                    ui.label("補完候補");
                    for (n,word) in self.suggestions.iter().enumerate(){
                        if ui.selectable_label(n==self.selected,word).clicked(){choose=Some(n)}
                    }
                });
                if let Some(n)=choose{self.accept(n);return}
            }
            let rows=before.bytes().filter(|b|*b==b'\n').count()+1;
            egui::ScrollArea::both().id_salt("editor-scroll").show(ui,|ui|{
                ui.horizontal_top(|ui|{
                    let line_numbers=(1..=rows).map(|n|n.to_string()).collect::<Vec<_>>().join("\n");
                    ui.label(RichText::new(line_numbers).font(FontId::monospace(font)).weak());
                    let width=ui.available_width().max(250.);
                    let cache=&mut self.layout_cache;
                    let mut layouter=|ui:&egui::Ui,text:&str,_width:f32|{
                        if cache.as_ref().is_none_or(|(l,t,f,s,_)|*l!=lang||*t!=theme||*f!=font||s!=text){
                            *cache=Some((lang,theme,font,text.to_owned(),layout_code(text,lang,font,theme,ui.visuals().text_color())));
                        }
                        ui.fonts(|fonts|fonts.layout_job(cache.as_ref().unwrap().4.clone()))
                    };
                    let output=TextEdit::multiline(&mut self.settings.drafts[i]).id(id).code_editor().font(FontId::monospace(font))
                        .desired_width(width).desired_rows(rows.max(12)).layouter(&mut layouter).show(ui);
                    if let Some(r)=output.state.cursor.char_range(){
                        self.selections[i]=Selection{anchor:r.secondary.index,caret:r.primary.index};
                    }
                    if self.show_completion&&self.selections[i]!=self.completion_selection{self.show_completion=false;}
                    if output.response.changed(){
                        self.histories[i].record(&before,&self.settings.drafts[i],before_sel,self.selections[i]);
                        self.show_completion=false;self.mark_dirty();
                    }
                });
            });
        });
        // Optional CI readiness marker, written once after laying out the editor.
        if let Some(path)=self.bench_ready.take(){let _=std::fs::write(path,b"ready");}
    }
}
impl Drop for App{
    fn drop(&mut self){if let Some(j)=&self.job{j.stop()}self.save_if_needed(true);}
}
fn main()->eframe::Result{
    let options=eframe::NativeOptions{
        viewport:egui::ViewportBuilder::default().with_inner_size([1100.,760.]).with_min_inner_size([680.,420.]),
        ..Default::default()
    };
    eframe::run_native("Kakisute • Rust",options,Box::new(|cc|Ok(Box::new(App::new(cc)))))
}

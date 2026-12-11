use eframe::egui::{self, Color32, FontId, Stroke, Vec2, Margin, CornerRadius, TextStyle};
use serde::{Serialize,Deserialize};

#[derive(Clone,Copy,PartialEq,Eq,Serialize,Deserialize)]
pub enum Theme { Dark, Light, Ocean }

#[derive(Clone,Copy)]
pub struct Palette {
    pub background:Color32,pub surface:Color32,pub editor:Color32,pub fg:Color32,
    pub muted:Color32,pub divider:Color32,pub border:Color32,pub control:Color32,
    pub hover:Color32,pub accent:Color32,pub selection:Color32,pub keyword:Color32,
    pub string:Color32,pub comment:Color32,pub number:Color32,pub warning:Color32,
    pub good:Color32,pub error:Color32,
}
const fn c(hex:u32)->Color32 {Color32::from_rgb((hex>>16) as u8,(hex>>8) as u8,hex as u8)}
impl Theme {
    pub fn name(self)->&'static str{match self{Self::Dark=>"ダーク",Self::Light=>"ライト",Self::Ocean=>"オーシャン"}}
    pub fn palette(self)->Palette {
        match self {
            Self::Dark=>Palette{background:c(0x171c24),surface:c(0x202833),editor:c(0x10151c),fg:c(0xdce3eb),muted:c(0x9aa9b9),divider:c(0x343c49),border:c(0x424d5d),control:c(0x242c38),hover:c(0x344357),accent:c(0x17695c),selection:c(0x345474),keyword:c(0xc8a4f3),string:c(0xa7d68b),comment:c(0x8293a4),number:c(0xeab783),warning:c(0xf2cd79),good:c(0x72d7b2),error:c(0xff929d)},
            Self::Light=>Palette{background:c(0xf1f4f8),surface:c(0xe9eef5),editor:c(0xffffff),fg:c(0x202b3c),muted:c(0x4f6073),divider:c(0xcdd5e0),border:c(0xb5c1cf),control:c(0xffffff),hover:c(0xe4ebf4),accent:c(0x17695c),selection:c(0xd5e6fa),keyword:c(0x782d9a),string:c(0x28682e),comment:c(0x5d6d7f),number:c(0x99501f),warning:c(0x795100),good:c(0x17695c),error:c(0xb42335)},
            Self::Ocean=>Palette{background:c(0x1d293b),surface:c(0x203149),editor:c(0x162235),fg:c(0xe2eaf4),muted:c(0xaabbd0),divider:c(0x40536b),border:c(0x4b6380),control:c(0x293c52),hover:c(0x3a526e),accent:c(0x256987),selection:c(0x3d6086),keyword:c(0xd8b4fe),string:c(0xb1d6a7),comment:c(0x9eb3c8),number:c(0xffcc93),warning:c(0xf7d68c),good:c(0x8ad9c4),error:c(0xffa0ad)},
        }
    }
    pub fn apply(self,ctx:&egui::Context){
        let p=self.palette();
        // Select the app theme explicitly, not whichever theme the OS reports.
        let mode=if self==Self::Light{egui::Theme::Light}else{egui::Theme::Dark};
        ctx.set_theme(mode);
        let mut style=(*ctx.style()).clone();
        style.spacing.item_spacing=Vec2::new(7.,6.);
        style.spacing.button_padding=Vec2::new(10.,6.);
        style.spacing.interact_size=Vec2::new(36.,32.);
        style.spacing.window_margin=Margin::same(12);
        style.text_styles.insert(TextStyle::Body,FontId::proportional(14.));
        style.text_styles.insert(TextStyle::Button,FontId::proportional(14.));
        style.text_styles.insert(TextStyle::Small,FontId::proportional(12.));
        style.text_styles.insert(TextStyle::Heading,FontId::proportional(18.));
        let mut v=if self==Self::Light{egui::Visuals::light()}else{egui::Visuals::dark()};
        v.panel_fill=p.background;
        v.window_fill=p.surface;
        v.extreme_bg_color=p.control;
        v.faint_bg_color=p.surface;
        v.code_bg_color=p.editor;
        v.override_text_color=Some(p.fg);
        v.selection.bg_fill=p.selection;
        v.selection.stroke=Stroke::new(1.,p.fg);
        v.window_stroke=Stroke::new(1.,p.divider);
        v.window_corner_radius=CornerRadius::same(8);
        v.widgets.noninteractive.bg_fill=p.background;
        v.widgets.noninteractive.weak_bg_fill=p.background;
        v.widgets.noninteractive.bg_stroke=Stroke::new(1.,p.divider);
        v.widgets.noninteractive.fg_stroke=Stroke::new(1.,p.fg);
        for widget in [&mut v.widgets.inactive,&mut v.widgets.hovered,&mut v.widgets.active,&mut v.widgets.open] {
            widget.bg_fill=p.control;
            widget.weak_bg_fill=p.control;
            widget.bg_stroke=Stroke::new(1.,p.border);
            widget.fg_stroke=Stroke::new(1.,p.fg);
            widget.corner_radius=CornerRadius::same(7);
            widget.expansion=0.;
        }
        v.widgets.hovered.bg_fill=p.hover;
        v.widgets.hovered.weak_bg_fill=p.hover;
        v.widgets.active.bg_fill=p.selection;
        v.widgets.active.weak_bg_fill=p.selection;
        v.widgets.open.bg_fill=p.hover;
        v.widgets.open.weak_bg_fill=p.hover;
        style.visuals=v;
        // Initial native system-theme events can arrive after app creation.
        // Install the same selected palette in both style slots to prevent a flash
        // or mixed light/dark widgets, even before the next UI frame.
        ctx.set_style_of(egui::Theme::Dark,style.clone());
        ctx.set_style_of(egui::Theme::Light,style);
    }
}
pub fn panel(fill:Color32)->egui::Frame {
    egui::Frame::default().fill(fill).inner_margin(Margin::same(10))
}
pub fn accent(label:&str,p:Palette)->egui::Button<'_>{
    egui::Button::new(egui::RichText::new(label).color(Color32::WHITE).strong())
        .fill(p.accent).stroke(Stroke::new(1.,p.accent)).min_size(Vec2::new(36.,32.))
}
pub fn brand(ui:&mut egui::Ui,p:Palette){
    let (rect,_)=ui.allocate_exact_size(Vec2::splat(27.),egui::Sense::hover());
    let painter=ui.painter();
    painter.rect_filled(rect,CornerRadius::same(7),p.accent);
    let pt=|x:f32,y:f32|rect.min+Vec2::new(x,y);
    let stroke=Stroke::new(2.,Color32::WHITE);
    painter.line_segment([pt(8.,7.),pt(8.,20.)],stroke);
    painter.line_segment([pt(8.,14.),pt(17.,7.)],stroke);
    painter.line_segment([pt(10.,13.),pt(18.,20.)],stroke);
    ui.label(egui::RichText::new("書き捨て.app").size(17.).strong().color(p.fg));
}

pub fn bar(fill:Color32)->egui::Frame{
    egui::Frame::default().fill(fill).inner_margin(Margin::symmetric(12,8))
}
pub fn button(label:&str,p:Palette)->egui::Button<'_>{
    egui::Button::new(egui::RichText::new(label).color(p.fg).size(14.))
        .min_size(Vec2::new(36.,32.))
}
pub fn input_style(ui:&mut egui::Ui,p:Palette){
    ui.visuals_mut().extreme_bg_color=p.control;
    ui.visuals_mut().override_text_color=Some(p.fg);
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test] fn app_theme_overrides_both_native_theme_slots(){
        let ctx=egui::Context::default();
        for theme in [Theme::Dark,Theme::Light,Theme::Ocean]{
            theme.apply(&ctx);
            let p=theme.palette();
            for mode in [egui::Theme::Dark,egui::Theme::Light]{
                let style=ctx.style_of(mode);
                assert_eq!(style.visuals.widgets.inactive.weak_bg_fill,p.control);
                assert_eq!(style.visuals.override_text_color,Some(p.fg));
                assert_eq!(style.visuals.extreme_bg_color,p.control);
                assert_eq!(style.spacing.interact_size.y,32.);
                assert_eq!(style.visuals.dark_mode,theme!=Theme::Light);
            }
        }
    }
}

// Quiet actions use a flat surface; only the primary action is filled.
pub fn quiet(label:&str,p:Palette)->egui::Button<'_>{
    egui::Button::new(egui::RichText::new(label).color(p.fg).size(13.))
        .stroke(Stroke::NONE).fill(p.background).min_size(Vec2::new(32.,32.))
}
pub fn tab(label:&str,p:Palette)->egui::Button<'_>{
    egui::Button::new(egui::RichText::new(label).color(p.good).size(13.).strong())
        .fill(p.surface).stroke(Stroke::new(1.,p.accent)).min_size(Vec2::new(36.,32.))
}
pub enum Glyph{Undo,Redo,Cut}
pub fn icon_button<'a>(label:&'a str,glyph:Glyph,p:Palette)->egui::Button<'a>{
    let symbol=match glyph{Glyph::Undo=>"↶",Glyph::Redo=>"↷",Glyph::Cut=>"✂"};
    egui::Button::new(egui::RichText::new(format!("{symbol}  {label}")).color(p.fg).size(13.))
        .stroke(Stroke::NONE).fill(p.background).min_size(Vec2::new(32.,32.))
}

use eframe::egui::{self, RichText};
use crate::appearance::{self,Palette};

struct Entry { action:&'static str, windows:&'static str, mac:&'static str }
const fn e(action:&'static str,windows:&'static str,mac:&'static str)->Entry{Entry{action,windows,mac}}
const SECTIONS:&[(&str,&[Entry])]=&[
    ("実行",&[e("プログラムを実行","Ctrl + Shift + Enter","⌘ + Shift + Enter")]),
    ("コード編集",&[
        e("元に戻す（クリアも復元）","Ctrl + Z","⌘ + Z"),
        e("やり直す","Ctrl + Y / Ctrl + Shift + Z","⌘ + Shift + Z"),
        e("コピー","Ctrl + C","⌘ + C"),
        e("カット（未選択なら現在行）","Ctrl + X","⌘ + X"),
        e("貼り付け","Ctrl + V","⌘ + V"),
        e("すべて選択","Ctrl + A","⌘ + A"),
        e("コメント切り替え","Ctrl + /","⌘ + /"),
    ]),
    ("補完・入力",&[
        e("候補を再表示","Ctrl + Space","⌘ + Space"),
        e("候補を選択","↑ / ↓","↑ / ↓"),
        e("候補を確定","Tab","Tab"),
        e("候補を閉じる","Esc","Esc"),
        e("改行・自動インデント","Enter","Enter"),
    ]),
];
/// Modal blocks interaction with the editor while the reference is visible.
pub fn show(ctx:&egui::Context,p:Palette,reset_scroll:bool)->bool{
    let width=(ctx.screen_rect().width()-104.).clamp(250.,560.);
    let height=(ctx.screen_rect().height()-260.).clamp(100.,560.);
    let response=egui::Modal::new(egui::Id::new("shortcut-reference")).show(ctx,|ui|{
        egui::Frame::default().inner_margin(egui::Margin::same(18)).show(ui,|ui|{
        ui.set_width(width);
        ui.spacing_mut().item_spacing.y=5.;
        ui.horizontal(|ui|{
            ui.label(RichText::new("キーボードショートカット").size(19.).strong().color(p.fg));
        });
        ui.add_space(4.);
        ui.label(RichText::new("よく使う操作をキーボードで素早く行えます。").color(p.muted));
        ui.add_space(8.);
        ui.separator();
        ui.add_space(4.);
        let mut scroll=egui::ScrollArea::vertical().id_salt("shortcut-reference-scroll").max_height(height).auto_shrink([false,true]);
        if reset_scroll{scroll=scroll.vertical_scroll_offset(0.);}
        scroll.show(ui,|ui|{
            ui.spacing_mut().interact_size.y=24.;
            ui.spacing_mut().item_spacing.y=4.;
            ui.label(RichText::new("＋でつないだキーは同時に押します。補完は入力中に自動で表示されます。").small().color(p.muted));
            for (group,entries) in SECTIONS{
                ui.add_space(12.);
                ui.label(RichText::new(*group).strong().color(p.muted));
                ui.add_space(3.);
                for entry in *entries{
                    ui.horizontal(|ui|{
                        let keys=if cfg!(target_os="macos"){entry.mac}else{entry.windows};
                        let key_width=ui.fonts(|f|f.layout_no_wrap(keys.to_owned(),egui::FontId::monospace(12.),p.fg).size().x)+24.;
                        let action_width=(ui.available_width()-key_width-14.).max(80.);
                        ui.add_sized([action_width,24.],egui::Label::new(entry.action).wrap());
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center),|ui|{
                            egui::Frame::default().fill(p.control).stroke(egui::Stroke::new(1.,p.border)).corner_radius(egui::CornerRadius::same(5)).inner_margin(egui::Margin::symmetric(7,3)).show(ui,|ui|{
                                ui.label(RichText::new(keys).monospace().size(12.).color(p.fg));
                            });
                        });
                    });
                    ui.separator();
                }
            }
            ui.add_space(8.);
            ui.label(RichText::new("OS側の設定によって一部のキーが競合する場合があります。Escでも閉じられます。").small().color(p.muted));
        });
        ui.add_space(10.);
        ui.separator();
        ui.add_space(6.);
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center),|ui|ui.add(appearance::button("閉じる",p)).clicked()).inner
        }).inner
    });
    response.inner||response.should_close()
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]fn help_lists_only_implemented_custom_shortcuts(){
        let rows:Vec<_>=SECTIONS.iter().flat_map(|(_,r)|r.iter()).collect();
        assert!(rows.iter().any(|r|r.windows=="Ctrl + Shift + Enter"));
        assert!(rows.iter().any(|r|r.windows=="Tab"));
        assert!(rows.iter().any(|r|r.windows=="Enter"));
        assert!(!rows.iter().any(|r|r.action.contains("行まで実行")||r.action.contains("整形")));
    }
}

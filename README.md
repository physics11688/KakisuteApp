# 書き捨て.app — Rust native experimental branch

**書いて、試して、理解する。**

このブランチは、Go版（main）を残したまま検証するネイティブGUI移植版です。ブラウザ、HTML/JavaScript、ローカルHTTPサーバー、WebViewは使いません。egui/eframe（OpenGLバックエンド）で直接ウィンドウを描画します。

## Windows版ダウンロード

[Release（Rust v0.1.5 Preview）](https://github.com/physics11688/KakisuteApp/releases/tag/rust-v0.1.5) から `KakisuteRust.exe` を取得して起動できます。Rust/Cargo/Visual Studio Build Tools は実行時には不要です。各言語の処理系は別途必要です。

## ビルドと起動

Rust stable と Cargo を [rustup](https://rustup.rs/) でインストールします。WindowsはMSVCのC++ Build Tools、LinuxはOpenGL、X11/Wayland関連の開発ライブラリが必要です。Linuxで日本語が表示されない場合は Noto Sans CJK をインストールしてください。

~~~powershell
git clone -b rust-rewrite https://github.com/physics11688/KakisuteApp.git
cd KakisuteApp
cargo build --release
.\target\release\KakisuteRust.exe
~~~

macOS/Linux:

~~~sh
cargo build --release
./target/release/KakisuteRust
~~~

Windowsではrelease版がターミナルを開きません。通常のウィンドウを閉じて終了します。Go版と同じ場所にインストールしないため実行ファイル名を KakisuteRust としています。

## インストール

Windows: PowerShellで `.\install.ps1`。Linux/macOS: `./install.sh`。Rust版は別名・別設定で保存され、Go版と共存できます。各インストーラーにアンインストールオプションがあります。

## 実装済み

Go版と共通の3テーマ、余白・文字サイズ・ツールバーのデザインを採用。幅1000以上ではエディタと実行結果を左右に、それ未満では上下に配置します。実行・編集操作は上部にまとめ、標準入力は実行結果の下に固定します。

- Python / C / Java / Go、言語ごとの下書き、3テーマ・文字サイズの保存
- ネイティブテキスト編集、行番号、簡易シンタックスハイライト
- Ctrl/Cmd+Z・Redo、選択範囲または行のカット、Ctrl/Cmd+/ のコメント切り替え、ボタン操作
- Ctrl/Cmd+Space の辞書型補完、ファイルのドロップ・パス指定、VS Code連携
- バックグラウンド実行・停止、標準入力、Python対話、コマンドライン引数
- 明示的なコンパイラ検査、日本語の基本的なエラー・警告説明と原文

「クリア」は確認なしで現在の言語の初期コードに戻します。直後の「戻す」または Ctrl / Cmd + Z でコードと選択範囲を復元できます。直前のクリアは履歴の容量上限を超えても保持し、次の編集から通常の上限を適用します。履歴は再起動後には残りません。

## 未移植・要検証

Go版と同等ではありません。入力中の診断・波線、ホバーと詳細な補完、行までの実行、整形、自動括弧補完・インデント、Cのinclude/Goのimport自動挿入、細かな警告抑制は今後の課題です。IMEの実機動作、OSフォント、クリップボード、子プロセスの終了、性能はOSごとに検証が必要です。実行コードはサンドボックス化されません。信頼できるコードのみ実行してください。

## テスト

~~~sh
cargo test
cargo build --release
~~~

通常CIではRustのみをビルドし、3 OSのテスト・リリースビルド・バイナリ容量とLinuxの実ウィンドウ起動（Xvfb）を検査します。UIの実際のスクリーンショットは Actions の `KakisuteRust-UI-preview` アーティファクトに保存します。全テスト成功後、新しいCargoバージョンのWindows x64プレリリースを公開します（既存リリースは上書きしません）。Linuxでは `libxkbcommon-x11-0`（X11のキーボード処理）も必要です。

### 性能比較

性能比較専用の手動ワークフロー（Optional Go vs Rust benchmark）を `rust-rewrite` で実行した場合だけ、Linuxの同一CIランナーにmainのGo版を一時取得してリリースビルドし、Rust版との比較を3回実行します。通常のRust CIやインストールにはGoを必要としません。Go版には新規Chromiumプロセス全体を含め、起動時間・RSS・PSS・待機時CPU使用率の中央値を記録します。結果は Actions のサマリーと `comparison-linux` アーティファクト（benchmark.json）で確認できます。

起動時間は起動から初回UI配置とウィンドウ表示（Rust）、初期コード表示の確認（Go）までの概算です。Xvfb環境での結果であり、実機のハードウェア描画や既存ブラウザを再利用する場合とは異なります。機能も完全には同等でないため、Windows/macOSの実機性能と入力応答は別途検証が必要です。

### 不具合修正・回帰テスト

補完の置換範囲とカーソル移動、全角空白・改行コード、UTF-8 BOM・UTF-16・Shift_JISのファイル読込、コンパイル中の標準入力キュー、出力上限、Pythonの実行・停止を検証します。WindowsのVS Code連携は `cmd.exe` を経由せず `Code.exe` を直接起動します。IMEイベントと独自ショートカットの競合を抑えていますが、実機でのIME検証は別途必要です。

### v0.1.2 UI修正

OS側のテーマ設定で白いボタンや黒いコード文字が混在しないよう、アプリの選択テーマを明示し、両方のeguiスタイルに選択色を適用します。通常文字の色を明示し、ツールバーは可能な限り1段にまとめ、コマンドライン引数をヘッダーに移動しました。

### v0.1.3

標準出力・標準エラーを一つの実行結果として受信順に表示します（別々のパイプのため厳密な書き込み順は保証されません）。stderrの見出しは廃止し、日本語解説は保持。実行終了の情報はステータス欄に分離。操作ボタンの枠線を減らし、実行ボタンを主役にしたフラットなツールバーに変更しました。

### v0.1.4

Go版の診断辞書をRustに移植し、Javaの日本語エラーも認識します。実行結果をエラー・警告一覧と原文ログで切り替え、行番号をクリックして該当箇所へ移動できます。コード変更後は再検査を案内します。非ゼロ終了だけでPATHの問題とは判断しません。診断は実行・検査時に更新します（入力中の波線や自動診断は未移植）。

### v0.1.5

ヘッダーのアプリ名を削除。マウスを重ねたとき・押したときの操作ボタン色を分離しました。Go版の補完辞書をRustに移植し、入力中の自動補完、カーソル位置の候補リスト、日本語説明・シグネチャ、関数括弧、C標準ヘッダーとGo標準パッケージの補完を追加しました。補完はローカルの辞書と簡易的な型推定に基づきます。完全なLSP解析ではありません。

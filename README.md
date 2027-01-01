<div align="center">
  <img src="web/icon.svg" width="112" height="112" alt="Kakisute">

  <h1>書き捨て.app</h1>

  **書いて、試して、理解する。**

  プログラミングを初めて学ぶ人のための、軽量コードエディタ。

  ![Go](https://img.shields.io/badge/Go-1.23%2B-00ADD8?logo=go&logoColor=white)
  ![OS](https://img.shields.io/badge/OS-Windows%20%7C%20macOS%20%7C%20Linux-475569)
  ![Languages](https://img.shields.io/badge/Languages-Python%20%7C%20C%20%7C%20Java%20%7C%20Go%20%7C%20Arduino-168b78)

  [インストール](#インストール) · [使い方](#使い方) · [機能](#主な機能) · [更新・削除](#更新削除)

</div>

---

## 画面・操作デモ

実際のエディタ（Chromium）で撮影。

![エディタ](docs/media/editor.png)

**入力・補完・実行**

![操作デモ](docs/media/demo.gif)

## インストール

**Git と Go 1.23 以上**を用意してください。管理者権限は不要です。

| 実行したい言語 | 必要な処理系 |
| :-- | :-- |
| Python | [Python 3](https://www.python.org/downloads/) |
| C | Python 3（内蔵の [pycc](https://github.com/physics11688/pycc) で動きます。GCC / Clang も選べます） |
| Java | JDK 11 以上 |
| Go | [Go 1.23 以上](https://go.dev/dl/) |

使う言語の処理系だけを追加すれば大丈夫です。Kakisute 自体は Go でビルドします。

### Windows

PowerShell で実行します。

```powershell
git clone https://github.com/physics11688/KakisuteApp.git
cd KakisuteApp
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

スタートメニューの **Kakisute** から起動できます。または新しい PowerShell で `kakisute` と入力してください。

### macOS / Linux

```bash
git clone https://github.com/physics11688/KakisuteApp.git
cd KakisuteApp
./install.sh
```

`kakisute` で起動します。PATH に登録されていない場合は `~/.local/bin/kakisute` を実行してください（XDG_BIN_HOME を設定している場合はそのディレクトリ）。

## 使い方

1. 起動すると既定のブラウザにエディタが開きます。
2. Python・C・Java・Go・マイコン から言語を選び、コードを書きます。
3. **実行** を押します。入力が必要なときは実行結果の下にある入力欄を使います。
4. エラーや警告が出たときは、原因と直し方を読んで修正します。直し方が分かるものには、押すだけで直せるボタンも出ます。

**終了はブラウザのタブを閉じるだけです。** 実行中のプログラムも停止します。再読み込みのために約5秒の猶予を設けており、別のKakisuteタブが開いている間は終了しません。Windowsのインストール版はターミナルを表示しません。macOS / Linuxは起動後に端末へ制御を戻します。

## マイコンボードを動かす

[UnoPython](https://github.com/physics11688/UnoPython)、または[UnoOS](https://github.com/physics11688/UnoOS)との統合版を書き込んだ Arduino UNO R4 WiFi を、Pythonで動かせます。UnoOSを書き込んだ Raspberry Pi Pico / Pico W、ESP32 Dev Module、ESP32-S3 も使えます。

1. ボードをUSBでつなぎ、**マイコン** タブの **ボード** で名前を選びます。候補、サンプル、エラーの説明がボードに合わせて変わります。
2. コードを書いて **実行** を押します。`print` の結果は右側に出ます。**停止** で止まります。
3. **⬆ ボードに保存** を押すと、次に電源を入れたときから自動で動きます。

**📖 サンプル** から、LED、ボタン、センサー、サーボ、メロディー、時計などのプログラムを選んで試せます。

**🎨 絵を描く**（UNO）では、基板の12×8個のLEDに出す絵をクリックで描いて、コードに入れられます。絵の行にカーソルを置いて押すと、描き直せます。

このエディタにボード用のファームウェアを入れた、マイコン専用版もあります。準備が少なくて済むので、マイコンだけを使うなら[UnoOS](https://github.com/physics11688/UnoOS)がおすすめです。

ボードは自動で見つけます。複数つないでいるときは、上の欄に `COM5` や `/dev/cu.usbmodem1101` のようなポート名を入れます。くわしくは[マイコンの使い方](docs/usage.md#マイコン)へ。

## 軽量設計

Electron・大型GUIフレームワーク・常駐LSPは使いません。実行結果はコード実行中だけ更新し、Goの編集時は内蔵の構文解析（importなしの場合は型検査も）を使用します。完全なGo診断は診断欄を開くと実行し、実行時にもコンパイルとvetを行います。インストーラーはデバッグ情報を除去してビルドします。

## 主な機能

| 編集 | 実行・学習 |
| :-- | :-- |
| シンタックスハイライト・行番号 | 4言語とマイコン（Python）の実行 |
| コード補完・引数ヒント | 標準入力・コマンドライン引数 |
| 自動インデント・括弧補完 | 指定行までの実行・停止 |
| 日本語IME・コード整形 | エラーの原因・直し方・ワンクリック修正 |
| 関数のホバー説明 | 赤・黄色の波線による診断 |
| Python・Goのimport、Cのincludeの自動追加 | 言語別の下書き保存・VS Code連携 |
| ダーク・ライト・オーシャンの3テーマ | テーマと文字サイズの自動保存 |

**エラーと警告は英語原文も残します。** 自分で原因を読み取り、修正する力を身につけるための設計です。

### キーボードショートカット

画面右上の「ショートカット」で、操作別の一覧を開けます。Windows/LinuxとmacOSのキー表記は自動で切り替わります。Escまたは「閉じる」で終了します。

| 操作 | キー |
| :-- | :-- |
| カット（未選択時は現在行） | Ctrl / Cmd + X |
| 行コメントの切り替え | Ctrl / Cmd + / |
| 元に戻す | Ctrl / Cmd + Z |
| やり直す | Ctrl + Y / Ctrl・Cmd + Shift + Z |
| 実行 | Ctrl / Cmd + Shift + Enter |
| 行まで実行 | Ctrl / Cmd + Shift + Space |
| 補完 | Ctrl / Cmd + Space |
| 候補を選択・確定 | ↑ ↓ / Tab |
| 整形 | Shift + Alt + F |
| 出力文を挿入 | Ctrl / Cmd + P |

ツールバーの「カット」「コメント」ボタンでも同じ操作ができます。何も選択せずにカットすると、現在行全体をクリップボードへ移動します。コメント切り替えは現在行または選択範囲の行に対して、Pythonでは `#`、C・Java・Goでは `//` を使用します。複数行の操作も1回のUndoで戻せます。

「クリア」は確認なしで現在の言語の初期コードに戻します。直後に「戻す」または Ctrl / Cmd + Z でコードと選択範囲を復元できます。

編集履歴は言語ごとに保持されます。括弧補完、整形、貼り付け、コード補完と自動include/importも元に戻せます。最大150操作、変更差分は言語ごとに約2 MiB相当の文字データを上限とし、古い履歴から破棄します。ただし直前のクリアだけは容量上限を超えても保持し、次の編集から通常の上限を適用します。再起動・再読み込み後は下書きのみ復元され、Undo履歴は復元されません。

ブラウザや OS のショートカット設定によって一部の操作が競合する場合があります。

## 更新・削除

更新するときは、Kakisute を終了してからソースのディレクトリで `git pull` を実行し、同じインストーラーを再実行します。

| | Windows (PowerShell) | macOS / Linux |
| :-- | :-- | :-- |
| 更新 | `git pull` → `.\install.ps1` | `git pull` → `./install.sh` |
| 削除 | `.\install.ps1 -Uninstall` | `./install.sh --uninstall` |

更新・削除でも下書きと設定は保持されます。PowerShell の実行ポリシーでブロックされた場合は、インストール時と同じ `powershell -NoProfile -ExecutionPolicy Bypass -File` を使用してください。

## 詳細

- [設定・診断・制限事項](docs/usage.md)
- [開発・テスト](#開発テスト)

Kakisute はローカルで動作します。GUI は実行ファイルに内蔵されており、外部サーバーや翻訳API、LSPは不要です。ただしコードの実行はサンドボックスではありません。信頼できるコードだけを実行してください。

## 開発・テスト

```sh
go build .
go test -race ./...
go vet ./...
node --test tests/*.test.cjs
```

アイコンを編集するときは `tools/make-icon.cjs` を変更し、リポジトリ直下で `node tools/make-icon.cjs` を実行します。

### 自動補完

入力中に候補が自動表示され、Tabまたはクリックで確定します。Enterは常に改行、Escで閉じます。文字列・コメント・IME変換中・貼り付け・Undo/Redoでは自動表示しません。Ctrl / Cmd + Spaceは手動再表示用です。

Pythonとマイコンでは、変数に入れた部品や自作クラスの種類を見分けて、使える命令だけを出します。`Pin(` の中ではピン番号の説明も出ます。`for` や `while` は形ごと入り、`import` が必要な命令は確定時に自動で追加します。少しの打ち間違い（`prnit`）でも見つかります。

**英語の命令を知らなくても探せます。** ひらがな・カタカナ・漢字・ローマ字のどれでもかまいません（「ひか」「チカ」「点滅」`hikaru` → LEDを点滅）。

**次に書くものも出します（Pythonとマイコン）。**

| ここまで書くと | 出る候補の例 |
| :-- | :-- |
| `led = ` | `Pin(13, Pin.OUT)`（変数の名前から選ぶ） |
| `if ` | `btn.value() == 0`（自分の変数を使った条件） |
| `for i in ` | `range(10)`、自分のリスト |
| `led.on()` のあとで改行 | `sleep_ms(500)`、`led.off()` |
| `if` の中身のあとで改行 | `else:`（字下げも1つ戻す） |

**よくある失敗は打った時点で直します。** `if x == 1` のまま改行すると `:` を補い、`else:` の字下げを合わせ、全角で打った `（` や `ｐｒｉｎｔ` を半角にします（文字列とコメントの中は変えません）。どれも「戻す」で取り消せます。

JavaとGoでも、変数の種類に合った命令だけを説明付きで出し、`import` も自動で足します。

改行時の自動インデント：現在の字下げを引き継ぎ、Pythonのブロック開始（:）、各言語の開き括弧などの後は1段深くします。対応する閉じ括弧の直前では空行を作り、閉じ括弧を元の深さに配置します。コメント・文字列中の記号は無視します。

括弧・引用符の自動補完は文脈に応じて動作します。文字列・コメント内部では不要なペアを挿入せず、既存の閉じ記号を入力するとカーソルだけ進みます。空のペアはBackspaceでまとめて削除し、選択範囲は括弧・引用符で囲めます。

<div align="center">
  <img src="web/icon.svg" width="112" height="112" alt="Kakisute">

  # 書き捨て.app

  **書いて、試して、理解する。**

  プログラミングを初めて学ぶ人のための、軽量コードエディタ。

  ![Go](https://img.shields.io/badge/Go-1.23%2B-00ADD8?logo=go&logoColor=white)
  ![OS](https://img.shields.io/badge/OS-Windows%20%7C%20macOS%20%7C%20Linux-475569)
  ![Languages](https://img.shields.io/badge/Languages-Python%20%7C%20C%20%7C%20Java%20%7C%20Go-168b78)

  [インストール](#インストール) · [使い方](#使い方) · [機能](#主な機能) · [更新・削除](#更新削除)

</div>

---

## インストール

**Git と Go 1.23 以上**を用意してください。管理者権限は不要です。

| 実行したい言語 | 必要な処理系 |
| :-- | :-- |
| Python | [Python 3](https://www.python.org/downloads/) |
| C | GCC または Clang |
| Java | JDK 11 以上 |
| Go | [Go 1.23 以上](https://go.dev/dl/) |

使う言語の処理系だけを追加すれば大丈夫です。Kakisute 自体は Go でビルドします。

### Windows

PowerShell で実行します。

```powershell
git clone -b go-rewrite https://github.com/physics11688/Kakisute.git
cd Kakisute
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

スタートメニューの **Kakisute** から起動できます。または新しい PowerShell で `kakisute` と入力してください。

### macOS / Linux

```bash
git clone -b go-rewrite https://github.com/physics11688/Kakisute.git
cd Kakisute
./install.sh
```

`kakisute` で起動します。PATH に登録されていない場合は `~/.local/bin/kakisute` を実行してください（XDG_BIN_HOME を設定している場合はそのディレクトリ）。

> [!NOTE]
> 非公開リポジトリの場合、clone には GitHub の認証が必要です。

## 使い方

1. 起動すると既定のブラウザにエディタが開きます。
2. Python・C・Java・Go から言語を選び、コードを書きます。
3. **実行** を押します。入力が必要なときは実行結果の下にある入力欄を使います。
4. エラーや警告が出たときは、日本語解説を読んで修正します。

**終了はブラウザのタブを閉じるだけです。** 実行中のプログラムも停止します。再読み込みのために約5秒の猶予を設けており、別のKakisuteタブが開いている間は終了しません。Windowsのインストール版はターミナルを表示しません。macOS / Linuxは起動後に端末へ制御を戻します。

## 軽量設計

Electron・大型GUIフレームワーク・常駐LSPは使いません。実行結果はコード実行中だけ更新し、Goの編集時は内蔵の構文解析（importなしの場合は型検査も）を使用します。完全なGo診断は診断欄を開くと実行し、実行時にもコンパイルとvetを行います。インストーラーはデバッグ情報を除去してビルドします。

## 主な機能

| 編集 | 実行・学習 |
| :-- | :-- |
| シンタックスハイライト・行番号 | 4言語のコンパイル・実行 |
| コード補完・引数ヒント | 標準入力・コマンドライン引数 |
| 自動インデント・括弧補完 | 指定行までの実行・停止 |
| 日本語IME・コード整形 | エラー・警告の日本語解説 |
| 関数のホバー説明 | 赤・黄色の波線による診断 |
| Cのinclude・Goのimport補完 | 言語別の下書き保存・VS Code連携 |
| ダーク・ライト・オーシャンの3テーマ | テーマと文字サイズの自動保存 |

**エラーと警告は英語原文も残します。** 自分で原因を読み取り、修正する力を身につけるための設計です。

### キーボードショートカット

| 操作 | キー |
| :-- | :-- |
| 実行 | Ctrl / Cmd + Shift + Enter |
| 行まで実行 | Ctrl / Cmd + Shift + Space |
| 補完 | Ctrl / Cmd + Space |
| 候補を選択・確定 | ↑ ↓ / Tab / Enter |
| 整形 | Shift + Alt + F |
| 出力文を挿入 | Ctrl / Cmd + P |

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

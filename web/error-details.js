"use strict";
// What happened, likely causes in the actual line, and how to fix it.
// Local rules only; the original message is always shown as well.
(function(root){
// [pattern, what happened, steps, correct example]. UnoPython's messages first.
const board=[
 [/^matrix can show only/,"基板のLEDに出せない文字があります。",["英数字と半角の記号だけを使う（日本語は出せない）","絵で出したいときは「🎨 絵を描く」で作る"],"matrix.show(\"HELLO\")"],
 [/^matrix image needs/,"絵のデータの長さか文字が正しくありません。",["「🎨 絵を描く」を押して作り直す"],"matrix.image(\"000 330 7f8 7f8 3f0 1e0 0c0 000\")"],
 [/^invalid matrix arguments/,"LEDの場所か、渡した値が正しくありません。",["x は0〜11、y は0〜7（左上が 0, 0）","show の速さは10〜2000ミリ秒"],"matrix.pixel(0, 0, 1)"],
 [/^music note must/,"音符の書き方が正しくありません。",["大文字の C D E F G A B（ドレミファソラシ）で書き、半角スペースで区切る","高さは C4、半音上は C#4、長さは C4:2（2拍）、休みは R"],"music.play(8, \"C4 E4 G4:2 R C5\")"],
 [/^invalid music arguments/,"音を鳴らす命令の値が正しくありません。",["tone はピン、高さ（31〜20000）、ミリ秒の順に書く","play はピン、音符の文字列、速さ（20〜600）の順に書く"],"music.tone(8, 440, 500)"],
 [/^colour needs/,"色の書き方が正しくありません。",["赤、緑、青の順に、0〜255の整数を3個書く"],"strip[0] = (255, 0, 0)"],
 [/^sensor did not answer/,"温度・湿度センサーから正しい返事がありません。",["電源、GND、信号線の配線と、ピン番号を確認する","続けて読むときは2秒以上あける","青いセンサーは dht11、白いセンサーは dht22 を使う","ときどき失敗するときは、try / except でもう一度読む"],"data = sensor.dht11(2)\nprint(data[0])"],
 [/^distance needs/,"trig と echo に同じピンを使っています。",["センサーの Trig と Echo を別々のピンにつなぐ"],"print(sensor.distance(7, 8))"],
 [/^clock is not set/,"時計がまだ合っていません。",["Wi-Fiにつないでから time.sync() を1回呼ぶ"],"time.sync()\nprint(time.localtime())"],
 [/^connect Wi-Fi before time/,"時計を合わせるには、先にWi-Fiが必要です。",["Wi-Fiにつないでから time.sync() を呼ぶ","Bluetoothを使っているときは、先に active(False) にする"],"wifi.connect()\ntime.sync()"],
 [/^time server did not answer/,"時刻を教えるサーバーから返事がありません。",["Wi-Fiがインターネットにつながっているか確認する","少し待ってからもう一度実行する","学校などでは、時刻合わせの通信が止められていることがある"]],
 [/^(?:LED matrix|NeoPixel|sound|distance sensor) unavailable$/,"この部品を使えません。",["UNO R4 WiFi に書き込んだUnoOSで実行する","ボードを一度抜いて挿し直し、もう一度実行する"]],
 [/^pin is in use by IRQ$/,"そのピンは irq（変化したときの呼び出し）が使っています。",["別のピンを使う"]],
 [/^BLE|BLE before|invalid BLE|^disconnect Wi-Fi before/,"Bluetoothの使い方か、順番が正しくありません。",["Wi-Fiを使っているときは、先に切る","active(True)、advertise(名前) の順に呼び、相手がつながってから送る","名前は英数字12文字まで、送るデータは20バイトまで"]],
 [/^I2C |I2C address|^invalid bus rate$|^bus initialization|^only bus 0/,"I2Cなどの部品と通信できませんでした。",["SDA は A4、SCL は A5 につなぎ、電源とGNDも確認する","scan() で部品の番号が見つかるか確かめる","番号は0だけ使える。1回に送れるのは32バイトまで"],"bus = I2C(0)\nprint(bus.scan())"],
 [/^SPI |^UART |^transfer limit|^read size|^read failed$|^expected one bytes|^invalid peripheral|^scan expects/,"部品との通信の書き方が正しくないか、通信できませんでした。",["送るデータは b\"...\" の形で書く","1回に読み書きできるのは512バイトまで","配線を確認する"]],
 [/^Servo (?!is)|^Servo\(|^invalid Servo|^maximum 4 active servos/,"サーボの使い方が正しくありません。",["ピンは2〜13、角度は0〜180にする","同時に使えるのは4個まで。使い終わったら detach() を呼ぶ"],"servo = Servo(9)\nservo.write(90)"],
 [/^Servo is detached$/,"detach() で止めたサーボを動かそうとしています。",["もう一度 Servo(ピン番号) で作り直す"],"servo = Servo(9)"],
 [/^irq\(|^IRQ /,"irq の使い方が正しくありません。",["使えるピンは2と3だけ","引数が1個の関数と、きっかけ（Pin.IRQ_FALLING など）を渡す"],"button.irq(pressed, Pin.IRQ_FALLING)"],
 [/^unknown name$/,"まだ値が入っていない名前か、つづりの違う名前を使っています。",["名前のつづりと大文字・小文字を確認する","使う行より前で値を入れる","Pin や sleep_ms などは先に import する"],"count = 0\nprint(count)"],
 [/^unknown module$/,"Arduinoにはないモジュールを import しています。",["使えるのは machine、time、math、network、webserver、requests、socket、bluetooth、matrix、music、neopixel、sensor","random や os など、パソコン用のモジュールは使えない"],"import time"],
 [/^unknown (?:object |collection )?attribute$|^expected attribute$/,"ドットの後の名前が違うか、その部品にはない命令です。",["ドットまで打ち直し、出てくる候補から選ぶ","変数に思った部品が入っているか確認する"],"led = Pin(13, Pin.OUT)\nled.on()"],
 [/^only single module import supported$|^unexpected import syntax$|^expected (?:module name|imported name|import alias|from module import name)$/,"import の書き方が正しくないか、Arduinoでは使えない書き方です。",["import は1行に1つずつ書く","from の後にモジュール名、import の後に使う名前を書く"],"from machine import Pin, ADC\nimport time"],
 [/^expected : in dictionary/,"辞書のキーと値の間に、コロン（:）がありません。",["「キー: 値」の形で書く"],"d = {\"a\": 1, \"b\": 2}"],
 [/^expected (?::|\):? after range|: after class|: after except|\): after range|try: and indented block)$/,"行の最後のコロン（:）か、その前の括弧が足りません。",["if、for、while、def、class、else の行は、最後に : を付ける","全角の「：」になっていないか確認する"],"for i in range(3):\n    print(i)"],
 [/^expected indented (?:block|class body|exception block)$/,"コロン（:）の次の行に、字下げした文がありません。",["次の行の先頭に半角スペースを4個入れる","まだ中身がないときは pass と書く"],"if x > 0:\n    print(x)"],
 [/^unexpected (?:class )?indentation$/,"行の先頭の空白の数が、前後の行と合っていません。",["同じまとまりの行は、先頭の空白を同じ数にする","if や for の中でない行は、空白なしで始める"],"x = 1\ny = 2"],
 [/^use spaces for indentation$/,"行の先頭にタブが使われています。",["タブを消して半角スペース4個にする","「整形」ボタンでも直せる"]],
 [/^expected \)$|^expected , or \)$/,"丸括弧 ( ) が閉じていないか、値の間のカンマ（,）が足りません。",["( と ) の数を数える","値と値の間に , を入れる"],"print(\"温度\", 25)"],
 [/^expected \]$|^expected , or \]$/,"角括弧 [ ] が閉じていないか、値の間のカンマ（,）が足りません。",["[ と ] の数を数える","値と値の間に , を入れる"],"a = [1, 2, 3]"],
 [/^expected , or \}$/,"波括弧 { } が閉じていないか、カンマ（,）が足りません。",["{ と } の数を数える","「キー: 値」の間に , を入れる"],"d = {\"a\": 1, \"b\": 2}"],
 [/^expected =$/,"代入の = が見つかりません。",["名前 = 値 の形で書く"],"x = 10"],
 [/^expected (?:expression|number|numeric operands|pin number|one argument)$/,"値や式があるはずの場所に、別のものが書かれています。",["= や + の右側に値があるか確認する","文字列と数値を混ぜて計算していないか確認する","全角の数字や記号が混ざっていないか確認する"],"x = 5 + 3"],
 [/^unterminated literal$/,"文字列の引用符（\" や '）が閉じていません。",["始まりと同じ引用符で閉じる","全角の ” になっていないか確認する"],"print(\"こんにちは\")"],
 [/escape$/,"文字列の中の \\ の後が正しくありません。",["\\ そのものを書くときは \\\\ と2つ重ねる","使えるのは \\n（改行）、\\t、\\\\、\\\"、\\' など"],"print(\"1行目\\n2行目\")"],
 [/^unexpected text after /,"1つの文が終わった後に、余分な文字があります。Arduinoでは使えない書き方のこともあります。",["1行に1つの文だけを書く","記号の抜けや、余分な文字がないか確認する","f文字列や print の end= は使えない。カンマで並べて表示する"],"print(\"温度\", t)"],
 [/^expected for name in iterable:$|^for expects an iterable$|^(?:comprehension expects iterable|expected for name in comprehension|expected comprehension closing bracket)$/,"for の書き方か、くり返す対象が正しくありません。",["for 名前 in 対象: の形で書く","対象は range(…)、リスト、文字列、辞書のどれか"],"for x in [10, 20, 30]:\n    print(x)"],
 [/^range expects|^range step/,"range に渡す値が正しくありません。",["整数を1〜3個渡す（小数は int() で整数にする）","3つ目の値（増える幅）は0にできない"],"for i in range(0, 10, 2):\n    print(i)"],
 [/^loop control outside loop$|^break\/continue\/return outside/,"break や continue を、くり返しの外で使っています。",["for や while の中に書く","字下げが浅くなっていないか確認する"],"while True:\n    break"],
 [/^return outside function$/,"return を関数の外で使っています。",["def の中に字下げして書く"],"def add(a, b):\n    return a + b"],
 [/^wrong number of function arguments$/,"関数に渡した値の数が、def で決めた数と違います。",["def の行の括弧の中にある名前の数を数える","呼び出す側も同じ数にそろえる"],"def add(a, b):\n    return a + b\nprint(add(1, 2))"],
 [/^invalid function declaration$|^expected up to 4 parameter names$|^duplicate parameter$/,"def の行の書き方が正しくありません。",["def 名前(引数): の形で書く","引数は4個まで。同じ名前は使えない"],"def blink(times):\n    print(times)"],
 [/^only top-level (?:def|class) supported$/,"関数やクラスの中、if の中などで def や class を使っています。",["def と class は字下げなしの場所に書く"],"def hello():\n    print(\"hi\")\nhello()"],
 [/^function (?:is only valid|aliases)|^class\/instance is only valid|^method requires an instance|^attribute assignment requires/,"前に実行したプログラムの関数や部品を使おうとしたか、関数を別の名前に入れようとしています。",["関数やクラスの定義も含めて、プログラム全体を実行し直す"]],
 [/^object is not callable$/,"関数ではないものに ( ) を付けて呼び出しています。",["関数と同じ名前の変数を作っていないか確認する","掛け算の * を忘れていないか確認する"],"x = 2 * (3 + 4)"],
 [/^invalid arguments or unsupported call$|^invalid constructor arguments$|^maximum 6 arguments$|^method accepts at most|^invalid collection method arguments$|^invalid pop arguments$|^unsupported collection constructor|^encode\/decode accepts|^str expects|^len expects|^sum expects|^min\/max|^invalid webserver arguments$|^get\(url\)/,"命令に渡した値の数か種類が合っていません。",["命令の名前にマウスを重ね、渡す値の説明を見る","print は6個まで。名前=値 の形では渡せない"],"print(len([1, 2, 3]))"],
 [/^math (?:function|domain)/,"計算できない値を数学の関数に渡しています。",["数値を1つだけ渡す","sqrt にマイナスの値を渡していないか確認する"],"import math\nprint(math.sqrt(9))"],
 [/^division by zero$/,"0で割ろうとしています。",["割る数が0になる場合がないか確認する","割る前に if で確かめる"],"if n != 0:\n    print(10 / n)"],
 [/^invalid numeric string$|^numeric string out of range$/,"数字ではない文字列を数値に変えようとしています。",["int() や float() に渡す文字列を print して確かめる","空の文字列や単位（cm など）が混ざっていないか確認する"],"print(int(\"25\") + 1)"],
 [/overflow$|out of range$|^nonfinite float$|^invalid exponent$|^leading zero in decimal integer$/,"数値が大きすぎるか、数値の書き方が正しくありません。",["計算の途中の値が大きくなりすぎていないか確認する","07 のように先頭に0を付けず、7 と書く"]],
 [/^list index out of range$|^index out of range or not indexable$|^index must be integer$/,"リストなどにない番号を指定したか、番号で取り出せないものに [ ] を使っています。",["番号は0から始まる。3個なら 0、1、2","len() で個数を確かめる","番号は整数にする"],"a = [10, 20, 30]\nprint(a[0])"],
 [/^slice /,"[開始:終了] の使い方が正しくありません。",["番号は整数にする","使えるのはリスト、文字列、bytes だけ"],"print(\"Arduino\"[0:3])"],
 [/^dictionary key not found$/,"辞書にないキーを取り出そうとしています。",["キーのつづりを確認する","ないかもしれないときは get を使う"],"d = {\"a\": 1}\nprint(d.get(\"b\", 0))"],
 [/^dictionary changed size|^unhashable dictionary key$/,"辞書の使い方が正しくありません。",["for で回している間に、辞書の項目を増やしたり消したりしない","キーには文字列や数値を使う"]],
 [/^incomparable operands$|^collection comparison|^membership requires|^bytes membership/,"比べられない種類の値を比べています。",["数値と文字列を比べていないか確認する","必要なら int() や str() で種類をそろえる"],"if int(text) > 10:\n    print(\"大きい\")"],
 [/^cannot assign to constant$|^object does not support item assignment$/,"変えられないものに値を入れようとしています。",["True や None、文字列の一部には代入できない","別の変数を作って使う"]],
 [/class|^__init__|^method requires self|^single base/,"クラスの書き方が正しくないか、Arduinoで使える範囲を超えています。",["メソッドの最初の引数は self にする","クラスの中に書けるのは def と pass だけ","クラスは3個まで"],"class Lamp:\n    def __init__(self, pin):\n        self.led = Pin(pin, Pin.OUT)\n    def on(self):\n        self.led.on()"],
 [/except|finally|^raise |^invalid try/,"try / except の書き方が正しくありません。",["try: の後に except: か finally: を書く","raise はエラー名と説明の文字列で書く"],"try:\n    x = int(text)\nexcept ValueError:\n    print(\"数字ではありません\")"],
 [/^maximum (?:96|500) nonempty lines$|^maximum 255 physical lines$|^source too large$|^line too long|^literal too long$|^Paste rejected/,"プログラムがArduinoに入る大きさを超えています。",["中身のある行は500行、全体は16,383バイト、1行は191バイトまで（日本語は1文字3バイト）","同じ処理のくり返しは関数か for にまとめる","長い日本語の文字列を短くする"]],
 [/^not enough memory for this nesting$|nesting limit$|call depth limit$/,"関数やくり返しの入れ子が深く、メモリが足りません。",["関数から関数を呼ぶ段数を減らす","長い式を、変数を使って2行に分ける","関数が自分自身を呼んでいないか確認する"]],
 [/^variable table full$|pool full|^function table full$|^string too long$|^bytes limit|^slice too large$/,"変数・文字列・リストなどを入れる場所がいっぱいです。",["使っていない変数やリストを減らす","リストに追加し続けていないか確認する","もう一度「実行」する。直らなければリセットボタンを押す"]],
 [/^pin must be 0/,"ないピン番号を指定しています。",["D0〜D13は 0〜13、A0〜A5は 14〜19 と書く"],"led = Pin(13, Pin.OUT)"],
 [/^not a PWM pin$/,"明るさや速さを変えられないピンです。",["3、5、6、9、10、11 のどれかを使う（基板に ~ の印がある）","配線も同じ番号へ差し替える"],"led = PWM(9)"],
 [/^pin is in use by Servo$/,"そのピンはサーボが使っています。",["別のピンを使うか、先に detach() でサーボを止める"]],
 [/^ADC requires|^DAC requires|^invalid DAC value$/,"アナログのピン番号か値が正しくありません。",["ADC は 14〜19（A0〜A5）、DAC は 14（A0）だけ","DAC の write は 0〜4095、write_u16 は 0〜65535"],"sensor = ADC(14)\nprint(sensor.read_u16())"],
 [/^invalid Pin mode$|^only Pin\.PULL_UP/,"Pin の設定が正しくありません。",["2番目は Pin.OUT か Pin.IN","PULL_UP は Pin.IN と一緒に使う"],"button = Pin(2, Pin.IN, Pin.PULL_UP)"],
 [/^invalid sleep duration$|^invalid ticks/,"待ち時間の値が正しくありません。",["0以上の数値を渡す","sleep は秒、sleep_ms はミリ秒"],"sleep_ms(500)"],
 [/^KeyboardInterrupt$/,"停止の操作でプログラムを止めました。",["間違いではないので、直す必要はない"]],
 [/^Wi-Fi connection failed$|^invalid Wi-Fi credentials$|^connect requires active STA_IF$/,"Wi-Fiにつながりませんでした。",["Wi-Fiの名前とパスワードを、大文字・小文字まで確認する","先に active(True) を実行する","5GHz専用のWi-Fiにはつながらない。2.4GHzを使う","Arduinoをルーターに近づける"],"wifi = network.WLAN(network.STA_IF)\nwifi.active(True)\nwifi.connect(\"名前\", \"パスワード\")"],
 [/^no saved Wi-Fi settings$/,"ボードにWi-Fiがまだ登録されていません。",["「書き込み・Wi-Fi」を押して、Wi-Fiの名前とパスワードを登録する","または connect(\"名前\", \"パスワード\") と書く"],"wifi = network.WLAN(network.STA_IF)\nwifi.active(True)\nwifi.connect()"],
 [/^AP needs|^start_ap requires|^Wi-Fi AP start failed$/,"アクセスポイントを始められませんでした。",["先に active(True) を実行する","名前は英数字、パスワードは英数字8文字以上にする"],"ap = network.WLAN(network.AP_IF)\nap.active(True)\nap.start_ap(\"MyArduino\", \"password123\")"],
 [/^connect Wi-Fi or start AP first$|^disable BLE before|^cannot reconfigure Wi-Fi/,"無線を使う順番が正しくありません。",["通信の前に Wi-Fi をつなぐ","Bluetooth と Wi-Fi は同時に使えない。先に ble.active(False)"]],
 [/^expected http|HTTP|^truncated|^get\(/i,"Webとの通信がうまくいきませんでした。",["URL が http:// か https:// で始まっているか確認する","同じURLをパソコンのブラウザで開けるか試す","Wi-Fiにつながっているか確認する"],"r = requests.get(\"http://example.com/\")\nprint(r.status_code)\nr.close()"],
 [/web|^register a route|^route\(|^Server\(port\)/,"Webページを公開する設定が正しくありません。",["Server を作り、route で登録してから run を呼ぶ","route には引数のない関数を渡す（6個まで）"],"app = Server(80)\ndef home():\n    return \"<h1>Hello</h1>\"\napp.route(\"/\", home)\napp.run()"],
 [/socket|^TCP|^UDP|UDP|^accept failed$|^bind requires|^invalid remote address$|\(host, port\)|^expected bytes or str$/,"通信がうまくいきませんでした。",["相手のIPアドレスとポート番号を確認する","使い終わったら close() する（同時に4個まで）","同じWi-Fiにつながっているか確認する"]],
 [/^NUL |^Expected bytes/i,"文字列にできないデータです。",["bytes のまま使う"]]
];
// Kakisute's own messages about the connection.
const connection=[
 [/UNO R4 WiFi が見つかりません|が見つかりません。USBの接続/,"パソコンがArduinoを見つけられません。",["USBケーブルを挿し直す。充電専用のケーブルでは通信できない","別のUSB端子に挿す。ハブは使わず直接つなぐ","基板が UNO R4 WiFi か確認する","それでもだめなら、基板のリセットボタンを素早く2回押してから試す"]],
 [/ボードが複数/,"Arduinoが2台以上つながっています。",["使わない方を抜く","または、上の「ポート」欄に使う方の名前を入れる"]],
 [/使用中です|開く権限/,"ほかのアプリがArduinoと通信しています。",["Arduino IDE のシリアルモニタを閉じる","ほかの Kakisute の画面で実行中なら停止する","直らなければUSBケーブルを挿し直す"]],
 [/切れました/,"実行の途中でArduinoとの通信が切れました。",["USBケーブルがゆるんでいないか確認する","モーターやサーボを動かした瞬間に切れるなら、電源不足の可能性が高い。モーターには別の電源を使い、GNDどうしをつなぐ","配線のショート（5V と GND が直接つながっている）がないか確認する"]],
 [/単体版です|古いか、対応していない|書き込まれているか確認|応答がありません/,"ArduinoにUnoPythonが入っていないか、動いていません。",["基板のリセットボタンを1回押し、3秒待ってからもう一度実行する","UnoPython、またはUnoOSとの統合版を書き込む","直前に別のスケッチを書き込んでいたら、UnoPythonは消えているので書き直す"]],
 [/Pythonの画面になりません|Pythonを開始できません/,"Arduinoが別の作業をしている途中です。",["シリアル画面でエディタを開いていたら、保存して閉じる","リセットボタンを1回押す（保存していない内容は消える）"]],
 [/保存できませんでした/,"Arduinoの中に保存できませんでした。",["実行結果に出ている理由を確認する","初めて使う基板では、UnoOSの画面で format YES を実行する（中のファイルは消える）","いらないファイルを消して空きを作る"]]
];
// MicroPython on Pico and ESP32 shortens Python's own messages.
const micro=[
 [/name '.*' isn't defined/,"使っている名前が見つかりません。",["名前のつづりと大文字・小文字を確認する","使う行より前で値を入れるか import する","文字として使うなら \" で囲む"],"count = 0\nprint(count)"],
 [/no module named|can't import name/,"import しようとしたものが、ボードの中にありません。",["モジュール名のつづりを確認する","パソコン用のモジュール（numpy など）は使えない","自分で作った .py は、UnoOSの /home に保存しておく"]],
 [/local variable referenced before assignment/,"関数の外にある変数を、関数の中で変えようとしています。",["関数の最初に global 変数名 を書く"],"count = 0\ndef add():\n    global count\n    count += 1"],
 [/memory allocation failed|MemoryError/,"ボードのメモリーが足りません。",["大きなリストや長い文字列を減らす","使い終わったら del で消し、gc.collect() を呼ぶ","データは少しずつ読み書きする"]],
 [/can't create thread|core1 in use/,"スレッドをこれ以上増やせません。",["Picoで増やせるスレッドは1つだけ","たくさん同時に動かすなら asyncio を使う"],"asyncio.run(main())"],
 [/maximum recursion depth/,"関数が自分を呼び続けています。",["呼ぶのをやめる条件があるか確認する"]],
 [/unsupported types? for|can't convert '.*' object to str|can't convert \w+ to /,"種類の違う値を一緒に計算しようとしています。",["数を文字とつなぐときは str() で変えるか、f文字列を使う","計算したいときは int() か float() で数に変える"],"print(f\"値は {x} です\")"],
 [/object has no attribute/,"その部品や値には、書いた名前の命令がありません。",["ドットの後のつづりを確認する","変数に入っている値を print で確かめる"]],
 [/object isn't callable/,"命令ではないものに ( ) を付けて呼んでいます。",["同じ名前の変数で、命令を上書きしていないか確認する","名前のつづりを確認する"]],
 [/object isn't iterable|object isn't subscriptable|object not iterable/,"くり返しや [ ] が使えない値です。",["値が None や数になっていないか print で確かめる","関数に return を書き忘れていないか確認する"]],
 [/takes \d+ positional|function takes|function missing|unexpected keyword|extra (?:positional|keyword)|argument (?:num|missing|should)/,"命令に渡す値の数か名前が違います。",["かっこの中の値の数を確認する","命令の名前にマウスを重ねて、使い方を見る"]],
 [/invalid syntax for/,"数字ではない文字列を数に変えようとしています。",["int() や float() に渡す文字列を print して確かめる","小数の文字列は float() で変える"],"x = float(\"3.5\")"],
 [/has no len\(\)/,"長さのない値に len() を使っています。",["len() は文字列やリストに使う"],"len([1, 2, 3])"],
 [/support item (?:assignment|deletion)/,"中身を変えられない値を変えようとしています。",["( ) のタプルや文字列は変えられない。変えたいときは [ ] のリストを使う"],"x = [1, 2, 3]\nx[0] = 5"],
 [/invalid syntax/,"Pythonの文法に合わないところがあります。",["かっこや引用符が閉じているか確認する","行の最後の : や、全角の記号を確認する","1つ前の行も見る"]],
 [/unindent doesn't match|unexpected indent|IndentationError/,"行の始まりの空白の数がそろっていません。",["同じまとまりの行は、空白を同じ数にする","「整形」ボタンを試す"]],
 [/invalid pin|Pin\(\d+\) doesn't|can only be input|expecting a pin/,"そのピンは使えないか、その使い方ができません。",["ピン番号を確認する。補完に出る番号が使える","ESP32の34〜39は入力だけ","アナログ入力は決まったピンだけ"]],
 [/ENOENT/,"ファイルが見つかりません。",["ファイル名のつづりを確認する","保存した場所を確認する。/home/ から書くと確実"]],
 [/ENOSPC|OSError: 28$/,"ボードの保存領域がいっぱいです。",["いらないファイルを消す"]],
 [/no registered Wi-Fi/,"Wi-Fiがまだボードに登録されていません。",["「書き込み・Wi-Fi」でWi-Fiの名前とパスワードを登録する","または wifi.connect(名前, パスワード) と書く"]],
 [/Wi-Fi connection failed|Wifi Internal/,"Wi-Fiにつながりませんでした。",["名前とパスワードを確認する","5GHzだけのWi-Fiには使えない。2.4GHzにつなぐ","ルーターに近づける"]],
 [/ECONN|EHOSTUNREACH|ETIMEDOUT|-202|EINPROGRESS/,"通信の相手から返事がありません。",["Wi-Fiにつながっているか確認する","アドレスのつづりを確認する","時間をおいて試す"]],
 [/EADDRINUSE/,"同じ番号のサーバーがまだ動いています。",["ボードのリセットボタンを押してから、もう一度実行する"]],
 [/sensor did not answer/,"センサーから返事がありません。",["電源、GND、信号線の配線を確認する","ピン番号が配線と同じか確認する"]],
 [/^music note|music note must/,"音符の書き方が正しくありません。",["C4、F#5、Bb3:2、休みは R のように書く"],"music.play(8, \"C4 D4 E4:2\")"],
 [/KeyboardInterrupt/,"プログラムを途中で止めました。",[]]
];
let micropython=false;
const linking=[
 [/BOOTSEL|RPI-RP2/,"Picoが書き込みモードになっていません。",["USBケーブルを抜く","Picoの BOOTSEL ボタンを押したまま、USBケーブルを挿す","RPI-RP2 というドライブが出たら、ボタンを離して「書き込む」を押す"]],
 [/BOOTボタン|書き込みモードにできません/,"ESP32が書き込みモードになっていません。",["BOOT ボタンを押したまま、RST（EN）ボタンを1回押して離す","BOOT を離して「書き込む」を押す","ほかのアプリがポートを使っていたら閉じる"]],
 [/「ボード」を選び直して/,"画面で選んだボードと、つないだボードが違います。",["上の「ボード」で、つないでいる基板の名前を選ぶ"]],
 [/書き込まれているか確認|応答がありません/,"ボードにUnoOSが入っていないか、動いていません。",["基板のリセットボタンを押し、3秒待ってからもう一度実行する","初めて使うボードなら「書き込み・Wi-Fi」で書き込む"]],
 [/が見つかりません。(?:USB|つない)/,"パソコンがボードを見つけられません。",["USBケーブルを挿し直す。充電専用のケーブルでは通信できない","上の「ボード」が、つないでいる基板と同じか確認する","ESP32で見つからないときは、基板のUSBチップ（CP2102 や CH340）のドライバーを入れる","別のUSB端子に直接つなぐ"]]
];
// The most frequent mistakes in the languages that run on the PC.
const general=[
 [/name '.*' is not defined|未定義の名前/,"",["名前のつづりと大文字・小文字を確認する","使う行より前で値を入れる","文字として使うなら \" で囲む"],"count = 0\nprint(count)"],
 [/was never closed|EOF in multi-line|unexpected EOF/,"",["指摘された行から、開いた括弧と閉じた括弧の数を数える"],"print(\"合計\", (1 + 2) * 3)"],
 [/unterminated (?:triple-quoted )?string|EOL while scanning/,"",["文字列の最後に、始まりと同じ引用符を付ける"],"print(\"こんにちは\")"],
 [/expected ':'/,"",["行の最後に半角の : を付ける"],"if x > 0:\n    print(x)"],
 [/expected an indented block/,"",["次の行の先頭に半角スペースを4個入れる"],"for i in range(3):\n    print(i)"],
 [/unexpected indent|unindent does not match|TabError|IndentationError/,"",["同じまとまりの行は、先頭の空白を同じ数にする","「整形」ボタンを試す"]],
 [/can only concatenate str|unsupported operand type.*'str'|must be str, not/,"",["数値を文字列とつなぐときは str() で変える","計算したいときは int() か float() で数値に変える","input() の結果は文字列なので注意する"],"age = int(input())\nprint(\"来年は\" + str(age + 1))"],
 [/invalid literal for int|could not convert string to float/,"",["入力に空白や文字、小数点が混ざっていないか確認する","小数なら float() を使う"],"x = float(\"3.5\")"],
 [/index out of range|IndexOutOfBounds/i,"",["番号は0から始まる。3個なら最後は2","ループの終わりの値を1つ減らす必要がないか確認する"]],
 [/KeyError/,"",["キーのつづりを確認する","ないかもしれないときは get を使う"],"d.get(\"name\", \"なし\")"],
 [/No module named|ModuleNotFoundError/,"",["モジュール名のつづりを確認する","標準でないものは、ターミナルで pip install 名前 を実行する"]],
 [/has no attribute/,"",["ドットの後のつづりを確認する","変数に None や別の種類の値が入っていないか print で確かめる"]],
 [/division by zero|divide by zero|\/ by zero/i,"",["割る前に、割る数が0でないか if で確かめる"]],
 [/missing \d+ required positional|takes \d+ positional|too (?:few|many) arguments/,"",["関数を作った行の括弧と、呼び出した行の括弧で、値の数をそろえる"]],
 [/expected ['‘’"];|';' expected|expected ';'/,"",["指摘された行か、1つ前の行の最後に ; を付ける"],"int x = 5;"],
 [/undeclared|cannot find symbol|^undefined: /,"",["名前のつづりと大文字・小文字を確認する","使う前に宣言する","宣言した { } の外で使っていないか確認する"],"int count = 0;"],
 [/implicit declaration of function|call to undeclared function/,"",["関数名のつづりを確認する","printf なら #include <stdio.h> のように、必要なヘッダを先頭に書く"]],
 [/format (?:specifies|'%)|format .* expects/,"",["int は %d、double は %f、文字列は %s を使う","scanf では変数の前に & を付ける（文字列を除く）"],"printf(\"%d %f\\n\", n, x);"],
 [/incompatible types|incompatible pointer|possible lossy conversion|mismatched types|cannot use .* as/,"",["代入する側と、される側の型をそろえる","必要なら型を変換する（例: (int)x、int(x)）"]],
 [/declared and not used/,"",["使わない変数の宣言を消すか、どこかで使う"]],
 [/imported and not used/,"",["使わない import の行を消す"]],
 [/uninitialized|might not have been initialized/,"",["宣言するときに最初の値を入れる"],"int sum = 0;"],
 [/segmentation fault|access violation|0xc0000005|signal: segmentation/i,"",["配列の範囲を超えていないか確認する","scanf の & を忘れていないか確認する","ポインタに値を入れてから使う"]],
 [/NullPointerException|nil pointer/,"",["new などで値を入れる前に使っていないか確認する"]],
 [/RecursionError|StackOverflowError/,"",["関数が自分を呼ぶのをやめる条件があるか確認する"]],
 [/EOFError|NoSuchElementException/,"",["実行してから、下の入力欄に値を入れて「送信」を押す"]],
 [/cannot find|executable file not found/,"",["使う言語の開発環境をインストールする","インストール後に Kakisute を起動し直す"]]
];
const school=typeof module!=="undefined"&&module.exports?require("./error-school.js"):root.KakisuteErrorSchool;
// UnoPython's messages are short; matching them elsewhere would mislead.
function find(message,lang=""){
 const own=school.find(message,lang);if(own)return own;
 for(const list of lang==="uno"?[...(micropython?[linking,micro,connection]:[board,connection]),null,general]:[general]){
  // While typing, the board tab is checked by the PC's Python.
  if(!list){const d=school.find(message,"py");if(d)return d;continue}
  for(const row of list)if(row[0].test(message))return {what:row[1],steps:row[2],good:row[3]||""};
 }
 return null;
}
// Mistakes that can be seen in the line itself, whatever the message says.
function lineCauses(lang,text,masked){
 const found=[],add=(why,to)=>found.push({why,to});
 const wide=masked.match(/[\uff01-\uff5e\u3000\u201c\u201d\u2018\u2019]/);
 if(wide){const half=wide[0]==="\u3000"?" ":/[\u201c\u201d]/.test(wide[0])?'"':/[\u2018\u2019]/.test(wide[0])?"'":String.fromCharCode(wide[0].charCodeAt(0)-0xfee0);add("全角の「"+(wide[0]==="\u3000"?"空白":wide[0])+"」が入っています。半角にしましょう。",[...masked.matchAll(/[\uff01-\uff5e\u3000\u201c\u201d\u2018\u2019]/g)].length>1?{narrow:masked}:{from:wide[0],to:half})}
 if((lang==="java"||lang==="go")){const k=masked.match(/^\s*(?:(?:int|double|String|boolean|char|long|float)\s+|var\s+)(class|new|for|if|else|while|int|double|char|this|static|return|switch|case|func|type|range|package|import|map)\b\s*(?==|;)/)||lang==="go"&&masked.match(/^\s*(func|type|range|package|import|map|for|if|else|switch|case|var)\s*:=/);if(k)add("「"+k[1]+"」は決まった意味の言葉なので、変数の名前にできません。",{word:k[1],to:"my"+k[1][0].toUpperCase()+k[1].slice(1)})}
 if(lang!=="py"&&lang!=="uno")return found;
 const head=masked.trim();
 if(/^(?:if|elif|else|for|while|def|class|try|except|finally)\b(?!\s*=)/.test(head)&&!/:\s*(?:\S.*)?$/.test(head.replace(/\[[^\]]*\]|\{[^}]*\}/g,"")))add("行の最後にコロン（:）がありません。",{append:":"});
 if(/^(?:if|elif|while)\b[^=!<>]*[^=!<>:]=[^=<>]/.test(head))add("比べるときは = ではなく == を使います。= は値を入れる記号です。");
 if(/=[<>]/.test(head))add("「"+head.match(/=[<>]/)[0]+"」は順番が逆です。"+head.match(/=([<>])/)[1]+"= と書きます。",{from:head.match(/=[<>]/)[0],to:head.match(/=([<>])/)[1]+"="});
 if(/^else\s+if\b/.test(head))add("Pythonでは else if を elif と書きます。",{from:"else if",to:"elif"});
 if(/\+\+|--\s*$/.test(head))add("Pythonに ++ や -- はありません。x += 1 と書きます。");
 for(const [bad,good] of [["&&","and"],["||","or"]])if(head.includes(bad))add("Pythonでは "+bad+" の代わりに "+good+" を使います。",{from:bad,to:good});
 for(const [bad,good] of [["true","True"],["false","False"],["null","None"]])if(new RegExp("(?<![\\w.])"+bad+"\\b").test(head))add("Pythonでは "+good+" と書きます。",{word:bad,to:good});
 for(const [open,close] of ["()","[]","{}"]){
  const a=head.split(open).length,b=head.split(close).length;
  if(a!==b&&lang==="uno")add((a>b?close:open)+" が足りません（"+open+" が"+(a-1)+"個、"+close+" が"+(b-1)+"個）。");
 }
 if(lang==="uno"&&!micropython){
  if(/(?:^|[^\w])[fF]["']/.test(text)&&/(?:^|[^\w])[fF]\s/.test(masked+" "))add("Arduinoでは f文字列（f\"…\"）は使えません。print(\"値\", x) のようにカンマで並べます。");
  if(/\w\s*\([^()]*\b\w+\s*=(?!=)/.test(head)&&!/^def\b/.test(head))add("Arduinoでは、end= や key= のような「名前=値」の渡し方は使えません。値だけを順番に渡します。");
  const banned=head.match(/^(with|global|nonlocal|del|assert|async|match)\b|\b(lambda|yield|await)\b/);
  if(banned)add("Arduinoでは "+(banned[1]||banned[2])+" は使えません。");
  if(/\binput\s*\(/.test(head))add("Arduinoでは input() は使えません。ボタンやセンサーで入力します。");
 }
 return found;
}
function applyLine(code,line,change){
 const lines=code.split("\n"),old=lines[line-1];if(old===undefined)return null;
 let next=old;
 if(change.narrow){
  const half=c=>c==="\u3000"?" ":/[\u201c\u201d]/.test(c)?'"':/[\u2018\u2019]/.test(c)?"'":String.fromCharCode(c.charCodeAt(0)-0xfee0);let quoted="";
  next=[...old].map((c,i)=>{if(!/[\uff01-\uff5e\u3000\u201c\u201d\u2018\u2019]/.test(c)||change.narrow[i]!==c)return c;const q=/[\u201c\u201d\u2018\u2019]/.test(c);if(q){quoted=quoted?"":c;return half(c)}return quoted?c:half(c)}).join("");
 }else if(change.append)next=old.replace(/\s*(#.*)?$/,(m,c)=>change.append+(c?"  "+c:""));
 else if(change.word)next=old.replace(new RegExp("(?<![\\w.])"+change.word+"(?!\\w)"),()=>change.to);
 else next=old.replace(change.from,()=>change.to);
 if(next===old)return null;
 lines[line-1]=next;return lines.join("\n");
}
// engine is the completion engine; without code only general advice is given.
function detail({message,line=0,lang="",code=""},engine){
 const entry=find(String(message||""),lang)||{what:"",steps:[],good:""};
 const result={what:entry.what,steps:entry.steps,good:entry.good,...(entry.words?.length?{words:entry.words}:{}),source:"",causes:[],fix:null};
 const source=line>0?code.split("\n")[line-1]:undefined;
 if(source===undefined)return result;
 result.source=source;
 const masked=engine?engine.maskLine(lang,code,line):source;
 const fix=(label,next)=>{if(next&&!result.fix)result.fix={label,code:next}};
 const own=(lang!=="uno"||entry.words)&&school.fix(String(message||""),lang==="uno"?"py":lang,code,line);if(own)fix(own.label,own.code);
 for(const cause of lineCauses(lang,source,masked)){
  const same=/コロン/.test(cause.why)&&/コロン/.test(result.what);if(same&&lang==="py"){if(cause.to)fix("行の最後に : を付ける",applyLine(code,line,cause.to));continue}
  result.causes.push(cause.why);
  if(cause.to)fix(cause.to.narrow?"全角の記号をまとめて半角に直す":cause.to.append?"行の最後に "+cause.to.append+" を付ける":"「"+(cause.to.word||cause.to.from)+"」を「"+cause.to.to+"」に直す",applyLine(code,line,cause.to));
 }
 const mistake=engine?.findMistake(lang,code,line,String(message||""));
 if(mistake?.name){
  const n=mistake.name;
  if(mistake.imports){result.causes.push("「"+n+"」を使う前に import が必要です。");fix("import を追加する",mistake.code)}
  else if(mistake.guess){result.causes.push("「"+n+"」は「"+mistake.guess+"」の打ち間違いかもしれません。");fix("「"+n+"」を「"+mistake.guess+"」に直す",applyLine(code,line,{word:n,to:mistake.guess})??applyLine(code,line,{from:"."+n,to:"."+mistake.guess}))}
  else if(mistake.choices?.length)result.causes.push("「"+n+"」はありません。使えるのは "+mistake.choices.slice(0,8).join("、")+" です。");
  else if(!result.what.includes("「"+n+"」"))result.causes.push("「"+n+"」という名前が見つかりません。");
 }
 return result;
}
// pycc already knows the cause, the advice and the corrected line.
function fromPycc(d,code){
 const lines=code.split("\n"),fix=d.fix;let change=null;
 if(fix?.insert)change={label:"先頭に "+fix.insert+" を足す",code:fix.insert+"\n"+code};
 else if(fix?.line&&lines[fix.line-1]!==undefined){const next=[...lines];next[fix.line-1]=fix.code;change={label:"直す → "+fix.code.trim(),code:next.join("\n")}}
 return {what:d.message,steps:d.advice?[d.advice]:[],good:"",source:lines[d.line-1]??"",causes:[],values:d.values||"",flow:d.flow||"",words:d.words||[],fix:change};
}
const api={fromPycc,setMicropython:on=>{micropython=on},micro,detail,find,lineCauses,board};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteErrorDetails=api;
})(globalThis);

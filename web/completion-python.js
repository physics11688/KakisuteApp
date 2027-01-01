"use strict";
// Python knowledge for the completion engine: the UnoPython API of the Arduino
// tab, ready-made code, value suggestions and automatic imports. Offline only.
(function(root){
const table=(rows,kind="関数")=>rows.trim().split("\n").map(row=>{
 const [name,signature="",description="",detail=""]=row.split("|");
 return {name,signature,description,detail,kind,call:signature.includes("(")};
});
const builtins=table(`print|print(値, ...)|値を表示する（6個まで）
range|range(start, stop, step)|整数の範囲。for と一緒に使う
len|len(x)|要素数・文字列の長さ
int|int(x)|整数へ変換
float|float(x)|小数へ変換
str|str(x)|文字列へ変換
bool|bool(x)|真偽値へ変換
abs|abs(x)|絶対値
sum|sum(values)|リストの合計
min|min(values)|最小値
max|max(values)|最大値
list|list(x)|リストを作る
dict|dict()|辞書を作る`);
const modules={
 machine:table(`Pin|Pin(番号, モード)|デジタルピン。LED・ボタンなど
ADC|ADC(番号)|アナログ入力。センサーの値を読む
PWM|PWM(番号)|明るさや速さを変える出力
DAC|DAC(14)|A0から電圧を出す
Servo|Servo(番号)|サーボモーター
I2C|I2C(0, 速度)|I2C通信（A4・A5）
SPI|SPI(0, 速度)|SPI通信（D11〜D13）
UART|UART(0, 速度)|シリアル通信（D0・D1）`,"部品"),
 time:table(`sleep|sleep(秒)|秒単位で待つ
sleep_ms|sleep_ms(ミリ秒)|ミリ秒単位で待つ。1000で1秒
ticks_ms|ticks_ms()|起動してからのミリ秒
ticks_diff|ticks_diff(新しい時刻, 古い時刻)|経過したミリ秒
ticks_add|ticks_add(時刻, ミリ秒)|時刻を進める
sync|sync(時差)|インターネットで時計を合わせる。日本は sync() だけ
localtime|localtime()|今の日時 [年, 月, 日, 時, 分, 秒, 曜日, 何日目]。曜日は月曜が0
time|time()|1970年からの秒数`),
 matrix:table(`show|show(文字, 速さ)|文字や数を出す。長いと流れる（英数字と記号）
pixel|pixel(x, y, 値)|LEDを1個つける・消す。xは0〜11、yは0〜7
image|image(絵)|「🎨 絵を描く」で作った絵を出す
fill|fill(値)|全部つける（1）・消す（0）
clear|clear()|全部消す`),
 music:table(`tone|tone(ピン, 高さ, ミリ秒)|音を鳴らす。440でラ
play|play(ピン, 音符, 速さ)|メロディーを鳴らす。"C4 D4 E4:2" はド・レ・ミ（2拍）
stop|stop()|音を止める`),
 neopixel:table(`NeoPixel|NeoPixel(ピン, 個数)|色が変わるLEDテープ`,"部品"),
 sensor:table(`dht11|dht11(ピン)|温度と湿度 [温度, 湿度]（青いセンサー）
dht22|dht22(ピン)|温度と湿度 [温度, 湿度]（白いセンサー）
distance|distance(trig, echo)|超音波で距離を測る（cm）。何もなければ None`),
 math:table(`sqrt|sqrt(x)|平方根
sin|sin(x)|正弦（ラジアン）
cos|cos(x)|余弦（ラジアン）
tan|tan(x)|正接（ラジアン）
floor|floor(x)|切り下げ
ceil|ceil(x)|切り上げ
pi||円周率
e||自然対数の底`),
 network:table(`WLAN|WLAN(モード)|Wi-Fiを使う
STA_IF||ルーターにつなぐモード
AP_IF||Arduinoがアクセスポイントになるモード`),
 webserver:table(`Server|Server(80)|Webページを公開する`,"部品"),
 requests:table(`get|get(url)|Webから読み込む
post|post(url, データ)|Webへ送る`),
 socket:table(`socket|socket(種類, 方式)|TCP/UDP通信
AF_INET||IPv4
SOCK_STREAM||TCP
SOCK_DGRAM||UDP`),
 bluetooth:table(`BLE|BLE()|Bluetooth Low Energyを使う`,"部品")
};
const moduleHelp={machine:"ピン・センサー・モーター",time:"待つ・時間を測る",math:"数学",matrix:"基板のLEDに文字や絵",music:"音・メロディー",neopixel:"カラーLEDテープ",sensor:"温度・湿度・距離",network:"Wi-Fi",webserver:"Webページを公開",requests:"Webから読み込む",socket:"TCP/UDP通信",bluetooth:"Bluetooth"};
const constants={Pin:table(`OUT||出力。LEDなど
IN||入力。ボタンなど
PULL_UP||何もつながないとき1になる入力
IRQ_FALLING||1から0に変わったとき
IRQ_RISING||0から1に変わったとき`,"設定")};
const types={
 Pin:table(`on|on()|つける（1にする）
off|off()|消す（0にする）
toggle|toggle()|つける・消すを切り替える
value|value(値)|値を読む。0か1を渡すと出力
irq|irq(関数, きっかけ)|変化したときに関数を呼ぶ（D2・D3）`),
 ADC:table(`read_u16|read_u16()|センサーの値を0〜65535で読む`),
 PWM:table(`duty_u16|duty_u16(値)|出力の強さ 0〜65535`),
 DAC:table(`write|write(値)|電圧を出す 0〜4095
write_u16|write_u16(値)|電圧を出す 0〜65535`),
 Servo:table(`write|write(角度)|0〜180度へ動かす
write_us|write_us(マイクロ秒)|パルス幅で動かす
read|read()|最後に指示した角度
read_us|read_us()|最後に指示したパルス幅
detach|detach()|信号を止める
deinit|deinit()|信号を止める`),
 NeoPixel:table(`write|write()|決めた色を光らせる
fill|fill(赤, 緑, 青)|全部を同じ色にする。色は0〜255`),
 I2C:table(`scan|scan()|つながっている機器の番号一覧
writeto|writeto(番号, データ)|機器へ送る
readfrom|readfrom(番号, 数)|機器から読む
writeto_mem|writeto_mem(番号, レジスタ, データ)|レジスタへ書く
readfrom_mem|readfrom_mem(番号, レジスタ, 数)|レジスタを読む`),
 SPI:table(`write|write(データ)|送る
read|read(数)|読む
transfer|transfer(データ)|送りながら読む`),
 UART:table(`write|write(データ)|送る
any|any()|届いているバイト数
read|read(数)|届いたデータを読む`),
 WLAN:table(`active|active(状態)|有効・無効を切り替える
connect|connect(名前, パスワード)|Wi-Fiにつなぐ。connect() だけなら、ボードに登録したWi-Fiを使う
isconnected|isconnected()|つながっているか
ifconfig|ifconfig()|IPアドレスなど。[0]がIPアドレス
start_ap|start_ap(名前, パスワード)|アクセスポイントを始める
disconnect|disconnect()|切断する`),
 Server:table(`route|route(パス, 関数)|ページを登録する
run|run()|公開し続ける
serve_once|serve_once()|1回だけ応答する`),
 Response:table(`status_code||結果の番号。200なら成功
read|read(数)|本文を読む
close|close()|閉じる`),
 Socket:table(`connect|connect((ホスト, ポート))|つなぐ
bind|bind((ホスト, ポート))|待ち受ける場所を決める
listen|listen(数)|待ち受けを始める
accept|accept()|接続を受ける
send|send(データ)|送る
sendall|sendall(データ)|全部送る
recv|recv(数)|受け取る
sendto|sendto(データ, (ホスト, ポート))|UDPで送る
recvfrom|recvfrom(数)|UDPで受け取る
settimeout|settimeout(秒)|待つ時間の上限
close|close()|閉じる`),
 BLE:table(`active|active(状態)|有効・無効を切り替える
advertise|advertise(名前)|見つけてもらえるようにする
stop_advertising|stop_advertising()|見つけられないようにする
connected|connected()|つながっているか
poll|poll()|通信を進める
read|read()|届いたデータ（なければNone）
write|write(データ)|送る（20バイトまで）`),
 list:table(`append|append(値)|最後に追加
pop|pop(番号)|取り出して消す
clear|clear()|空にする`),
 dict:table(`get|get(キー, なかったとき)|値を取得
pop|pop(キー)|取り出して消す
keys|keys()|キーの一覧
values|values()|値の一覧
clear|clear()|空にする`),
 str:table(`encode|encode()|bytesに変換`),
 bytes:table(`decode|decode()|文字列に変換`)
};
// What a call returns, by the name after the last dot.
const results={get:"Response",post:"Response",WLAN:"WLAN",BLE:"BLE",socket:"Socket",Server:"Server",ifconfig:"list",scan:"list",keys:"list",values:"list",encode:"bytes",decode:"str",str:"str",list:"list",dict:"dict",dht11:"list",dht22:"list",localtime:"list"};
for(const name of ["Pin","ADC","PWM","DAC","Servo","I2C","SPI","UART","NeoPixel"])results[name]=name;

const value=(name,description)=>({name:String(name),signature:"",description,detail:"",kind:"値",call:false});
const digital=[value(13,"内蔵LED"),...[2,3,4,5,6,7,8,9,10,11,12].map(n=>value(n,"D"+n+({2:"（割り込み可）",3:"（PWM・割り込み可）",5:"（PWM可）",6:"（PWM可）",9:"（PWM可）",10:"（PWM可）",11:"（PWM可）"}[n]||""))),value(0,"D0（シリアル受信と共用）"),value(1,"D1（シリアル送信と共用）")];
const analog=[0,1,2,3,4,5].map(n=>value(14+n,"A"+n));
const pin=name=>({...constants.Pin.find(x=>x.name===name),name:"Pin."+name});
const onoff=[value("True","有効にする"),value("False","無効にする")];
const duty=[value(0,"0%（消える）"),value(16384,"25%"),value(32768,"50%"),value(49152,"75%"),value(65535,"100%")];
const speed=[value(9600,"標準"),value(115200,"高速")];
const values={
 Pin:[[...digital,...analog],[pin("OUT"),pin("IN")],[pin("PULL_UP")]],
 ADC:[analog],PWM:[[3,5,6,9,10,11].map(n=>value(n,"D"+n+"（PWM可）"))],DAC:[[value(14,"A0")]],
 Servo:[digital.filter(x=>Number(x.name)>=2).sort((a,b)=>(b.name==="9")-(a.name==="9"))],
 I2C:[[value(0,"番号は0だけ")],[value(100000,"標準"),value(400000,"高速")]],SPI:[[value(0,"番号は0だけ")]],UART:[[value(0,"番号は0だけ")],speed],
 WLAN:[[{...value("network.STA_IF","ルーターにつなぐ")},{...value("network.AP_IF","アクセスポイントになる")}]],Server:[[value(80,"Webの標準ポート")]],
 sleep:[[value(1,"1秒"),value(0.5,"0.5秒"),value(2,"2秒")]],
 sleep_ms:[[value(500,"0.5秒"),value(1000,"1秒"),value(100,"0.1秒"),value(20,"0.02秒"),value(2000,"2秒")]],
 tone:[digital,[value(440,"ラ"),value(262,"ド"),value(294,"レ"),value(330,"ミ"),value(349,"ファ"),value(392,"ソ"),value(494,"シ"),value(523,"高いド")],[value(500,"0.5秒"),value(1000,"1秒")]],
 play:[digital,[value('"C4 D4 E4 F4 G4 A4 B4 C5"',"ドレミファソラシド")],[value(120,"標準の速さ"),value(60,"ゆっくり"),value(200,"速い")]],
 NeoPixel:[digital,[value(8,"8個"),value(16,"16個"),value(30,"30個")]],dht11:[digital],dht22:[digital],distance:[digital,digital],
 sync:[[value(9,"日本"),value(0,"世界標準時")]],
 "Pin.value":[[value(1,"つける"),value(0,"消す")]],
 "Pin.irq":[[],[pin("IRQ_FALLING"),pin("IRQ_RISING")]],
 "PWM.duty_u16":[duty],"DAC.write":[[value(0,"0V"),value(2048,"半分"),value(4095,"最大")]],
 "Servo.write":[[value(90,"真ん中"),value(0,"左端"),value(45,""),value(135,""),value(180,"右端")]],
 "WLAN.active":[onoff],"BLE.active":[onoff],"Server.route":[[value('"/"',"トップページ")]]
};

// «…» is selected after insertion, | is the caret when nothing is selected.
const snippet=(name,label,description,text,imports=[])=>({name,label,description,detail:"",signature:"",kind:"ひな形",call:false,insert:text,imports});
const python=[
 snippet("for","for くり返し","決まった回数くり返す","for i in range(«10»):\n    "),
 snippet("while","while くり返し","条件が成り立つ間くり返す","while «条件»:\n    "),
 snippet("while","while ずっと","止めるまでくり返す","while True:\n    |"),
 snippet("if","if もし","条件で分ける","if «条件»:\n    "),
 snippet("if","if / else","もし〜なら、そうでなければ","if «条件»:\n    pass\nelse:\n    pass"),
 snippet("def","def 関数","自分の命令を作る","def «hello»():\n    "),
 snippet("class","class クラス","部品の設計図を作る","class «Name»:\n    def __init__(self):\n        pass"),
 snippet("try","try エラー対策","エラーが起きても続ける","try:\n    |\nexcept:\n    print(\"エラー\")")
];
const PIN=["machine","Pin"],MS=["time","sleep_ms"];
const arduino=[
 snippet("blink","LEDを点滅","内蔵LEDをくり返し光らせる 点滅 ちかちか","led = Pin(13, Pin.OUT)\nwhile True:\n    led.toggle()\n    sleep_ms(«500»)",[PIN,MS]),
 snippet("button","ボタンでLED","ボタンを押している間だけ光らせる スイッチ","button = Pin(«2», Pin.IN, Pin.PULL_UP)\nled = Pin(13, Pin.OUT)\nwhile True:\n    if button.value() == 0:\n        led.on()\n    else:\n        led.off()\n    sleep_ms(20)",[PIN,MS]),
 snippet("sensor","センサーの値","A0の値をくり返し表示する アナログ","sensor = ADC(«14»)\nwhile True:\n    print(sensor.read_u16())\n    sleep_ms(500)",[["machine","ADC"],MS]),
 snippet("fade","明るさを変える","LEDをだんだん明るくする 調光","led = PWM(«9»)\nfor i in range(0, 65536, 4096):\n    led.duty_u16(i)\n    sleep_ms(50)\nled.duty_u16(0)",[["machine","PWM"],MS]),
 snippet("servo","サーボを動かす","角度を変えて動かす モーター","servo = Servo(«9»)\nservo.write(0)\nsleep_ms(1000)\nservo.write(90)\nsleep_ms(1000)\nservo.detach()",[["machine","Servo"],MS]),
 snippet("matrix","文字を流す","基板のLEDに文字を出す 表示 マトリクス","while True:\n    matrix.show(\"«HELLO»\")\n    sleep_ms(300)",[["matrix"],MS]),
 snippet("music","メロディーを鳴らす","圧電ブザーで曲を鳴らす 音 音楽","music.play(«8», \"C4 D4 E4 F4 G4 A4 B4 C5\")",[["music"]]),
 snippet("rainbow","カラーLEDを光らせる","NeoPixelのLEDテープ 色","strip = NeoPixel(«6», 8)\nstrip[0] = (50, 0, 0)\nstrip[1] = (0, 50, 0)\nstrip[2] = (0, 0, 50)\nstrip.write()",[["neopixel","NeoPixel"]]),
 snippet("temperature","温度と湿度","DHT11で温度と湿度を測る センサー","while True:\n    data = sensor.dht11(«2»)\n    print(\"温度\", data[0], \"湿度\", data[1])\n    sleep_ms(2000)",[["sensor"],MS]),
 snippet("distance","距離を測る","超音波センサーで距離を測る","while True:\n    print(sensor.distance(«7», 8), \"cm\")\n    sleep_ms(300)",[["sensor"],MS]),
 snippet("dice","サイコロ","ボタンを押すと1〜6の数を出す","button = Pin(«2», Pin.IN, Pin.PULL_UP)\nwhile True:\n    if button.value() == 0:\n        dice = ticks_ms() % 6 + 1\n        print(dice)\n        sleep_ms(500)\n    sleep_ms(20)",[PIN,["time","ticks_ms"],MS]),
 snippet("clock","時計","インターネットで時計を合わせて表示する 時刻 無線","wifi = network.WLAN(network.STA_IF)\nwifi.active(True)\nwifi.connect()\ntime.sync()\nnow = time.localtime()\nprint(now[3], \"時\", now[4], \"分\")",[["network"],["time"]]),
 snippet("wifi","Wi-Fiにつなぐ","ルーターへ接続する 無線","wifi = network.WLAN(network.STA_IF)\nwifi.active(True)\nwifi.connect(\"«Wi-Fiの名前»\", \"パスワード\")\nprint(wifi.ifconfig()[0])",[["network"]]),
 snippet("wifisaved","登録したWi-Fiにつなぐ","書き込み・Wi-Fi で登録したルーターへ接続する 無線","wifi = network.WLAN(network.STA_IF)\nwifi.active(True)\nwifi.connect()\nprint(wifi.ifconfig()[0])",[["network"]]),
 snippet("web","Webページを公開","スマホから開けるページを作る 無線 サーバー","ap = network.WLAN(network.AP_IF)\nap.active(True)\nap.start_ap(\"«MyArduino»\", \"password123\")\nprint(ap.ifconfig()[0])\napp = Server(80)\ndef home():\n    return \"<h1>Hello</h1>\"\napp.route(\"/\", home)\napp.run()",[["network"],["webserver","Server"]])
];
// For Python on the computer.
const desk=[
 snippet("greet","入力して答える","名前を聞いて、あいさつする",'name = input("«名前は？»")\nprint("こんにちは、" + name + "さん")'),
 snippet("guess","数当てゲーム","1から100までの数を当てる",'answer = randint(1, «100»)\nwhile True:\n    guess = int(input("数は？"))\n    if guess == answer:\n        print("あたり！")\n        break\n    elif guess < answer:\n        print("もっと大きい")\n    else:\n        print("もっと小さい")',[["random","randint"]]),
 snippet("janken","じゃんけん","コンピューターとじゃんけんをする",'hands = ["グー", "チョキ", "パー"]\nme = int(input("0:グー 1:チョキ 2:パー "))\nyou = randint(0, 2)\nprint("相手は", hands[you])\nif me == you:\n    print("あいこ")\nelif (me - you) % 3 == 2:\n    print("勝ち！")\nelse:\n    print("負け")',[["random","randint"]]),
 snippet("kuku","九九の表","くり返しの中で、くり返す","for a in range(1, 10):\n    for b in range(1, 10):\n        print(a * b, end=\"\\t\")\n    print()"),
 snippet("average","合計と平均","点数のリストから計算する",'scores = [«80, 65, 92»]\nprint("合計", sum(scores))\nprint("平均", sum(scores) / len(scores))')
];
const others={
 c:[snippet("main","main","プログラムのはじまり","#include <stdio.h>\n\nint main(void)\n{\n    |\n    return 0;\n}"),snippet("表示","画面に表示","文字を表示する",'printf("«こんにちは»\\n");'),snippet("入力","数を入力","変数を作って、キーボードから整数を受け取る",'int «n»;\nprintf("数は？ ");\nscanf("%d", &n);'),snippet("for","for くり返し","決まった回数くり返す","for (int i = 0; i < «10»; i++) {\n    \n}"),snippet("while","while くり返し","条件が成り立つ間くり返す","while («条件») {\n    \n}"),snippet("if","if もし","条件で分ける","if («条件») {\n    \n}"),snippet("if","if / else","もし〜なら、そうでなければ","if («条件») {\n    \n} else {\n    \n}")],
 java:[snippet("Scanner","キーボードから入力","1行を受け取る",'java.util.Scanner sc = new java.util.Scanner(System.in);\nString «name» = sc.nextLine();'),snippet("for","for くり返し","決まった回数くり返す","for (int i = 0; i < «10»; i++) {\n    \n}"),snippet("while","while くり返し","条件が成り立つ間くり返す","while («条件») {\n    \n}"),snippet("if","if もし","条件で分ける","if («条件») {\n    \n}"),snippet("sout","画面に表示","println を入れる","System.out.println(|);")],
 go:[snippet("表示","画面に表示","文字を表示する",'fmt.Println("«こんにちは»")'),snippet("for","for くり返し","決まった回数くり返す","for i := 0; i < «10»; i++ {\n\t\n}"),snippet("if","if もし","条件で分ける","if «条件» {\n\t\n}"),snippet("iferr","エラー確認","err を調べる","if err != nil {\n\t|\n}")]
};
// Names worth offering before they are imported.
const autoImports={
 uno:[...modules.machine.map(x=>["machine",x.name]),...["sleep_ms","sleep","ticks_ms","ticks_diff"].map(x=>["time",x]),["webserver","Server"],["neopixel","NeoPixel"],...["matrix","music","sensor","math","network","requests","socket","bluetooth"].map(x=>[x])],
 py:[["random","randint"],["random","choice"],["time","sleep"],["math","sqrt"],...["math","random","time","datetime","turtle","os","sys","json"].map(x=>[x])]
};
// What a beginner connects first, written out. See completion-guide.js.
const parts={led:"Pin(13, Pin.OUT)",button:"Pin(2, Pin.IN, Pin.PULL_UP)",servo:"Servo(9)",sensor:"ADC(14)",pwm:"PWM(9)",strip:"NeoPixel(6, 8)"};
const partModules={machine:["Pin","ADC","PWM","Servo"],neopixel:["NeoPixel"]};
const api={parts,partModules,table,value,snippet,builtins,modules,moduleHelp,constants,types,results,values,snippets:{py:[...desk,...python],uno:[...arduino,...python],...others},autoImports};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisutePython=api;
})(globalThis);

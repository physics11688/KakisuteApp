"use strict";
// What the editor knows about the boards that run UnoOS inside MicroPython:
// names to complete, pins, ready-made code and samples. Offline only.
(function(root){
const base=typeof module!=="undefined"&&module.exports?require("./completion-python.js"):root.KakisutePython;
const {table,value,snippet}=base;
// led: the code that makes an object with on() and off(); pins used in samples.
const boards={
 uno:{name:"Arduino UNO R4 WiFi",ports:["uno"],radio:true},
 pico:{name:"Raspberry Pi Pico",ports:["pico"],led:"Pin(25, Pin.OUT)",ledPin:"25",pins:[...range(0,22),25,26,27,28],analog:[26,27,28],a:26,radio:false,
  more:[[10,11,12],[6,7,8],[0,1]],use:{button:14,led:15,servo:16,buzzer:17,strip:18,dht:19,trig:20,echo:21}},
 "pico-w":{name:"Raspberry Pi Pico W",ports:["pico"],led:'Pin("LED", Pin.OUT)',ledPin:'"LED"',pins:[...range(0,22),26,27,28],analog:[26,27,28],a:26,radio:true,
  more:[[10,11,12],[6,7,8],[0,1]],use:{button:14,led:15,servo:16,buzzer:17,strip:18,dht:19,trig:20,echo:21}},
 esp32:{name:"ESP32 Dev Module",ports:["uart"],led:"Pin(2, Pin.OUT)",ledPin:"2",pins:[0,2,4,5,...range(12,19),21,22,23,25,26,27,32,33,34,35,36,39],inputOnly:[34,35,36,39],analog:[34,35,32,33,36,39],a:34,radio:true,
  more:[[16,17,22],[4,13,27],[21,22]],use:{button:4,led:16,servo:18,buzzer:19,strip:23,dht:21,trig:25,echo:26}},
 "esp32-s3":{name:"ESP32-S3",ports:["s3","uart"],rgb:48,ledPin:"48",pins:[...range(0,18),21,38,39,40,41,42,47,48],analog:range(1,10),a:1,radio:true,
  more:[[5,9,10],[4,11,12],[8,9]],use:{button:4,led:5,servo:6,buzzer:7,strip:15,dht:16,trig:17,echo:18}}
};
function range(a,b){return Array.from({length:b-a+1},(_,i)=>a+i)}
const fits=(id,kind)=>kind==="wifi"?boards[id].radio:boards[id].ports.some(x=>x===kind||kind==="usb"&&x!=="uart");

const builtins=[...base.builtins.filter(x=>x.name!=="print"),...table(`print|print(値, ..., sep=" ", end="\\n")|値を表示する
input|input(説明)|1行の入力を文字列で受け取る
enumerate|enumerate(値)|番号と値を一緒に取り出す
zip|zip(a, b)|複数のリストを同時に取り出す
sorted|sorted(値, key=None, reverse=False)|並べ替えたリスト
reversed|reversed(値)|逆順
map|map(関数, 値)|全部に関数を使う
filter|filter(関数, 値)|条件に合うものだけ
round|round(x, 桁)|四捨五入（ちょうど半分は偶数へ）
any|any(値)|どれか1つでも真か
all|all(値)|全部が真か
set|set(値)|重複のない集まり
tuple|tuple(値)|変更できないリスト
bytes|bytes(値)|バイト列を作る
bytearray|bytearray(値)|変更できるバイト列
type|type(x)|値の種類
isinstance|isinstance(x, 種類)|その種類の値か
hasattr|hasattr(x, 名前)|その名前を持っているか
open|open(名前, "r")|ファイルを開く。/home がホーム
chr|chr(番号)|文字番号を文字へ
ord|ord(文字)|文字を文字番号へ
hex|hex(x)|16進数の文字列
bin|bin(x)|2進数の文字列
divmod|divmod(a, b)|商と余り
pow|pow(a, b)|べき乗`)];
const micro={
 machine:table(`Pin|Pin(番号, モード)|デジタルピン。LED・ボタンなど
ADC|ADC(番号)|アナログ入力。センサーの値を読む
PWM|PWM(ピン, freq=1000)|明るさや速さを変える出力
Timer|Timer(番号)|決まった間隔で関数を呼ぶ
I2C|I2C(0, scl=Pin(番号), sda=Pin(番号))|I2C通信
SPI|SPI(1, baudrate=1000000)|SPI通信
UART|UART(1, 9600, tx=Pin(番号), rx=Pin(番号))|シリアル通信
RTC|RTC()|時計
WDT|WDT(timeout=5000)|止まったら自動で再起動する見張り
reset|reset()|ボードを再起動する
freq|freq()|CPUの速さ（Hz）
unique_id|unique_id()|ボードごとに違う番号`,"部品"),
 time:table(`sleep|sleep(秒)|秒単位で待つ
sleep_ms|sleep_ms(ミリ秒)|ミリ秒単位で待つ。1000で1秒
sleep_us|sleep_us(マイクロ秒)|とても短い時間だけ待つ
ticks_ms|ticks_ms()|起動してからのミリ秒
ticks_us|ticks_us()|マイクロ秒単位の時刻
ticks_diff|ticks_diff(新しい時刻, 古い時刻)|経過した時間
ticks_add|ticks_add(時刻, 差)|時刻を進める
localtime|localtime(秒)|日時 (年, 月, 日, 時, 分, 秒, 曜日, 何日目)。曜日は月曜が0
time|time()|秒数で表した時刻`),
 asyncio:table(`run|run(関数())|async def で作った処理を始める
sleep|sleep(秒)|ほかの処理に譲りながら待つ。await を付ける
sleep_ms|sleep_ms(ミリ秒)|ほかの処理に譲りながら待つ。await を付ける
gather|gather(関数1(), 関数2())|同時に進めて、全部終わるまで待つ。await を付ける
create_task|create_task(関数())|裏で始める
wait_for|wait_for(関数(), 秒)|時間を決めて待つ。await を付ける
Event|Event()|合図を送り合う
Lock|Lock()|同時に使わせない鍵
start_server|start_server(関数, "0.0.0.0", 80)|同時に何人も使えるサーバー。await を付ける
open_connection|open_connection(ホスト, ポート)|つなぐ。await を付ける`),
 _thread:table(`start_new_thread|start_new_thread(関数, ())|別のスレッドで関数を始める
allocate_lock|allocate_lock()|同時に使わせない鍵を作る
get_ident|get_ident()|スレッドの番号
exit|exit()|このスレッドを終える`),
 music:base.modules.music,
 servo:table(`Servo|Servo(番号)|サーボモーター`,"部品"),
 neopixel:base.modules.neopixel,
 sensor:base.modules.sensor,
 math:[...base.modules.math,...table(`atan2|atan2(y, x)|角度を求める
radians|radians(度)|度をラジアンへ
degrees|degrees(ラジアン)|ラジアンを度へ
log|log(x)|自然対数
exp|exp(x)|eのx乗`)],
 random:table(`randint|randint(a, b)|aからbまでの整数
random|random()|0以上1未満の小数
choice|choice(リスト)|1つ選ぶ
uniform|uniform(a, b)|aからbまでの小数
seed|seed(値)|乱数の出方を決める`),
 json:table(`dumps|dumps(値)|文字列にする
loads|loads(文字列)|文字列から値に戻す
dump|dump(値, ファイル)|ファイルに書く
load|load(ファイル)|ファイルから読む`),
 os:table(`listdir|listdir(場所)|ファイルの一覧
remove|remove(名前)|ファイルを消す
mkdir|mkdir(名前)|フォルダを作る
rename|rename(前, 後)|名前を変える
stat|stat(名前)|大きさなど
uname|uname()|ボードの種類
urandom|urandom(数)|予測できないバイト列`),
 sys:table(`exit|exit()|プログラムを終える
print_exception|print_exception(エラー)|エラーの詳しい内容を表示する
platform||動いている環境の名前
version||Pythonの版`),
 gc:table(`mem_free|mem_free()|空いているメモリー（バイト）
collect|collect()|使わないメモリーを片付ける`),
 struct:table(`pack|pack(形, 値, ...)|値をバイト列にする
unpack|unpack(形, データ)|バイト列を値に戻す`)
};
const wireless={
 wifi:table(`connect|connect(名前, パスワード)|Wi-Fiにつなぐ。connect() だけなら、ボードに登録したWi-Fiを使う`),
 network:table(`WLAN|WLAN(モード)|Wi-Fiを使う
STA_IF||ルーターにつなぐモード
AP_IF||ボードがアクセスポイントになるモード`),
 webserver:base.modules.webserver,
 requests:table(`get|get(url)|Webから読み込む
post|post(url, json=値)|Webへ送る`),
 socket:base.modules.socket,
 ntptime:table(`settime|settime()|インターネットで時計を合わせる（世界標準時）`),
 bluetooth:base.modules.bluetooth
};
const help={asyncio:"同時に動かす（おすすめ）",_thread:"同時に動かす（スレッド）",servo:"サーボモーター",random:"乱数",json:"データを文字列に",os:"ファイル",sys:"Python本体",gc:"メモリー",struct:"バイト列",wifi:"登録したWi-Fiにつなぐ",ntptime:"時計合わせ"};
const types={...base.types,
 Pin:[...base.types.Pin.map(x=>x.name==="irq"?{...x,description:"変化したときに関数を呼ぶ"}:x)],
 ADC:table(`read_u16|read_u16()|センサーの値を0〜65535で読む
read_uv|read_uv()|電圧をマイクロボルトで読む（ESP32）
atten|atten(ADC.ATTN_11DB)|測れる電圧の範囲を広げる（ESP32）`),
 PWM:table(`duty_u16|duty_u16(値)|出力の強さ 0〜65535
freq|freq(Hz)|1秒間のくり返し回数
duty_ns|duty_ns(ナノ秒)|パルス幅で決める
deinit|deinit()|出力を止める`),
 Timer:table(`init|init(period=1000, callback=関数)|間隔（ミリ秒）と、呼ぶ関数を決めて始める
deinit|deinit()|止める`),
 RTC:table(`datetime|datetime((年, 月, 日, 曜日, 時, 分, 秒, 0))|時計を合わせる。空なら読む`),
 WDT:table(`feed|feed()|まだ動いていると知らせる`),
 NeoPixel:table(`write|write()|決めた色を光らせる
fill|fill((赤, 緑, 青))|全部を同じ色にする。色は0〜255`),
 Response:table(`status_code||結果の番号。200なら成功
text||本文
json|json()|本文をデータとして読む
close|close()|閉じる`),
 WLAN:table(`active|active(状態)|有効・無効を切り替える
connect|connect(名前, パスワード)|Wi-Fiにつなぎ始める
isconnected|isconnected()|つながっているか
ifconfig|ifconfig()|IPアドレスなど。[0]がIPアドレス
config|config(ssid=名前, password=パスワード)|アクセスポイントの設定など
scan|scan()|見えるWi-Fiの一覧
disconnect|disconnect()|切断する`),
 BLE:table(`active|active(状態)|有効・無効を切り替える
gap_advertise|gap_advertise(間隔, データ)|見つけてもらえるようにする
irq|irq(関数)|できごとを受け取る関数を決める`),
 Lock:table(`acquire|acquire()|鍵をかける
release|release()|鍵を外す
locked|locked()|鍵がかかっているか`),
 Event:table(`set|set()|合図を送る
clear|clear()|合図を消す
wait|wait()|合図を待つ。await を付ける
is_set|is_set()|合図が出ているか`),
 File:table(`read|read()|全部読む
readline|readline()|1行読む
write|write(文字列)|書く
close|close()|閉じる`),
 list:[...base.types.list,...table(`insert|insert(番号, 値)|途中に入れる
remove|remove(値)|値を探して消す
sort|sort()|並べ替える
reverse|reverse()|逆順にする
index|index(値)|何番目にあるか
count|count(値)|いくつあるか
extend|extend(値)|まとめて追加する`)],
 dict:[...base.types.dict,...table(`items|items()|キーと値の組の一覧
update|update(辞書)|まとめて追加・変更する`)],
 str:[...base.types.str,...table(`split|split(区切り)|分けてリストにする
join|join(リスト)|つなげて1つの文字列にする
strip|strip()|前後の空白を取る
replace|replace(前, 後)|置き換える
format|format(値, ...)|{ } の場所に値を入れる
startswith|startswith(文字列)|この文字列で始まるか
endswith|endswith(文字列)|この文字列で終わるか
find|find(文字列)|どこにあるか。なければ-1
upper|upper()|大文字にする
lower|lower()|小文字にする`)]
};
const results={...base.results,input:"str",read:"str",readline:"str",strip:"str",Timer:"Timer",RTC:"RTC",WDT:"WDT",Servo:"Servo",allocate_lock:"Lock",Lock:"Lock",Event:"Event",open:"File",split:"list",sorted:"list",listdir:"list",dumps:"str",connect:"WLAN",replace:"str",strip:"str",join:"str",localtime:"",ifconfig:""};

function samplesOf(id){
 const b=boards[id],p=b.use,u=n=>(id.startsWith("pico")?"GP":"GPIO")+n;
 // The S3's own LED is a colour LED with its own signal.
 const blink=b.rgb?`from machine import Pin
from neopixel import NeoPixel
from time import sleep_ms

led = NeoPixel(Pin(${b.rgb}), 1)
while True:
    led[0] = (0, 40, 0)
    led.write()
    sleep_ms(500)
    led[0] = (0, 0, 0)
    led.write()
    sleep_ms(500)
`:`from machine import Pin
from time import sleep_ms

led = ${b.led}
while True:
    led.on()
    sleep_ms(500)
    led.off()
    sleep_ms(500)
`;
 const list=[
{name:"LEDを点滅",code:`# 基板のLEDを点滅させる（配線なし）${b.rgb?"\n# 光らない基板では、48 を 38 に変える":""}
${blink}`},
{name:"同時に動かす（asyncio）",code:`# 2つの仕事を同時に進める（配線なし）
# await で待っている間に、もう一方が動く
import asyncio

async def count(name, ms, times):
    for i in range(times):
        print(name, i)
        await asyncio.sleep_ms(ms)

async def main():
    await asyncio.gather(
        count("速い", 300, 10),
        count("ゆっくり", 1000, 3),
    )

asyncio.run(main())
`},
{name:"点滅しながらボタンを見る（asyncio）",code:`# LEDを点滅させたまま、ボタンも見逃さない
# 配線: ${u(p.led)} --- 抵抗(330Ω) --- LED --- GND
#       ${u(p.button)} --- ボタン --- GND
import asyncio
from machine import Pin

led = Pin(${p.led}, Pin.OUT)
button = Pin(${p.button}, Pin.IN, Pin.PULL_UP)

async def blink():
    while True:
        led.on()
        await asyncio.sleep_ms(500)
        led.off()
        await asyncio.sleep_ms(500)

async def watch():
    count = 0
    while True:
        if button.value() == 0:
            count += 1
            print("押した回数", count)
            while button.value() == 0:
                await asyncio.sleep_ms(20)
        await asyncio.sleep_ms(20)

async def main():
    await asyncio.gather(blink(), watch())

asyncio.run(main())
`},
{name:"同時に動かす（スレッド）",code:`# 重い計算をしながら、もう1つの仕事も動かす（配線なし）
${id.startsWith("pico")?"# Picoは頭脳（コア）が2つなので、増やせるスレッドは1つ":"# 数を増やしすぎるとメモリーが足りなくなる"}
import _thread
from time import sleep_ms

lock = _thread.allocate_lock()
found = []

def search():
    for n in range(2, 2000):
        if all(n % d for d in range(2, int(n ** 0.5) + 1)):
            with lock:
                found.append(n)

_thread.start_new_thread(search, ())
for i in range(5):
    with lock:
        print("見つけた素数", len(found), "個")
    sleep_ms(200)
`},
{name:"決まった間隔で動かす（タイマー）",code:`# 1秒ごとに関数を呼ぶ（配線なし）
from machine import Timer
from time import sleep

seconds = 0

def tick(timer):
    global seconds
    seconds += 1

timer = Timer(${id.startsWith("pico")?"-1":"0"})
timer.init(period=1000, callback=tick)
while seconds < 10:
    print(seconds, "秒")
    sleep(0.5)
timer.deinit()
`},
{name:"ボタンでLED",code:`# ボタンを押している間だけLEDをつける
# 配線: ${u(p.button)} --- ボタン --- GND
#       ${u(p.led)} --- 抵抗(330Ω) --- LED --- GND
from machine import Pin
from time import sleep_ms

led = Pin(${p.led}, Pin.OUT)
button = Pin(${p.button}, Pin.IN, Pin.PULL_UP)
while True:
    if button.value() == 0:
        led.on()
    else:
        led.off()
    sleep_ms(20)
`},
{name:"LEDの明るさ",code:`# LEDをふわっと明るくしたり暗くしたりする
# 配線: ${u(p.led)} --- 抵抗(330Ω) --- LEDの長い足、短い足 --- GND
from machine import Pin, PWM
from time import sleep_ms

led = PWM(Pin(${p.led}), freq=1000)
while True:
    for level in range(0, 65536, 1024):
        led.duty_u16(level)
        sleep_ms(15)
    for level in range(65535, -1, -1024):
        led.duty_u16(level)
        sleep_ms(15)
`},
{name:"センサーの値を見る",code:`# 可変抵抗や明るさセンサーの値を表示する
# 配線: 3.3V --- 可変抵抗の両端 --- GND、真ん中の足 --- ${u(b.a)}
# 5Vをつなぐとボードが壊れるので注意
from machine import Pin, ADC
from time import sleep_ms

sensor = ADC(Pin(${b.a}))
${id.startsWith("esp")?"sensor.atten(ADC.ATTN_11DB)\n":""}while True:
    value = sensor.read_u16()
    print("値", value, "割合", value * 100 // 65535)
    sleep_ms(500)
`},
{name:"サーボを動かす",code:`# サーボモーターを左右に動かす
# 配線: 信号線 --- ${u(p.servo)}、電源は外部5V、GNDはボードとつなぐ
from servo import Servo
from time import sleep_ms

servo = Servo(${p.servo})
for angle in [0, 90, 180, 90]:
    servo.write(angle)
    print("角度", angle)
    sleep_ms(1000)
servo.detach()
`},
{name:"メロディー",code:`# きらきら星を鳴らす
# 配線: ${u(p.buzzer)} --- 圧電ブザー --- GND
import music

music.play(${p.buzzer}, "C4 C4 G4 G4 A4 A4 G4:2")
music.play(${p.buzzer}, "F4 F4 E4 E4 D4 D4 C4:2")
`},
{name:"カラーLEDテープ",code:`# 光が流れるLEDテープ（NeoPixel）
# 配線: DIN --- ${u(p.strip)}、5V、GND。LEDが多いときは外部電源を使う
from machine import Pin
from neopixel import NeoPixel
from time import sleep_ms

count = 8
strip = NeoPixel(Pin(${p.strip}), count)
colors = [(60, 0, 0), (40, 30, 0), (0, 60, 0), (0, 0, 60)]
while True:
    for color in colors:
        for i in range(count):
            strip.fill((0, 0, 0))
            strip[i] = color
            strip.write()
            sleep_ms(60)
`},
{name:"温度計（DHT11）",code:`# 温度と湿度を測る
# 配線: センサーの DATA --- ${u(p.dht)}、VCC --- 3.3V、GND --- GND
import sensor
from time import sleep

while True:
    try:
        temperature, humidity = sensor.dht11(${p.dht})
        print(f"温度 {temperature}℃ 湿度 {humidity}%")
    except OSError:
        print("読めませんでした。配線を確認してください")
    sleep(2)
`},
{name:"距離を測る",code:`# 超音波センサー（HC-SR04P など3.3Vで動くもの）で距離を測る
# 配線: Trig --- ${u(p.trig)}、Echo --- ${u(p.echo)}、VCC --- 3.3V、GND --- GND
# 5V用のHC-SR04は、Echoの電圧を抵抗で下げてつなぐ
import sensor
from time import sleep_ms

while True:
    cm = sensor.distance(${p.trig}, ${p.echo})
    if cm is None:
        print("何もありません")
    else:
        print(cm, "cm")
    sleep_ms(200)
`},
{name:"記録をファイルに残す",code:`# 値をファイルに書いて、読み直す（配線なし）
# 保存したファイルは、電源を切っても消えない
import random
from time import sleep_ms

with open("/home/log.csv", "w") as f:
    for i in range(5):
        f.write(f"{i},{random.randint(0, 100)}\\n")
        sleep_ms(100)

with open("/home/log.csv") as f:
    for line in f:
        number, value = line.strip().split(",")
        print(number, "回目", value)
`}];
 // Three lamps, three buttons and the I2C pins: only used by one sample each.
 const [L,B,I]=b.more;
 list.push(
{name:"信号機",code:`# 青・黄・赤のLEDを順番につける
# 配線: ${u(L[0])} 青、${u(L[1])} 黄、${u(L[2])} 赤。どれも 抵抗(330Ω) --- LED --- GND
from machine import Pin
from time import sleep

blue = Pin(${L[0]}, Pin.OUT)
yellow = Pin(${L[1]}, Pin.OUT)
red = Pin(${L[2]}, Pin.OUT)

def light(lamp, seconds):
    lamp.on()
    sleep(seconds)
    lamp.off()

while True:
    light(blue, 3)
    light(yellow, 1)
    light(red, 3)
`},
{name:"虹色のLEDテープ",code:`# LEDテープの色を、虹のように少しずつ変える（NeoPixel）
# 配線: DIN --- ${u(p.strip)}、5V、GND。LEDが多いときは外部電源を使う
from machine import Pin
from neopixel import NeoPixel
from time import sleep_ms

count = 8
strip = NeoPixel(Pin(${p.strip}), count)

def rainbow(h):
    h = h % 192
    if h < 64:
        return (63 - h, h, 0)
    if h < 128:
        return (0, 127 - h, h - 64)
    return (h - 128, 0, 191 - h)

start = 0
while True:
    for i in range(count):
        strip[i] = rainbow(start + i * 192 // count)
    strip.write()
    start = (start + 3) % 192
    sleep_ms(30)
`},
{name:"救急車のサイレン",code:`# 高い音と低い音をくり返す
# 配線: ${u(p.buzzer)} --- 圧電ブザー --- GND
import music

for i in range(6):
    music.tone(${p.buzzer}, 960, 600)
    music.tone(${p.buzzer}, 770, 600)
`},
{name:"ボタンでピアノ",code:`# 3つのボタンで ド・レ・ミ を鳴らす
# 配線: ${B.map(u).join("・")} --- ボタン --- GND、${u(p.buzzer)} --- 圧電ブザー --- GND
import music
from machine import Pin
from time import sleep_ms

do = Pin(${B[0]}, Pin.IN, Pin.PULL_UP)
re = Pin(${B[1]}, Pin.IN, Pin.PULL_UP)
mi = Pin(${B[2]}, Pin.IN, Pin.PULL_UP)
while True:
    if do.value() == 0:
        music.tone(${p.buzzer}, 262)
    elif re.value() == 0:
        music.tone(${p.buzzer}, 294)
    elif mi.value() == 0:
        music.tone(${p.buzzer}, 330)
    else:
        music.stop()
    sleep_ms(20)
`},
{name:"暗くなるとつくライト",code:`# まわりが暗くなると、自動でLEDをつける
# 配線: 3.3V --- 明るさセンサー(CdS) --- ${u(b.a)} --- 抵抗(10kΩ) --- GND
#       ${u(p.led)} --- 抵抗(330Ω) --- LED --- GND
from machine import ADC, Pin
from time import sleep_ms

sensor = ADC(Pin(${b.a}))
led = Pin(${p.led}, Pin.OUT)
limit = 20000  # つく明るさ。表示された値を見て変える
while True:
    bright = sensor.read_u16()
    print("明るさ", bright)
    if bright < limit:
        led.on()
    else:
        led.off()
    sleep_ms(300)
`},
{name:"つながった部品を探す（I2C）",code:`# I2Cの部品（画面やセンサー）の番号を調べる
# 配線: SDA --- ${u(I[0])}、SCL --- ${u(I[1])}、電源、GND
from machine import I2C, Pin

bus = I2C(0, sda=Pin(${I[0]}), scl=Pin(${I[1]}))
found = bus.scan()
print("見つけた数", len(found))
for address in found:
    print("番号", address)
`},
{name:"つまみでサーボ",code:`# つまみを回した分だけ、サーボが動く
# 配線: 可変抵抗の真ん中 --- ${u(b.a)}（両端は3.3VとGND）
#       サーボの信号線 --- ${u(p.servo)}、電源は外部5V、GNDはボードとつなぐ
from machine import ADC, Pin
from servo import Servo
from time import sleep_ms

knob = ADC(Pin(${b.a}))
servo = Servo(${p.servo})
while True:
    servo.write(knob.read_u16() * 180 // 65535)
    sleep_ms(20)
`},
{name:"電子サイコロ",code:`# ボタンを押すと、1から6のどれかが出る
# 配線: ${u(p.button)} --- ボタン --- GND
import random
from machine import Pin
from time import sleep_ms

button = Pin(${p.button}, Pin.IN, Pin.PULL_UP)
print("ボタンを押してね")
while True:
    if button.value() == 0:
        print("出た目", random.randint(1, 6))
        sleep_ms(50)
        while button.value() == 0:
            sleep_ms(20)
    sleep_ms(10)
`},
{name:"反射神経ゲーム",code:`# LEDが光ったら、すぐボタンを押す
# 配線: ${u(p.led)} --- 抵抗(330Ω) --- LED --- GND
#       ${u(p.button)} --- ボタン --- GND
import random
import time
from machine import Pin

led = Pin(${p.led}, Pin.OUT)
button = Pin(${p.button}, Pin.IN, Pin.PULL_UP)
best = 9999
for turn in range(5):
    led.off()
    print("用意…")
    time.sleep_ms(random.randint(1500, 4000))
    led.on()
    start = time.ticks_ms()
    while button.value() == 1:
        pass
    score = time.ticks_diff(time.ticks_ms(), start)
    if score < 50:
        print("早すぎ！ 光ってから押してね")
    else:
        print("記録", score, "ミリ秒")
        best = min(best, score)
    while button.value() == 0:
        time.sleep_ms(20)
print("いちばん速い記録", best)
led.off()
`},
{name:"ストップウォッチ",code:`# ボタンで始めて、もう一度押すと止まる
# 配線: ${u(p.button)} --- ボタン --- GND
import time
from machine import Pin

button = Pin(${p.button}, Pin.IN, Pin.PULL_UP)

def wait_press():
    while button.value() == 1:
        time.sleep_ms(5)
    time.sleep_ms(30)
    while button.value() == 0:
        time.sleep_ms(5)

while True:
    print("ボタンを押すとスタート")
    wait_press()
    start = time.ticks_ms()
    print("スタート！")
    wait_press()
    ms = time.ticks_diff(time.ticks_ms(), start)
    print(ms / 1000, "秒")
`},
{name:"カウントダウンタイマー",code:`# 10秒数えて、音で知らせる
# 配線: ${u(p.buzzer)} --- 圧電ブザー --- GND（なくても数字は出る）
import music
from time import sleep

for i in range(10, 0, -1):
    print("あと", i)
    sleep(1)
music.play(${p.buzzer}, "C5:0.5 R:0.5 C5:0.5 R:0.5 C5:2")
`});
 if(b.radio)list.push(
{name:"Webページを読む（Wi-Fi）",code:`# 登録したWi-Fiにつないで、Webページを読む
# 先に「書き込み・Wi-Fi」でWi-Fiを登録しておく
import requests
import wifi

lan = wifi.connect()
print("IPアドレス", lan.ifconfig()[0])

page = requests.get("http://example.com/")
print("返事の番号", page.status_code)
print(page.text[:100])
page.close()
`},
{name:"時計（Wi-Fi）",code:`# インターネットで時計を合わせる
# 先に「書き込み・Wi-Fi」でWi-Fiを登録しておく
import ntptime
import time
import wifi

wifi.connect()
ntptime.settime()
while True:
    now = time.localtime(time.time() + 9 * 3600)  # 日本は9時間進んでいる
    print("%d:%02d:%02d" % (now[3], now[4], now[5]))
    time.sleep(1)
`},
{name:"スマホでLED（Wi-Fi）",code:`# 同じWi-Fiのスマホから、ブラウザでLEDを操作する
# 先に「書き込み・Wi-Fi」でWi-Fiを登録しておく
# 配線: ${u(p.led)} --- 抵抗(330Ω) --- LED --- GND
import wifi
from machine import Pin
from webserver import Server

led = Pin(${p.led}, Pin.OUT)
lan = wifi.connect()
page = "<h1>LED</h1><a href='/on'>ON</a> <a href='/off'>OFF</a>"

def home():
    return page

def on():
    led.on()
    return page

def off():
    led.off()
    return page

app = Server(80)
app.route("/", home)
app.route("/on", on)
app.route("/off", off)
print("http://" + lan.ifconfig()[0] + "/")
app.run()
`},
{name:"センサーをスマホで見る（Wi-Fi）",code:`# 同じWi-Fiのスマホから、センサーの値を見る
# 先に「書き込み・Wi-Fi」でWi-Fiを登録しておく
# 配線: センサーの出力 --- ${u(b.a)}（3.3Vまで）
import wifi
from machine import ADC, Pin
from webserver import Server

sensor = ADC(Pin(${b.a}))
lan = wifi.connect()

def home():
    percent = sensor.read_u16() * 100 // 65535
    return "<meta http-equiv='refresh' content='2'><h1>" + str(percent) + " %</h1>"

app = Server(80)
app.route("/", home)
print("http://" + lan.ifconfig()[0] + "/")
app.run()
`});
 return list;
}

const keywords="and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield".split(" ");
const cache=new Map();
// The completion data for a board; the UNO's is the base itself.
function dataset(id){
 const b=boards[id];if(!b?.pins)return base;
 if(cache.has(id))return cache.get(id);
 const modules={...micro,...(b.radio?wireless:{})},samples=samplesOf(id),of=name=>samples.find(x=>x.name.startsWith(name)).code;
 const p=b.use,io=b.pins.map(n=>value(n,(b.analog.includes(n)?"アナログ入力もできる":"")+(b.inputOnly?.includes(n)?"・入力だけ":"")));
 const led=value(b.ledPin,"基板のLED"),pin=(...first)=>[...first.map(n=>io.find(x=>x.name===String(n))).filter(Boolean),...io.filter(x=>!first.includes(Number(x.name)))];
 const wrap=rows=>rows.map(x=>({...x,name:"Pin("+x.name+")",imports:[["machine","Pin"]]})),made=wrap(pin(p.led)),seconds=base.values.sleep,ms=base.values.sleep_ms;
 const values={...base.values,
  Pin:[[...(b.rgb?[]:[led]),...pin().filter(x=>x.name!==b.ledPin)],...base.values.Pin.slice(1)],ADC:[wrap(b.analog.map(n=>value(n,"アナログ入力")))],PWM:[made],Servo:[pin(p.servo)],NeoPixel:[wrap(pin(p.strip)),base.values.NeoPixel[1]],
  tone:[pin(p.buzzer),...base.values.tone.slice(1)],play:[pin(p.buzzer),...base.values.play.slice(1)],dht11:[pin(p.dht)],dht22:[pin(p.dht)],distance:[pin(p.trig),pin(p.echo)],
  sleep:seconds,sleep_ms:ms,I2C:[[value(0,""),value(1,"")]],SPI:[[value(1,"")]],UART:[[value(1,"")],base.values.UART[1]],DAC:[],"Pin.on":[]};
 const code=(name,label,description,sample)=>{
  // A sample without its comments and imports; those are added where they go.
  const imports=[],body=[];
  for(const line of of(sample).split("\n")){
   const m=line.match(/^from (\w+) import (.+)$/),i=line.match(/^import (\w+)$/);
   if(m)for(const x of m[2].split(", "))imports.push([m[1],x]);else if(i)imports.push([i[1]]);else if(!line.startsWith("#"))body.push(line);
  }
  return snippet(name,label,description,body.join("\n").trim(),imports);
 };
 const ready=[
  code("blink","LEDを点滅","内蔵LEDをくり返し光らせる 点滅 ちかちか","LEDを点滅"),
  snippet("parallel","同時に動かす（asyncio）","2つの仕事を同時に進める 並行 並列 平行",'async def first():\n    while True:\n        print("«1つめ»")\n        await asyncio.sleep_ms(500)\n\nasync def second():\n    while True:\n        print("2つめ")\n        await asyncio.sleep_ms(1200)\n\nasync def main():\n    await asyncio.gather(first(), second())\n\nasyncio.run(main())',[["asyncio"]]),
  snippet("thread","スレッドを始める","別のスレッドで関数を動かす 並行 並列 平行",'def work():\n    for i in range(5):\n        print("別の仕事", i)\n        sleep_ms(300)\n\n_thread.start_new_thread(«work», ())',[["_thread"],["time","sleep_ms"]]),
  code("button","ボタンでLED","ボタンを押している間だけ光らせる スイッチ","ボタンでLED"),
  code("sensor","センサーの値","値をくり返し表示する アナログ","センサーの値"),
  code("fade","明るさを変える","LEDをだんだん明るくする 調光","LEDの明るさ"),
  code("servo","サーボを動かす","角度を変えて動かす モーター","サーボ"),
  code("music","メロディーを鳴らす","圧電ブザーで曲を鳴らす 音 音楽","メロディー"),
  code("rainbow","カラーLEDを光らせる","NeoPixelのLEDテープ 色","カラーLED"),
  code("temperature","温度と湿度","DHT11で温度と湿度を測る センサー","温度計"),
  code("distance","距離を測る","超音波センサーで距離を測る","距離"),
  ...(b.radio?[code("wifi","登録したWi-Fiでページを読む","ルーターへ接続する 無線","Webページ"),code("clock","時計","インターネットで時計を合わせて表示する 時刻 無線","時計"),code("web","Webページを公開","スマホから開けるページを作る 無線 サーバー","スマホ")]:[])
 ];
 const auto=[...modules.machine.filter(x=>x.name!=="freq"&&x.name!=="reset").map(x=>["machine",x.name]),...["sleep","sleep_ms","ticks_ms","ticks_diff"].map(x=>["time",x]),["neopixel","NeoPixel"],["servo","Servo"],["random","randint"],...(b.radio?[["webserver","Server"]]:[]),...Object.keys(modules).filter(x=>!["machine","time","servo","neopixel","webserver"].includes(x)).map(x=>[x])];
 const parts={led:b.ledPin==='"LED"'||!b.rgb?b.led:"Pin("+p.led+", Pin.OUT)",button:"Pin("+p.button+", Pin.IN, Pin.PULL_UP)",servo:"Servo("+p.servo+")",sensor:"ADC(Pin("+b.a+"))",pwm:"PWM(Pin("+p.led+"), freq=1000)",strip:"NeoPixel(Pin("+p.strip+"), 8)",tuple:true,formats:true};
 const data={...base,parts,partModules:{machine:["Pin","ADC","PWM"],servo:["Servo"],neopixel:["NeoPixel"]},builtins,modules,moduleHelp:{...base.moduleHelp,...help},types,results,values,snippets:{...base.snippets,uno:[...ready,...base.snippets.py]},autoImports:{...base.autoImports,uno:auto}};
 cache.set(id,data);return data;
}
const api={boards,keywords,fits,dataset,samples:id=>boards[id]?.pins?samplesOf(id):null};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteBoards=api;
})(globalThis);

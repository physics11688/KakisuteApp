"use strict";
// Ready-made Arduino programs. Every one runs on the board as it is.
globalThis.KakisuteSamples=[
{name:"LEDを点滅",code:`# 基板のLEDを点滅させる（配線なし）
from machine import Pin
from time import sleep_ms

led = Pin(13, Pin.OUT)
while True:
    led.toggle()
    sleep_ms(500)
`},
{name:"文字を流す（配線なし）",code:`# 基板のLEDに文字と絵を出す（配線なし）
import matrix
from time import sleep_ms

heart = "000 330 7f8 7f8 3f0 1e0 0c0 000"
while True:
    matrix.show("HELLO UNO")
    for i in range(3):
        matrix.image(heart)
        sleep_ms(400)
        matrix.clear()
        sleep_ms(200)
`},
{name:"ボタンでLED",code:`# ボタンを押している間だけLEDをつける
# 配線: D2 --- ボタン --- GND
from machine import Pin
from time import sleep_ms

led = Pin(13, Pin.OUT)
button = Pin(2, Pin.IN, Pin.PULL_UP)
while True:
    if button.value() == 0:
        led.on()
    else:
        led.off()
    sleep_ms(20)
`},
{name:"LEDの明るさ",code:`# LEDをふわっと明るくしたり暗くしたりする
# 配線: D9 --- 抵抗(330Ω) --- LEDの長い足、短い足 --- GND
from machine import PWM
from time import sleep_ms

led = PWM(9)
while True:
    for level in range(0, 65536, 1024):
        led.duty_u16(level)
        sleep_ms(15)
    for level in range(65535, -1, -1024):
        led.duty_u16(level)
        sleep_ms(15)
`},
{name:"センサーの値を見る",code:`# 可変抵抗や明るさセンサーの値を表示する
# 配線: 5V --- 可変抵抗の両端 --- GND、真ん中の足 --- A0
from machine import ADC
from time import sleep_ms

sensor = ADC(14)
while True:
    value = sensor.read_u16()
    print("値", value, "割合", value * 100 // 65535)
    sleep_ms(500)
`},
{name:"サーボを動かす",code:`# サーボモーターを左右に動かす
# 配線: 信号線 --- D9、電源は外部5V、GNDはArduinoとつなぐ
from machine import Servo
from time import sleep_ms

servo = Servo(9)
for angle in [0, 90, 180, 90]:
    servo.write(angle)
    print("角度", angle)
    sleep_ms(1000)
servo.detach()
`},
{name:"メロディー",code:`# きらきら星を鳴らす
# 配線: D8 --- 圧電ブザー --- GND
import music

music.play(8, "C4 C4 G4 G4 A4 A4 G4:2")
music.play(8, "F4 F4 E4 E4 D4 D4 C4:2")
`},
{name:"カラーLEDテープ",code:`# 光が流れるLEDテープ（NeoPixel）
# 配線: DIN --- D6、5V、GND。LEDが多いときは外部電源を使う
from neopixel import NeoPixel
from time import sleep_ms

count = 8
strip = NeoPixel(6, count)
colors = [(60, 0, 0), (40, 30, 0), (0, 60, 0), (0, 0, 60)]
while True:
    for color in colors:
        for i in range(count):
            strip.fill(0, 0, 0)
            strip[i] = color
            strip.write()
            sleep_ms(60)
`},
{name:"温度計（DHT11）",code:`# 温度を測って、基板のLEDに出す
# 配線: センサーの DATA --- D2、VCC --- 5V、GND --- GND
import matrix
import sensor
from time import sleep_ms

while True:
    try:
        data = sensor.dht11(2)
        print("温度", data[0], "湿度", data[1])
        matrix.show(int(data[0]))
    except OSError:
        print("読めませんでした。配線を確認してください")
    sleep_ms(2000)
`},
{name:"距離を測る",code:`# 超音波センサー（HC-SR04）で距離を測り、近いと音を鳴らす
# 配線: Trig --- D7、Echo --- D8、VCC --- 5V、GND --- GND
#       ブザー --- D9 と GND
import music
import sensor
from time import sleep_ms

while True:
    cm = sensor.distance(7, 8)
    if cm == None:
        print("何もありません")
    else:
        print(cm, "cm")
        if cm < 20:
            music.tone(9, 880, 50)
    sleep_ms(200)
`},
{name:"センサーの平均",code:`# 5回測った平均を出す（関数とリストの練習）
# 配線: センサーの出力 --- A0
from machine import ADC
from time import sleep_ms

sensor = ADC(14)

def measure(times):
    values = []
    for i in range(times):
        values.append(sensor.read_u16())
        sleep_ms(20)
    return sum(values) // len(values)

print("平均", measure(5))
`},
{name:"Wi-Fiにつなぐ",code:`# 登録したWi-Fiにつないで、Webページを読む
# 先に「書き込み・Wi-Fi」でWi-Fiを登録しておく
import network
import requests

wifi = network.WLAN(network.STA_IF)
wifi.active(True)
wifi.connect()
print("IPアドレス", wifi.ifconfig()[0])

page = requests.get("http://example.com/")
print("返事の番号", page.status_code)
page.close()
`},
{name:"時計（Wi-Fi）",code:`# インターネットで時計を合わせ、基板のLEDに時刻を流す
# 先に「書き込み・Wi-Fi」でWi-Fiを登録しておく
import matrix
import network
import time

wifi = network.WLAN(network.STA_IF)
wifi.active(True)
wifi.connect()
time.sync()

def two(n):
    if n < 10:
        return "0" + str(n)
    return str(n)

while True:
    now = time.localtime()
    matrix.show(two(now[3]) + ":" + two(now[4]))
    time.sleep(1)
`},
{name:"スマホでLED（Wi-Fi）",code:`# スマホのブラウザからLEDを操作する
# 1. 下のパスワードを変えて実行する
# 2. スマホのWi-Fiで MyArduino につなぐ
# 3. 表示されたアドレスを http:// を付けて開く
import network
from machine import Pin
from webserver import Server

led = Pin(13, Pin.OUT)
ap = network.WLAN(network.AP_IF)
ap.active(True)
ap.start_ap("MyArduino", "change-me-123")
print("http://" + ap.ifconfig()[0] + "/")

page = "<h1>LED</h1><a href='/on'>ON</a> <a href='/off'>OFF</a>"

def home():
    return page

def turn_on():
    led.on()
    return page

def turn_off():
    led.off()
    return page

app = Server(80)
app.route("/", home)
app.route("/on", turn_on)
app.route("/off", turn_off)
app.run()
`},
{name:"信号機",code:`# 青・黄・赤のLEDを順番につける
# 配線: D10 青、D11 黄、D12 赤。どれも 抵抗(330Ω) --- LED --- GND
from machine import Pin
from time import sleep

blue = Pin(10, Pin.OUT)
yellow = Pin(11, Pin.OUT)
red = Pin(12, Pin.OUT)

def light(lamp, seconds):
    lamp.on()
    sleep(seconds)
    lamp.off()

while True:
    light(blue, 3)
    light(yellow, 1)
    light(red, 3)
`},
{name:"はねるボール（配線なし）",code:`# 基板のLEDの上で、点がはね返る（配線なし）
import matrix
from time import sleep_ms

x = 0
y = 0
dx = 1
dy = 1
while True:
    matrix.clear()
    matrix.pixel(x, y, 1)
    if x + dx < 0 or x + dx > 11:
        dx = -dx
    if y + dy < 0 or y + dy > 7:
        dy = -dy
    x += dx
    y += dy
    sleep_ms(80)
`},
{name:"パラパラまんが（配線なし）",code:`# 2枚の絵を入れかえて、動いているように見せる（配線なし）
# 絵は「🎨 絵を描く」で作れる
import matrix
from time import sleep_ms

smile = "000 108 108 000 204 108 0f0 000"
blink = "000 000 39c 000 204 108 0f0 000"
while True:
    matrix.image(smile)
    sleep_ms(1500)
    matrix.image(blink)
    sleep_ms(200)
`},
{name:"虹色のLEDテープ",code:`# LEDテープの色を、虹のように少しずつ変える（NeoPixel）
# 配線: DIN --- D6、5V、GND。LEDが多いときは外部電源を使う
from neopixel import NeoPixel
from time import sleep_ms

count = 8
strip = NeoPixel(6, count)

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
# 配線: D8 --- 圧電ブザー --- GND
import music

for i in range(6):
    music.tone(8, 960, 600)
    music.tone(8, 770, 600)
`},
{name:"ボタンでピアノ",code:`# 3つのボタンで ド・レ・ミ を鳴らす
# 配線: D2・D3・D4 --- ボタン --- GND、D8 --- 圧電ブザー --- GND
import music
from machine import Pin
from time import sleep_ms

do = Pin(2, Pin.IN, Pin.PULL_UP)
re = Pin(3, Pin.IN, Pin.PULL_UP)
mi = Pin(4, Pin.IN, Pin.PULL_UP)
while True:
    if do.value() == 0:
        music.tone(8, 262)
    elif re.value() == 0:
        music.tone(8, 294)
    elif mi.value() == 0:
        music.tone(8, 330)
    else:
        music.stop()
    sleep_ms(20)
`},
{name:"棒グラフで見る",code:`# センサーの値を、基板のLEDの棒の長さで表す
# 配線: 5V --- 可変抵抗の両端 --- GND、真ん中の足 --- A0
import matrix
from machine import ADC
from time import sleep_ms

sensor = ADC(14)
while True:
    length = sensor.read_u16() * 13 // 65536
    for x in range(12):
        for y in range(2, 6):
            matrix.pixel(x, y, x < length)
    sleep_ms(50)
`},
{name:"暗くなるとつくライト",code:`# まわりが暗くなると、自動でLEDをつける
# 配線: 5V --- 明るさセンサー(CdS) --- A0 --- 抵抗(10kΩ) --- GND
from machine import ADC, Pin
from time import sleep_ms

sensor = ADC(14)
led = Pin(13, Pin.OUT)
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
# 配線: SDA --- A4、SCL --- A5、電源、GND
from machine import I2C

bus = I2C(0)
found = bus.scan()
print("見つけた数", len(found))
for address in found:
    print("番号", address)
`},
{name:"つまみでサーボ",code:`# つまみを回した分だけ、サーボが動く
# 配線: 可変抵抗の真ん中 --- A0（両端は5VとGND）
#       サーボの信号線 --- D9、電源は外部5V、GNDはArduinoとつなぐ
from machine import ADC, Servo
from time import sleep_ms

knob = ADC(14)
servo = Servo(9)
while True:
    servo.write(knob.read_u16() * 180 // 65535)
    sleep_ms(20)
`},
{name:"電子サイコロ",code:`# ボタンを押すと、1から6のどれかが出る
# 配線: D2 --- ボタン --- GND
import matrix
from machine import Pin
from time import sleep_ms

button = Pin(2, Pin.IN, Pin.PULL_UP)
number = 1
matrix.show("?")
while True:
    # 待つ間に数を速く回すので、いつ押すかで目が変わる
    number = number % 6 + 1
    if button.value() == 0:
        print("出た目", number)
        matrix.show(number)
        sleep_ms(300)
        while button.value() == 0:
            sleep_ms(20)
`},
{name:"反射神経ゲーム",code:`# 基板のLEDが光ったら、すぐボタンを押す
# 配線: D2 --- ボタン --- GND
import matrix
import time
from machine import Pin

button = Pin(2, Pin.IN, Pin.PULL_UP)
best = 9999
for turn in range(5):
    matrix.clear()
    print("用意…")
    time.sleep_ms(1500 + time.ticks_ms() % 2000)
    matrix.fill(1)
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
matrix.clear()
`},
{name:"ストップウォッチ",code:`# ボタンで始めて、もう一度押すと止まる
# 配線: D2 --- ボタン --- GND
import time
from machine import Pin

button = Pin(2, Pin.IN, Pin.PULL_UP)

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
# 配線: D8 --- 圧電ブザー --- GND（なくても数字は出る）
import matrix
import music
from time import sleep

for i in range(10, 0, -1):
    print("あと", i)
    matrix.show(i)
    sleep(1)
matrix.show("0")
music.play(8, "C5:0.5 R:0.5 C5:0.5 R:0.5 C5:2")
`},
{name:"センサーをスマホで見る（Wi-Fi）",code:`# 同じWi-Fiのスマホから、センサーの値を見る
# 先に「書き込み・Wi-Fi」でWi-Fiを登録しておく
# 配線: センサーの出力 --- A0
import network
from machine import ADC
from webserver import Server

sensor = ADC(14)
wifi = network.WLAN(network.STA_IF)
wifi.active(True)
wifi.connect()
print("http://" + wifi.ifconfig()[0] + "/")

# 2秒ごとに開き直すページ。/value の数を中に出す
page = "<meta http-equiv='refresh' content='2'><h1>Sensor (%)</h1><iframe src='/value'></iframe>"

def home():
    return page

def value():
    return sensor.read_u16() * 100 // 65535

app = Server(80)
app.route("/", home)
app.route("/value", value)
app.run()
`}
];
// The menu's groups, by the names above and in boards.js.
const sampleGroups=[["光らせる",/LED|信号|文字を流|ボール|まんが|虹/],["音を出す",/メロディー|サイレン|ピアノ/],["はかる",/センサー|温度|距離|グラフ|ライト|部品/],["動かす",/サーボ/],["作品・ゲーム",/サイコロ|ゲーム|ストップ|カウント/],["同時に動かす・記録する",/asyncio|スレッド|タイマー|ファイル/]];
globalThis.KakisuteSampleGroup=name=>/Wi-Fi/.test(name)?"Wi-Fi":/asyncio|スレッド|決まった/.test(name)?"同時に動かす・記録する":(sampleGroups.find(x=>x[1].test(name))??["その他"])[0];
globalThis.KakisuteSampleGroups=[...sampleGroups.map(x=>x[0]),"その他","Wi-Fi"];
if(typeof module!=="undefined"&&module.exports)module.exports=globalThis.KakisuteSamples;

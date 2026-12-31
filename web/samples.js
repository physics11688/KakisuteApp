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
`}
];
if(typeof module!=="undefined"&&module.exports)module.exports=globalThis.KakisuteSamples;

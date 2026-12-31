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

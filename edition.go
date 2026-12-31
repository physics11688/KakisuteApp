//go:build !unoos

package main

import "embed"

// The general editor. Build with -tags unoos for the Arduino edition.
const (
	arduinoEdition = false
	productName    = "書き捨て.app"
	settingsFolder = "Kakisute"
)

var firmwareImage, editionIcon []byte
var bundle embed.FS // empty
var firmwareVersion, licenses string

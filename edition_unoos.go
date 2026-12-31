//go:build unoos

package main

import "embed"

// The editor that ships with UnoOS: Arduino only, with the firmware inside.
// UnoOS's tools/build_app.py fills the bundle folder.
const (
	arduinoEdition = true
	productName    = "UnoOS"
	settingsFolder = "UnoOS"
)

//go:embed bundle/firmware.bin
var firmwareImage []byte

// The other boards' firmware, compressed.
//
//go:embed bundle
var bundle embed.FS

//go:embed bundle/version.txt
var firmwareVersion string

//go:embed bundle/licenses.txt
var licenses string

//go:embed bundle/icon.svg
var editionIcon []byte

package remote

import (
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
)

// Saved is what this PC knows about boards: the address of the last one, and the
// keys by salt. The passphrase itself is never stored.
type Saved struct {
	Address string            `json:"address"`
	Keys    map[string]string `json:"keys"`
}

// Replaced in tests.
var savedPath = func() (string, error) {
	base, err := os.UserConfigDir()
	return filepath.Join(base, "UnoOS", "remote.json"), err
}

func Load() Saved {
	var s Saved
	if path, err := savedPath(); err == nil {
		if data, err := os.ReadFile(path); err == nil {
			json.Unmarshal(data, &s)
		}
	}
	if s.Keys == nil {
		s.Keys = map[string]string{}
	}
	return s
}

func (s Saved) store() error {
	path, err := savedPath()
	if err != nil {
		return err
	}
	if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return err
	}
	data, err := json.MarshalIndent(s, "", " ")
	if err != nil {
		return err
	}
	temporary := path + ".new"
	if err = os.WriteFile(temporary, data, 0600); err != nil {
		return err
	}
	return os.Rename(temporary, path)
}

// Remember keeps a key and, unless it is empty, the board's address.
func Remember(address string, salt, key []byte) error {
	s := Load()
	s.Keys[hex.EncodeToString(salt)] = hex.EncodeToString(key)
	if address != "" {
		s.Address = address
	}
	return s.store()
}

// Key returns the stored key for a board, or nil.
func (s Saved) Key(salt []byte) []byte {
	key, err := hex.DecodeString(s.Keys[hex.EncodeToString(salt)])
	if err != nil || len(key) != 32 {
		return nil
	}
	return key
}

// Open connects with a key this PC already has.
func Open(address string) (*Conn, error) {
	return Dial(address, func(salt []byte) ([]byte, error) {
		if key := Load().Key(salt); key != nil {
			return key, nil
		}
		return nil, errUnknown
	})
}

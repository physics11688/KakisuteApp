//go:build !windows

package main

func colours() func() { return func() {} }

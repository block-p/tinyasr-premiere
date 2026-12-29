#!/bin/sh
case "$*" in
 *"crate-name tinyasr_premiere "*) exec "$@" -C link-arg=-Wl,-headerpad,0x1000 -L "framework=$PWD/packaging/cross";;
 *) exec "$@";;
esac

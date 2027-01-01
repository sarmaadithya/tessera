#!/bin/bash
# Fetches what voice control needs into build/voice-<system>: the listening program (sherpa-onnx), the speech model
# (Moonshine, English) and the speech finder (Silero VAD), with their licences. Every file is checked against a known sum.
#   bash scripts/get-voice.sh mac | win | linux
set -euo pipefail
cd "$(dirname "$0")/.."; V=2.0.4; M=sherpa-onnx-moonshine-base-en-quantized-2026-02-27; A=https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models
case "${1:-}" in
  mac) P=sherpa-onnx-darwin-arm64; S='sha512-s4NckU2HXB+cdWVELMnSGcTEzPUXB4lHGipESIuCWnUdsLWE68YmGuxczykgaWqci5uHFp2Szd19YRcjsSAv4Q==' ;;
  win) P=sherpa-onnx-win-x64; S='sha512-Lf1A2KpglbuiGpGDZYmZmsCmo52VzpKJD/3UU2ZGbva1vx2SdrOy6regSTJEJ5+qLS+eyJTYZ6O78gwWNFPR3g==' ;;
  linux) P=sherpa-onnx-linux-x64; S='sha512-jN2ZD8zg7WNLJtE9+qBytyQ6okyppEEfnjOZYE2dRQL1fLlfCwpA94y2W1RoF99dI6KxYHanvWILIqs0jsRSBQ==' ;;
  *) echo 'Which system? mac, win or linux'; exit 1 ;;
esac
C=build/voice-download; D=build/voice-$1; mkdir -p $C; rm -rf $D; mkdir -p $D/model $D/node_modules $D/licences
sum() { local is; is="sha512-$(openssl dgst -sha512 -binary "$1" | openssl base64 -A)"; [ "$is" = "$2" ] || { echo "Wrong checksum: $1"; rm -f "$1"; exit 1; }; }
sum256() { local is; is=$(openssl dgst -sha256 -r "$1" | cut -d' ' -f1); [ "$is" = "$2" ] || { echo "Wrong checksum: $1"; exit 1; }; }
npm_part() { local f=$C/$1-$V.tgz; [ -f "$f" ] || curl -fsSL -o "$f" "https://registry.npmjs.org/$1/-/$1-$V.tgz"; sum "$f" "$2"; mkdir -p "$D/node_modules/$1"; tar xzf "$f" -C "$D/node_modules/$1" --strip-components 1; }
npm_part sherpa-onnx-node 'sha512-VAwp1vsgjFH7k9OyLiAldKujzEGW7fUqXxBLgYfxIA4nQoJL5sHbpuMA+xfT0bo6XIIlOMPQUMTHaVR96++BhA=='
npm_part $P "$S"
[ -d $C/$M ] || { curl -fsSL -o $C/m.tar.bz2 "$A/$M.tar.bz2"; tar xjf $C/m.tar.bz2 -C $C; rm $C/m.tar.bz2; }
[ -f $C/silero_vad.onnx ] || curl -fsSL -o $C/silero_vad.onnx "$A/silero_vad.onnx"
cp $C/$M/{LICENSE,encoder_model.ort,decoder_model_merged.ort,tokens.txt} $D/model/; cp $C/silero_vad.onnx $D/; cp scripts/voice-licences/* $D/licences/; cp $C/$M/LICENSE $D/licences/moonshine.txt
sum256 $D/model/encoder_model.ort 7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf
sum256 $D/model/decoder_model_merged.ort d9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d
sum256 $D/model/tokens.txt 2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049
sum256 $D/silero_vad.onnx 9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6
echo "$D: $(du -sh $D | cut -f1)"

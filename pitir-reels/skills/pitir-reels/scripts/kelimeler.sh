#!/usr/bin/env bash
# Kullanım: kelimeler.sh <ses-veya-video> <proje-klasörü>
# Sesi Whisper (large-v3-turbo, Türkçe) ile kelime kelime çözer ve
# <proje>/assets/transcript.json (HyperFrames formatı) + transcript.srt yazar.
# <proje>/assets/vo/metin.txt varsa (ya da METIN=...) kelimeler o metne hizalanır.
set -euo pipefail
IN="$1"; PROJ="$2"
MODEL="${WHISPER_MODEL:-}"
if [ -z "$MODEL" ]; then
  for m in /opt/whisper-models/ggml-large-v3-turbo.bin "$HOME/whisper-models/ggml-large-v3-turbo.bin" \
           "$(brew --prefix 2>/dev/null)/share/whisper-cpp/ggml-large-v3-turbo.bin"; do
    [ -f "$m" ] && MODEL="$m" && break
  done
fi
[ -f "${MODEL:-}" ] || { echo "Whisper modeli bulunamadı; WHISPER_MODEL=/yol/ggml-large-v3-turbo.bin ver"; exit 1; }
mkdir -p "$PROJ/assets"
TMP=$(mktemp -d)
ffmpeg -nostdin -v error -y -i "$IN" -ar 16000 -ac 1 -c:a pcm_s16le "$TMP/ses.wav"
whisper-cli -m "$MODEL" -f "$TMP/ses.wav" -l tr -ml 1 -sow -oj -of "$TMP/w" >/dev/null 2>&1
METIN="${METIN:-$PROJ/assets/vo/metin.txt}"   # okunan metin varsa Whisper ona hizalanır
if [ -f "$METIN" ]; then
  python3 "$(dirname "$0")/kelimeler.py" "$TMP/w.json" "$PROJ/assets/transcript.json" "$PROJ/assets/transcript.srt" "$METIN"
else
  python3 "$(dirname "$0")/kelimeler.py" "$TMP/w.json" "$PROJ/assets/transcript.json" "$PROJ/assets/transcript.srt"
fi
rm -rf "$TMP"

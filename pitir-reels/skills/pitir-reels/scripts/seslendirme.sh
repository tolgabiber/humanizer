#!/usr/bin/env bash
# GEÇİCİ Türkçe seslendirme (espeak-ng, robotik). Kullanıcının kendi kaydı yoksa, onay alınarak kullanılır.
# Kullanım: seslendirme.sh <proje> [hiz=172]
#   <proje>/assets/vo/metin.txt: her satır bir cümle -> <proje>/assets/seslendirme.wav
# Cümleler ayrı okunur, aralarına 0.3 sn boşluk girer, başa 0.4 sn.
set -euo pipefail
P="$1"; HIZ="${2:-172}"; VO="$P/assets/vo"
command -v espeak-ng >/dev/null || { echo "espeak-ng yok (Mac: brew install espeak-ng, Linux: apt-get install espeak-ng)"; exit 1; }
cd "$VO"
ffmpeg -nostdin -v error -y -f lavfi -i anullsrc=r=48000:cl=mono -t 0.3 gap.wav
ffmpeg -nostdin -v error -y -f lavfi -i anullsrc=r=48000:cl=mono -t 0.4 lead.wav
echo "file 'lead.wav'" > list.txt
n=0
while IFS= read -r satir || [ -n "$satir" ]; do   # Mac'teki bash 3.2 ile de çalışır (mapfile yok)
  [ -z "${satir//[[:space:]]/}" ] && continue
  n=$((n+1))
  espeak-ng -v tr -s "$HIZ" -p 55 -w "s$n.raw.wav" "$satir"
  # -nostdin şart: yoksa ffmpeg döngünün okuduğu metni yutar
  ffmpeg -nostdin -v error -y -i "s$n.raw.wav" -ar 48000 -ac 1 "s$n.wav" && rm "s$n.raw.wav"
  printf "file 's%d.wav'\nfile 'gap.wav'\n" "$n" >> list.txt
done < metin.txt
ffmpeg -nostdin -v error -y -f concat -safe 0 -i list.txt \
  -af "highpass=f=90,acompressor=threshold=-20dB:ratio=3,loudnorm=I=-16:TP=-1.5" -ar 48000 ../seslendirme.wav
printf "seslendirme.wav: %.1f sn\n" "$(ffprobe -v error -show_entries format=duration -of csv=p=0 ../seslendirme.wav)"

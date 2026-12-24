#!/usr/bin/env bash
# Setter sammen filmene: bash film/kilde/klipp.sh <bilder fra tegn.mjs> <råfiler> <ferdige filmer> [film]
# Råfilene (Kling-klipp, stemmer, musikk og lyder) ligger ikke i git. Se film/README.md.
set -euo pipefail
B=$1; R=$2; U=$3; BARE=${4:-}; mkdir -p "$U"
V="-c:v libx264 -preset medium -crf 19 -pix_fmt yuv420p -r 24 -c:a aac -b:a 160k -ar 48000 -movflags +faststart"
F="scale=1080:1920,setsar=1,format=yuv420p"

# stemme <inngang> <fra> <til> <plassering i sekunder> <navn> [ekstra filter]
stemme() { echo "[$1:a]atrim=$2:$3,asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.02,areverse,afade=t=in:d=0.04,areverse${6:+,$6},adelay=$(awk "BEGIN{print int($4*1000)}"):all=1[$5];"; }
# tekst <forrige lag> <inngang> <fra> <til> <nytt lag>
tekst() { echo "[$1][$2:v]overlay=enable='between(t,$3,$4)'[$5];"; }
# miks <antall> <lengde> <spor...>
miks() { local n=$1 l=$2; shift 2; echo "$*amix=inputs=$n:normalize=0:duration=longest,apad,atrim=0:$l,loudnorm=I=-15:TP=-1.5:LRA=11,alimiter=limit=0.75:level=0,aresample=48000[lyd]"; }

varm() {
  local f=""
  f+="[0:v]trim=0:5,setpts=PTS-STARTPTS,fps=24,$F[a];[1:v]fps=24,$F[b];[2:v]trim=0.4:4.4,setpts=PTS-STARTPTS,fps=24,$F[c];"
  f+="[3:v]trim=0:6.8,setpts=PTS-STARTPTS,fps=24,$F[d];[4:v]fps=24,$F[e];[a][b][c][d][e]concat=n=5:v=1:a=0[r];"
  f+="[r][16:v]overlay=enable='lt(t,5)+between(t,8.4,19.19)'[k0];"
  f+=$(tekst k0 5 0.25 1.95 k1; tekst k1 6 2.05 3.45 k2; tekst k2 7 3.55 4.99 k3; tekst k3 8 8.9 10.9 k4; tekst k4 9 13.1 14.95 k5; tekst k5 10 15.1 16.95 k6; tekst k6 11 17.05 18.9 v)
  f+=$(stemme 12 0.27 2.05 0.25 s1; stemme 12 2.3 3.7 2.05 s2; stemme 12 3.9 4.95 3.55 s3; stemme 12 5.95 8.75 5.15 s4; stemme 12 9.15 11.25 8.72 s5
       stemme 12 11.78 14.35 19.4 s6; stemme 12 14.55 16.95 21.9 s7; stemme 12 17.4 19.8 24.6 s8
       stemme 13 0 5.6 13 s9 "highpass=f=220,lowpass=f=4200,volume=1.1")
  f+="[14:a]atrim=0:27.6,aresample=48000,volume=1.1,afade=t=in:d=0.6,afade=t=out:st=25.2:d=2.4[m];[15:a]aresample=48000,aformat=channel_layouts=stereo,volume=9[p];"
  f+=$(miks 11 27.6 "[s1][s2][s3][s4][s5][s6][s7][s8][s9][m][p]")
  ffmpeg -v error -y -i "$R/cw1.mp4" -framerate 12 -i "$B/telle/%04d.jpg" -i "$R/cw2.mp4" -i "$R/cw3.mp4" -framerate 12 -i "$B/slutt/%04d.jpg" \
    -i "$B/v1.png" -i "$B/v2.png" -i "$B/v3.png" -i "$B/v4.png" -i "$B/v5.png" -i "$B/v6.png" -i "$B/v7.png" \
    -i "$R/vw.mp3" -i "$R/g2.mp3" -i "$R/mw.mp3" -i "$R/sp.mp3" -i "$B/merkv.png" -filter_complex "$f" -map '[v]' -map '[lyd]' -t 27.6 $V "$U/varm-1900-matpakker.mp4"
}

plass() {
  local f=""
  f+="[0:v]trim=0:3,setpts=PTS-STARTPTS,fps=24,$F[a];[1:v]trim=0:3,setpts=PTS-STARTPTS,fps=24,$F[b];[2:v]trim=0:3,setpts=PTS-STARTPTS,fps=24,$F[c];"
  f+="[3:v]trim=0:5,setpts=PTS-STARTPTS,fps=24,$F[d];[4:v]fps=24,$F[e];[a][b][c][d][e]concat=n=5:v=1:a=0[r];[r][5:v]overlay=enable='lt(t,13.99)'[k0];"
  f+=$(tekst k0 6 0.5 2.95 k1; tekst k1 7 3.4 5.95 k2; tekst k2 8 6.4 8.95 k3; tekst k3 9 9.6 12.4 v)
  f+=$(stemme 10 0.2 1.95 0.55 s1; stemme 10 2.98 4.86 3.45 s2; stemme 10 5.72 7.66 6.45 s3; stemme 10 8.6 10.9 9.65 s4; stemme 10 11.85 14.9 14.3 s5; stemme 10 15.76 18.48 17.8 s6)
  f+="[11:a]atrim=0:22.5,aresample=48000,volume=1.1,afade=t=in:d=0.6,afade=t=out:st=20.3:d=2.2[m];"
  f+=$(miks 7 22.5 "[s1][s2][s3][s4][s5][s6][m]")
  ffmpeg -v error -y -i "$R/cj1.mp4" -i "$R/cj2.mp4" -i "$R/cj3.mp4" -i "$R/cj4.mp4" -framerate 12 -i "$B/plass/%04d.jpg" -i "$B/merkv.png" \
    -i "$B/p1.png" -i "$B/p2.png" -i "$B/p3.png" -i "$B/p4.png" -i "$R/vj.mp3" -i "$R/mw.mp3" \
    -filter_complex "$f" -map '[v]' -map '[lyd]' -t 22.5 $V "$U/varm-holder-av-plassen.mp4"
}

hvem() {
  local f=""
  # Hamsterne går i 12 bilder i sekundet, som i ekte stop motion.
  f+="[0:v]setpts=PTS*1.135,fps=12,fps=24,$F,trim=0:5.7,setpts=PTS-STARTPTS[a];[1:v]trim=0.9:4.7,setpts=PTS-STARTPTS,fps=12,fps=24,$F[b];"
  f+="[2:v]setpts=PTS*1.09,fps=12,fps=24,$F,trim=0:5.4,setpts=PTS-STARTPTS[c];[3:v]fps=24,$F[d];[a][b][c][d]concat=n=4:v=1:a=0[r];"
  f+="[r][12:v]overlay=enable='lt(t,14.89)'[k0];"
  f+=$(tekst k0 4 0.95 2.95 k1; tekst k1 5 4.35 5.65 k2; tekst k2 6 6.1 9.4 k3; tekst k3 7 9.9 12.3 k4; tekst k4 8 12.5 14.85 v)
  f+=$(stemme 9 0.1 2.05 1 s1; stemme 9 3.35 5.85 3 s2; stemme 9 7.3 10.1 6.1 s3; stemme 9 11.2 13.55 9.9 s4; stemme 9 14.6 16.75 12.5 s5; stemme 9 17.12 18.45 15.2 s6)
  f+="[10:a]atrim=0:18.5,aresample=48000,volume=0.42,afade=t=in:d=0.4,afade=t=out:st=16.8:d=1.7[m];[11:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.6,adelay=100:all=1[p];"
  f+=$(miks 8 18.5 "[s1][s2][s3][s4][s5][s6][m][p]")
  ffmpeg -v error -y -i "$R/cf1.mp4" -i "$R/cf2.mp4" -i "$R/cf3.mp4" -framerate 12 -i "$B/hvemslutt/%04d.jpg" \
    -i "$B/f1.png" -i "$B/f2.png" -i "$B/f3.png" -i "$B/f4.png" -i "$B/f5.png" -i "$R/vf.mp3" -i "$R/mf.mp3" -i "$R/sd.mp3" -i "$B/merkf.png" \
    -filter_complex "$f" -map '[v]' -map '[lyd]' -t 18.5 $V "$U/frekk-hvem-sendte-den.mp4"
}

# tegnet <bildemappe> <stemme> <lengde> <filnavn> <klipp i sekunder...>
tegnet() {
  local b=$1 s=$2 l=$3 n=$4 f="" spor="[s][m]" i=0; shift 4
  f+="[1:a]aresample=48000,aformat=channel_layouts=stereo[s];[2:a]aresample=48000,volume=0.38,afade=t=out:st=$(awk "BEGIN{print $l-1.6}"):d=1.6[m];[3:a]asplit=$#"
  for t in "$@"; do f+="[r$i]"; i=$((i+1)); done; f+=";"; i=0
  for t in "$@"; do f+="[r$i]aresample=48000,aformat=channel_layouts=stereo,volume=0.5,adelay=$(awk "BEGIN{print int($t*1000)}"):all=1[p$i];"; spor+="[p$i]"; i=$((i+1)); done
  f+=$(miks $((i+2)) "$l" "$spor")
  ffmpeg -v error -y -framerate 12 -i "$B/$b/%04d.jpg" -i "$R/$s" -i "$R/ma.mp3" -i "$R/st.mp3" -filter_complex "[0:v]fps=24,$F[v];$f" -map '[v]' -map '[lyd]' -t "$l" $V "$U/$n"
}
si() { tegnet si v5.mp3 18.6 frekk-si-det-med-en-hamster.mp4 3.84 5.76 7.44 9.2 11.12 12.56 14.72; }
bytt() { tegnet bytt v6.mp3 18.2 frekk-ikke-bytt-om.mp4 3.28 6.32 9.19 15.04; }

for x in ${BARE:-varm plass hvem si bytt}; do $x; done

#!/bin/sh
# Puts the mosh booth's files in mosh/media/. First from the hosted zip, then from the live site.
# If neither works the build stops, and Netlify keeps the current site up. Nothing to do if they're in the repo.
SRC="https://d2ol7oe51mr4n9.cloudfront.net/user_3GXewgWPmGtoqORgc2G8PdOlAVO/b81a6db3-d329-45f6-a19c-9291fb914968.zip"
LIVE="https://yuusef.com/mosh/media"
SUM="c6ce1392393933de79f43610b29013fe  mosh/media/tape.bin"
FILES="tape.bin tape.json tape-lite.mp4 song.m4a"
ok() { for f in $FILES; do [ -s "mosh/media/$f" ] || return 1; done; echo "$SUM" | md5sum -c - >/dev/null 2>&1; }

mkdir -p mosh/media
ok && { echo "mosh media: already here"; exit 0; }
curl -fsSL --retry 3 "$SRC" -o /tmp/mosh.zip && unzip -oq /tmp/mosh.zip -d mosh/media
ok && { echo "mosh media: from the zip"; exit 0; }
for f in $FILES; do curl -fsSL --retry 3 "$LIVE/$f" -o "mosh/media/$f"; done
ok && { echo "mosh media: from the live site"; exit 0; }
echo "mosh media: could not be fetched"; exit 1

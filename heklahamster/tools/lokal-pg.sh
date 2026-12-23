#!/bin/sh
# Starter en egen Postgres til lokal testing på port 5439, i en mappe utenfor prosjektet.
set -e
BIN=${PGBIN:-/usr/lib/postgresql/16/bin}; DIR=${HH_PGDIR:-/var/tmp/heklahamster-pg}
som() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/sh -c "$1"; else sh -c "$1"; fi; }
[ "$(id -u)" = 0 ] && mkdir -p "$DIR" && chown postgres "$DIR"
[ -f "$DIR/PG_VERSION" ] || som "$BIN/initdb -D $DIR -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null"
som "$BIN/pg_ctl -D $DIR -o '-p 5439 -c listen_addresses=127.0.0.1 -c unix_socket_directories=$DIR -c fsync=off -c max_connections=200' -l $DIR/logg -w start" >/dev/null && echo "Postgres kjører på 127.0.0.1:5439"

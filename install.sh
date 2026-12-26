#!/bin/sh
set -eu
umask 077
if [ ! -e .env ]; then
  command -v openssl >/dev/null
  sed -e "s/replace-with-random-hex/$(openssl rand -hex 32)/" \
      -e "s/another-random-hex/$(openssl rand -hex 32)/" .env.example >.env
  echo 'Generated private database passwords. Complete the provider settings in .env before starting Compose.'
  exit 0
fi
echo 'Existing .env retained.'

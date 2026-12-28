#!/usr/bin/env bash

if [ -z "${EVOAL_HOME:-}" ]; then
  echo "EVOAL_HOME is not set. Set evoal.home to the folder of the EvoAl installation." >&2
  exit 1
fi

if [ ! -r "$EVOAL_HOME/bin/paths.env" ]; then
  echo "$EVOAL_HOME/bin/paths.env cannot be read, so $EVOAL_HOME is no EvoAl installation." >&2
  exit 1
fi

source "$EVOAL_HOME/bin/paths.env"

if [ "$#" -lt 1 ]; then
    echo "Usage: $0 <additional arguments...>"
    exit 1
fi

EXECUTION_FOLDER=$1
shift

cd "$EXECUTION_FOLDER" || exit 1

declare -a LOCAL_JVM_ARGUMENTS=()

if [ ${EVOAL_VM+x} ]; then
  LOCAL_JVM_ARGUMENTS+=( "${EVOAL_VM[@]}" )
fi

# EVOAL_DEBUG_ADDRESS is *:1044 in a container, whose port 1044 alone the host cannot reach
if [ ${EVOAL_DEBUG+x} ]; then
  LOCAL_JVM_ARGUMENTS+=( "-agentlib:jdwp=transport=dt_socket,server=y,suspend=y,address=${EVOAL_DEBUG_ADDRESS:-1044}" )
fi

ADDITIONAL_ARGUMENTS=("$@")

# LOCAL_JVM_ARGUMENTS stays unquoted, as in EvoAl's launchers: EVOAL_VM may hold several JVM
# options in one string.
set -x
java ${LOCAL_JVM_ARGUMENTS[@]} \
     "${EVOAL_JVM_ARGUMENTS[@]}" \
     "${ADDITIONAL_ARGUMENTS[@]}"


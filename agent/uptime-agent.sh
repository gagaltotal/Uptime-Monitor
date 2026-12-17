#!/usr/bin/env bash
#
# Uptime Monitor — Agent Monitoring collector
# -------------------------------------------
# Lightweight, distribution-agnostic bash agent that gathers system metrics and
# ships them to the Uptime Monitor API. Works on any Linux distro because it
# reads plain kernel interfaces (/proc, /etc/os-release) instead of relying on
# distro-specific tooling.
#
# Usage:
#   ./uptime-agent.sh                 # loop forever, report every INTERVAL seconds
#   ./uptime-agent.sh --once          # collect + send a single report then exit
#   ./uptime-agent.sh --print         # collect + print the JSON payload, do NOT send
#   ./uptime-agent.sh --selftest      # gather metrics without sending, show a summary
#   sudo ./uptime-agent.sh --update   # install the newest script from the repo + restart
#   ./uptime-agent.sh --check-update  # only report whether a newer script exists
#   ./uptime-agent.sh --version       # print the script version
#   sudo ./uptime-agent.sh --uninstall [--yes]   # remove service, script, config, log & user
#
# Configuration (first match wins):
#   1. Environment variables: UPTIME_SERVER_URL, UPTIME_AGENT_TOKEN, UPTIME_INTERVAL
#   2. Config file:           /etc/uptime-agent/agent.conf  (or $UPTIME_AGENT_CONF)
#
# The API endpoints used:
#   POST {SERVER}/api/agents/report   -> metrics + osInfo  (header: x-agent-token)
#   POST {SERVER}/api/agents/logs     -> a log line         (header: x-agent-token)
#
set -u

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
readonly SCRIPT_NAME="uptime-agent"
readonly SCRIPT_VERSION="1.3.1"
readonly DEFAULT_CONF="/etc/uptime-agent/agent.conf"
readonly HTTP_TIMEOUT="${UPTIME_HTTP_TIMEOUT:-15}"
readonly LOG_MAX_BYTES=1900   # keep well under the API's 2000-char limit

# Where --update pulls the newest script from. Override with UPTIME_UPDATE_URL
# (e.g. an internal mirror). UPDATE_VERSION_URL is derived from UPDATE_URL by
# appending ".version" so the agent can compare versions without downloading
# the whole script.
readonly DEFAULT_UPDATE_URL="https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/main/agent/uptime-agent.sh"

# ---------------------------------------------------------------------------
# Load configuration
# ---------------------------------------------------------------------------
UPTIME_SERVER_URL="${UPTIME_SERVER_URL:-}"
UPTIME_AGENT_TOKEN="${UPTIME_AGENT_TOKEN:-}"
UPTIME_INTERVAL="${UPTIME_INTERVAL:-60}"
UPTIME_SEND_LOGS="${UPTIME_SEND_LOGS:-true}"

# Container / virtualization checks (each auto-detects its tooling; these
# toggles let an operator turn one off entirely, e.g. on a host where the
# probe is too slow or the CLI is not permitted).
UPTIME_CHECK_DOCKER="${UPTIME_CHECK_DOCKER:-true}"
UPTIME_CHECK_KUBERNETES="${UPTIME_CHECK_KUBERNETES:-true}"
UPTIME_CHECK_PROXMOX="${UPTIME_CHECK_PROXMOX:-true}"

# Self-update source. When set, `--update` downloads this URL over the
# replacement script. `--check-update` fetches UPDATE_URL + ".version" and
# compares it to SCRIPT_VERSION. Leave empty to disable remote updates.
UPTIME_UPDATE_URL="${UPTIME_UPDATE_URL:-$DEFAULT_UPDATE_URL}"

# Set to "true" to check for a newer script on every report cycle. When a newer
# version exists the agent installs it and restarts itself automatically.
UPTIME_AUTO_UPDATE="${UPTIME_AUTO_UPDATE:-false}"

CONF_FILE="${UPTIME_AGENT_CONF:-$DEFAULT_CONF}"
if [ -r "$CONF_FILE" ]; then
  # shellcheck disable=SC1090
  . "$CONF_FILE"
fi

# Allow the config file to pin an explicit disk total (e.g. a quota/overlay) while
# guaranteeing the variable always exists under `set -u`.
DISK_TOTAL_GB="${DISK_TOTAL_GB:-}"

# ---------------------------------------------------------------------------
# Logging helpers (to stderr so stdout stays clean for --print)
# ---------------------------------------------------------------------------
ts() { date -u '+%Y-%m-%dT%H:%M:%SZ'; }

log()   { printf '%s [%s] %s\n' "$(ts)" "INFO"  "$*" >&2; }
warn()  { printf '%s [%s] %s\n' "$(ts)" "WARN"  "$*" >&2; }
error() { printf '%s [%s] %s\n' "$(ts)" "ERROR" "$*" >&2; }

# ---------------------------------------------------------------------------
# Small utilities
# ---------------------------------------------------------------------------
# have <command> — portable "command exists" check
have() { command -v "${1:-}" >/dev/null 2>&1; }

# trim [string] — strip leading/trailing whitespace.
# Reads from stdin when called without arguments, so `... | trim` also works.
trim() {
  local s
  if [ "$#" -gt 0 ]; then
    s="$1"
  else
    s="$(cat)"
  fi
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

# json_escape [string] — escape a value for safe inclusion inside a JSON string
json_escape() {
  local s="${1:-}"
  s="${s//\\/\\\\}"     # backslash
  s="${s//\"/\\\"}"     # double quote
  s="${s//$'\n'/ }"     # newline -> space
  s="${s//$'\r'/ }"     # carriage return
  s="${s//$'\t'/ }"     # tab
  printf '%s' "$s"
}

# num_or_zero [value] — emit the value only if it is numeric, else 0
num_or_zero() {
  case "${1:-}" in
    ''|*[!0-9.]*) printf '0' ;;
    *) printf '%s' "$1" ;;
  esac
}

# bytes_to_mb <bytes>  (integer)
bytes_to_mb() { printf '%s' "$(( ${1:-0} / 1048576 ))"; }

# kb_to_gb <kilobytes> (one decimal place)
kb_to_gb() {
  awk -v kb="${1:-0}" 'BEGIN { printf "%.1f", kb / 1048576 }'
}

# ---------------------------------------------------------------------------
# Hardware discovery
# ---------------------------------------------------------------------------
collect_hardware() {
  CPU_MODEL="$(awk -F': ' '/^model name/ {print $2; exit}' /proc/cpuinfo 2>/dev/null | trim)"
  [ -z "$CPU_MODEL" ] && CPU_MODEL="$(awk -F': ' '/^Hardware/ {print $2; exit}' /proc/cpuinfo 2>/dev/null | trim)"
  [ -z "$CPU_MODEL" ] && CPU_MODEL="$(uname -m 2>/dev/null || echo unknown)"

  CPU_CORES="$(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN 2>/dev/null || awk '/^processor/ {count++} END {print count+0}' /proc/cpuinfo 2>/dev/null)"
  CPU_CORES="$(num_or_zero "$CPU_CORES")"

  local total_kb
  total_kb="$(awk '/^MemTotal:/{print $2; exit}' /proc/meminfo 2>/dev/null)"
  total_kb="$(num_or_zero "$total_kb")"
  HARDWARE_MEMORY_TOTAL_MB=$(( total_kb / 1024 ))

  if [ -z "${DISK_TOTAL_GB:-}" ] || [ "${DISK_TOTAL_GB:-0}" = "0" ]; then
    DISK_TOTAL_GB="$(kb_to_gb "$(df -Pk / 2>/dev/null | awk 'NR==2 {print $2}')")"
  fi
}

build_storage_json() {
  local first=1
  printf '['
  if have lsblk; then
    while IFS='|' read -r name size type; do
      [ -z "$name" ] && continue
      if [ "$first" -eq 0 ]; then printf ','; fi
      first=0
      printf '{"name":"%s","size":"%s","type":"%s"}' \
        "$(json_escape "$name")" \
        "$(json_escape "$size")" \
        "$(json_escape "$type")"
    done <<EOF
$(lsblk -d -n -o NAME,SIZE,TYPE 2>/dev/null | awk 'NF>=3 {print $1"|"$2"|"$3}')
EOF
  fi
  printf ']'
}

build_hardware_json() {
  printf '{"cpuModel":"%s","cpuCores":%s,"memoryTotalMb":%s,"diskTotalGb":%s,"storage":%s}' \
    "$(json_escape "$CPU_MODEL")" \
    "$(num_or_zero "$CPU_CORES")" \
    "$(num_or_zero "$HARDWARE_MEMORY_TOTAL_MB")" \
    "$(num_or_zero "$DISK_TOTAL_GB")" \
    "$(build_storage_json)"
}

# ---------------------------------------------------------------------------
# OS / identity discovery  (distro-agnostic)
# ---------------------------------------------------------------------------
detect_os() {
  OS_HOSTNAME="$(trim "$(hostname 2>/dev/null || cat /etc/hostname 2>/dev/null || echo unknown)")"
  OS_DISTRO=""
  OS_DISTRO_VERSION=""

  if [ -r /etc/os-release ]; then
    # shellcheck disable=SC1091
    . /etc/os-release 2>/dev/null || true
    OS_DISTRO="${NAME:-${ID:-}}"
    OS_DISTRO_VERSION="${VERSION_ID:-${VERSION:-}}"
  fi
  # Fallbacks for exotic / minimal systems
  if [ -z "$OS_DISTRO" ] && [ -r /etc/lsb-release ]; then
    OS_DISTRO="$(trim "$(awk -F= '/DISTRIB_ID/{print $2; exit}' /etc/lsb-release 2>/dev/null)")"
    OS_DISTRO_VERSION="$(trim "$(awk -F= '/DISTRIB_RELEASE/{print $2; exit}' /etc/lsb-release 2>/dev/null)")"
  fi
  if [ -z "$OS_DISTRO" ] && [ -r /etc/redhat-release ]; then
    OS_DISTRO="$(trim "$(cat /etc/redhat-release 2>/dev/null)")"
  fi
  [ -z "$OS_DISTRO" ] && OS_DISTRO="Linux"

  OS_KERNEL="$(trim "$(uname -r 2>/dev/null || echo unknown)")"
  OS_ARCH="$(trim "$(uname -m 2>/dev/null || echo unknown)")"

  # Primary IP: hostname -I when available, else parse `ip`, else ifconfig.
  OS_IP=""
  if have hostname; then
    OS_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
  fi
  if [ -z "$OS_IP" ] && have ip; then
    OS_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '/src/{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}')"
  fi
  if [ -z "$OS_IP" ] && have ifconfig; then
    OS_IP="$(ifconfig 2>/dev/null | awk '/inet /{print $2; exit}' | tr -d 'addr:')"
  fi
  [ -z "$OS_IP" ] && OS_IP="127.0.0.1"
}

# ---------------------------------------------------------------------------
# CPU — sample /proc/stat twice and compute busy percentage
# ---------------------------------------------------------------------------
read_cpu() {
  local idle total
  idle="$(awk '/^cpu /{idle=$5; total=0; for(i=2;i<=NF;i++) total+=$i; print idle, total; exit}' /proc/stat 2>/dev/null)"
  printf '%s\n' "$idle"
}

collect_cpu_percent() {
  if [ ! -r /proc/stat ]; then printf '0'; return; fi

  local s1 s2 idle1 total1 idle2 total2 d_idle d_total pct
  s1="$(read_cpu)"; idle1="${s1%% *}"; total1="${s1##* }"
  sleep 1
  s2="$(read_cpu)"; idle2="${s2%% *}"; total2="${s2##* }"

  idle1="$(num_or_zero "$idle1")"; total1="$(num_or_zero "$total1")"
  idle2="$(num_or_zero "$idle2")"; total2="$(num_or_zero "$total2")"

  d_idle=$(( idle2 - idle1 ))
  d_total=$(( total2 - total1 ))
  if [ "$d_total" -le 0 ]; then printf '0'; return; fi

  pct="$(awk -v i="$d_idle" -v t="$d_total" 'BEGIN { printf "%.1f", (1 - i / t) * 100 }')"
  printf '%s' "$pct"
}

# ---------------------------------------------------------------------------
# Memory — /proc/meminfo, with a fallback when MemAvailable is missing
# ---------------------------------------------------------------------------
collect_memory() {
  local total_kb avail_kb free_kb buffers_kb cached_kb used_kb pct
  if [ -r /proc/meminfo ]; then
    total_kb="$(awk '/^MemTotal:/{print $2; exit}' /proc/meminfo)"
    avail_kb="$(awk '/^MemAvailable:/{print $2; exit}' /proc/meminfo)"
    if [ -z "$avail_kb" ]; then
      # Older kernels: approximate available = free + buffers + cached
      free_kb="$(awk '/^MemFree:/{print $2; exit}' /proc/meminfo)"
      buffers_kb="$(awk '/^Buffers:/{print $2; exit}' /proc/meminfo)"
      cached_kb="$(awk '/^Cached:/{print $2; exit}' /proc/meminfo)"
      avail_kb=$(( $(num_or_zero "$free_kb") + $(num_or_zero "$buffers_kb") + $(num_or_zero "$cached_kb") ))
    fi
  elif have free; then
    total_kb="$(free -k 2>/dev/null | awk '/^Mem:/{print $2; exit}')"
    avail_kb="$(free -k 2>/dev/null | awk '/^Mem:/{print $7; exit}')"
  fi

  total_kb="$(num_or_zero "${total_kb:-0}")"
  avail_kb="$(num_or_zero "${avail_kb:-0}")"
  [ "$total_kb" -le 0 ] && { MEM_PERCENT="0"; MEM_USED_MB="0"; MEM_TOTAL_MB="0"; return; }

  used_kb=$(( total_kb - avail_kb ))
  [ "$used_kb" -lt 0 ] && used_kb=0

  MEM_TOTAL_MB="$(( total_kb / 1024 ))"
  MEM_USED_MB="$(( used_kb / 1024 ))"
  MEM_PERCENT="$(awk -v t="$total_kb" -v u="$used_kb" 'BEGIN { printf "%.1f", (u / t) * 100 }')"
}

# ---------------------------------------------------------------------------
# Disk — usage of the root filesystem (portable POSIX df output)
# ---------------------------------------------------------------------------
collect_disk() {
  local line total_kb used_kb
  # -P ensures POSIX single-line output; -k forces 1024-byte blocks.
  line="$(df -Pk / 2>/dev/null | awk 'NR==2{print $2" "$3}')"
  total_kb="${line%% *}"
  used_kb="${line##* }"

  total_kb="$(num_or_zero "$total_kb")"
  used_kb="$(num_or_zero "$used_kb")"
  [ "$total_kb" -le 0 ] && { DISK_PERCENT="0"; DISK_USED_GB="0"; DISK_TOTAL_GB="0"; return; }

  DISK_TOTAL_GB="$(kb_to_gb "$total_kb")"
  DISK_USED_GB="$(kb_to_gb "$used_kb")"
  DISK_PERCENT="$(awk -v t="$total_kb" -v u="$used_kb" 'BEGIN { printf "%.1f", (u / t) * 100 }')"
}

# ---------------------------------------------------------------------------
# Load average / uptime / processes
# ---------------------------------------------------------------------------
collect_load() {
  LOAD_1="0"; LOAD_5="0"; LOAD_15="0"
  if [ -r /proc/loadavg ]; then
    read -r LOAD_1 LOAD_5 LOAD_15 _ < /proc/loadavg || true
  elif have uptime; then
    local raw
    raw="$(uptime 2>/dev/null | sed 's/.*load average[s]*: *//')"
    LOAD_1="$(trim "$(printf '%s' "$raw" | cut -d, -f1)")"
    LOAD_5="$(trim "$(printf '%s' "$raw" | cut -d, -f2)")"
    LOAD_15="$(trim "$(printf '%s' "$raw" | cut -d, -f3)")"
  fi
  LOAD_1="$(num_or_zero "$LOAD_1")"
  LOAD_5="$(num_or_zero "$LOAD_5")"
  LOAD_15="$(num_or_zero "$LOAD_15")"
}

collect_uptime() {
  UPTIME_SECONDS="0"
  if [ -r /proc/uptime ]; then
    UPTIME_SECONDS="$(awk '{printf "%d", $1; exit}' /proc/uptime 2>/dev/null)"
  elif have uptime; then
    # Fall back to `uptime -s` (start time) when available
    if uptime -s >/dev/null 2>&1; then
      local start
      start="$(date -d "$(uptime -s)" +%s 2>/dev/null)"
      [ -n "$start" ] && UPTIME_SECONDS=$(( $(date +%s) - start ))
    fi
  fi
  UPTIME_SECONDS="$(num_or_zero "$UPTIME_SECONDS")"
}

collect_process_count() {
  PROCESS_COUNT="0"
  # Count numeric entries under /proc — works on every Linux distro.
  PROCESS_COUNT="$(ls -d /proc/[0-9]* 2>/dev/null | wc -l | tr -d ' ')"
  PROCESS_COUNT="$(num_or_zero "$PROCESS_COUNT")"
}

# ---------------------------------------------------------------------------
# Services — list services that are currently in a failed state.
# The init system is auto-detected so the same agent works on many distros:
#   systemd -> Debian/Ubuntu, RHEL/Fedora/CentOS/Rocky/Alma, Arch, openSUSE
#   openrc  -> Alpine, Gentoo, Devuan
#   none    -> runit, SysV, ... (no failed-state information available)
# ---------------------------------------------------------------------------
SERVICE_SOURCE="none"
SERVICES_FAILED=""          # newline separated: "name|state|description"
SERVICES_FAILED_COUNT="0"

detect_init() {
  if [ -d /run/systemd/system ] && have systemctl; then
    printf 'systemd'
  elif have rc-status; then
    printf 'openrc'
  else
    printf 'none'
  fi
}

# systemd prints: UNIT LOAD ACTIVE SUB DESCRIPTION (a leading bullet may appear)
collect_failed_systemd() {
  systemctl list-units --all --state=failed --no-legend --plain --no-pager 2>/dev/null |
    awk '{
      i = 1
      if ($1 == "●" || $1 == "*") i = 2
      if (NF - i < 3) next
      name = $i
      state = $(i + 3)
      desc = ""
      for (j = i + 4; j <= NF; j++) desc = desc (j > i + 4 ? " " : "") $j
      printf "%s|%s|%s\n", name, state, desc
    }'
}

# OpenRC prints lines such as: " sshd   [ crashed ]"
collect_failed_openrc() {
  rc-status --crashed 2>/dev/null |
    sed 's/\x1b\[[0-9;]*m//g' |
    awk '/\[ *crashed *\]/ { printf "%s|crashed|Service OpenRC crashed\n", $1 }'
}

# ---------------------------------------------------------------------------
# Containers & virtualization — Docker, Kubernetes, and Proxmox VE.
#
# Workloads frequently run inside containers, a Kubernetes cluster, or as
# Proxmox guests, where they can die silently without the init system ever
# noticing (a container exits, a pod crash-loops, a VM/CT stops). Each platform
# is probed only when its tooling is reachable; otherwise it is marked
# unavailable and skipped, so the same agent keeps working on hosts that don't
# use them. This is important both to spot a dead service and to have the
# names/state available for the incident view in the dashboard.
# ---------------------------------------------------------------------------
DOCKER_AVAILABLE="false"
DOCKER_TOTAL="0"
DOCKER_RUNNING="0"
DOCKER_FAILED=""            # newline separated: "name|state|description"
DOCKER_UNAVAILABLE_REASON=""  # alasan Docker tidak terbaca (untuk --selftest & log)

KUBE_AVAILABLE="false"
KUBE_TOTAL="0"
KUBE_RUNNING="0"
KUBE_FAILED=""              # newline separated: "namespace/name|state|description"

PVE_AVAILABLE="false"
PVE_KIND=""
PVE_TOTAL="0"
PVE_RUNNING="0"
PVE_FAILED=""               # newline separated: "name|state|description"
PVE_UNAVAILABLE_REASON=""   # kenapa guest tidak terbaca (untuk --selftest & payload)

# docker_cli — cetak prefiks perintah yang bisa berbicara dengan daemon Docker.
#
# Service berjalan sebagai user tanpa hak istimewa (uptime-agent), sehingga
# penyebab paling umum Docker terlihat "tidak tersedia" adalah user tersebut
# BUKAN anggota grup "docker" dan tidak bisa membaca /var/run/docker.sock.
# Bila itu terjadi, agent mencoba fallback non-interaktif `sudo -n docker`
# (hanya terpakai bila benar-benar berhasil) alih-alih diam-diam melaporkan
# platform sebagai tidak ada.
#
# Setel UPTIME_DOCKER_CMD untuk memaksa perintah tertentu (mis. socket rootless
# di lokasi lain: DOCKER_HOST=unix:///run/user/1000/docker.sock docker).
docker_cli() {
  if [ -n "${UPTIME_DOCKER_CMD:-}" ]; then
    printf '%s' "$UPTIME_DOCKER_CMD"
    return
  fi
  if docker info >/dev/null 2>&1; then
    printf 'docker'
  elif have sudo && sudo -n docker info >/dev/null 2>&1; then
    printf 'sudo -n docker'
  else
    printf ''
  fi
}

# docker_diag — alasan human-readable kenapa Docker tidak bisa dibaca (log).
docker_diag() {
  local user
  user="$(id -un 2>/dev/null)"
  if [ -S /var/run/docker.sock ]; then
    printf 'user agent "%s" tidak dapat mengakses /var/run/docker.sock (permission denied). Perbaiki dengan: sudo usermod -aG docker %s && sudo systemctl restart uptime-agent' \
      "${user:-?}" "${user:-uptime-agent}"
  else
    printf 'socket Docker (/var/run/docker.sock) tidak ditemukan — pastikan daemon Docker berjalan di host ini (atau setel UPTIME_DOCKER_CMD).'
  fi
}

# Docker — every container that is not running (or is running but unhealthy).
collect_docker() {
  DOCKER_AVAILABLE="false"; DOCKER_TOTAL="0"; DOCKER_RUNNING="0"; DOCKER_FAILED=""
  DOCKER_UNAVAILABLE_REASON=""
  [ "$UPTIME_CHECK_DOCKER" = "true" ] || return
  have docker || return

  # Butuh akses ke socket Docker. Bila user agent tidak punya izin, coba
  # `sudo -n`; bila keduanya gagal, catat alasannya agar mudah didiagnosis.
  local dcli; dcli="$(docker_cli)"
  if [ -z "$dcli" ]; then
    DOCKER_UNAVAILABLE_REASON="$(docker_diag)"
    warn "Docker tidak dapat dibaca — ${DOCKER_UNAVAILABLE_REASON}"
    return
  fi
  DOCKER_AVAILABLE="true"

  local rows name state status total=0 running=0
  # shellcheck disable=SC2086
  rows="$($dcli ps -a --format '{{.Names}}|{{.State}}|{{.Status}}' 2>/dev/null || true)"
  while IFS='|' read -r name state status; do
    [ -z "$name" ] && continue
    total=$(( total + 1 ))
    if [ "$state" = "running" ]; then
      case "$status" in
        *unhealthy*)
          DOCKER_FAILED="$(printf '%s\n%s|unhealthy|%s' "$DOCKER_FAILED" "$name" "$status")" ;;
        *)
          running=$(( running + 1 )) ;;
      esac
    else
      DOCKER_FAILED="$(printf '%s\n%s|%s|%s' "$DOCKER_FAILED" "$name" "$state" "$status")"
    fi
  done <<EOF
$rows
EOF
  DOCKER_TOTAL="$total"
  DOCKER_RUNNING="$running"
}

# Kubernetes — every Pod that is not Running/Completed (CrashLoopBackOff,
# Error, Pending, ImagePullBackOff, ...).
collect_kubernetes() {
  KUBE_AVAILABLE="false"; KUBE_TOTAL="0"; KUBE_RUNNING="0"; KUBE_FAILED=""
  [ "$UPTIME_CHECK_KUBERNETES" = "true" ] || return
  have kubectl || return
  local rows
  # Butuh akses cluster (kubeconfig). Bila gagal, tandai tidak tersedia.
  rows="$(kubectl get pods --all-namespaces --no-headers 2>/dev/null)" || return
  KUBE_AVAILABLE="true"

  local ns name ready status rest total=0 running=0
  while read -r ns name ready status rest; do
    [ -z "$name" ] && continue
    total=$(( total + 1 ))
    case "$status" in
      Running|Completed|Succeeded) running=$(( running + 1 )) ;;
      *)
        KUBE_FAILED="$(printf '%s\n%s/%s|%s|Ready %s' "$KUBE_FAILED" "$ns" "$name" "$status" "${ready:-0/0}")" ;;
    esac
  done <<EOF
$rows
EOF
  KUBE_TOTAL="$total"
  KUBE_RUNNING="$running"
}

# pve_guest_cmd <pct|qm> — cetak prefiks perintah yang bisa membaca daftar guest.
#
# Service berjalan sebagai user tanpa hak istimewa (uptime-agent), sehingga
# pct/qm sering gagal membaca /etc/pve (permission denied). Bila itu terjadi,
# pct/qm diam-diam tidak menghasilkan baris apa pun — akibatnya guest LXC/VM
# hilang dari dashboard (dan host tetap tampak "both" karena daemon PVE terbaca).
# Agent mencoba fallback non-interaktif `sudo -n` sebelum menyerah, sejalan
# dengan perlakuan Docker.
pve_guest_cmd() {
  local tool="$1"
  have "$tool" || { printf ''; return; }
  if "$tool" list >/dev/null 2>&1; then
    printf '%s' "$tool"
  elif have sudo && sudo -n "$tool" list >/dev/null 2>&1; then
    printf 'sudo -n %s' "$tool"
  else
    printf ''
  fi
}

# pve_guest_diag — alasan human-readable kenapa guest Proxmox tidak terbaca.
pve_guest_diag() {
  local user
  user="$(id -un 2>/dev/null)"
  printf '%s' "daftar guest Proxmox (pct/qm) tidak dapat dibaca oleh user \"${user:-uptime-agent}\" (permission denied pada /etc/pve). Perbaiki dengan: sudo usermod -aG www-data ${user:-uptime-agent} && sudo systemctl restart uptime-agent (atau jalankan agent sebagai root)."
}

# Proxmox VE — all LXC containers (pct), QEMU/KVM VMs (qm), and the core PVE
# daemons (pveproxy, pvedaemon, pvestatd, ...) that are not active.
collect_proxmox() {
  PVE_AVAILABLE="false"; PVE_KIND=""; PVE_TOTAL="0"; PVE_RUNNING="0"; PVE_FAILED=""
  PVE_UNAVAILABLE_REASON=""
  [ "$UPTIME_CHECK_PROXMOX" = "true" ] || return
  have pveversion || [ -d /etc/pve ] || return
  PVE_AVAILABLE="true"

  local kinds="" total=0 running=0 vmid status name rest pcli qcli

  pcli="$(pve_guest_cmd pct)"
  qcli="$(pve_guest_cmd qm)"

  if [ -n "$pcli" ]; then
    # `pct list` = VMID STATUS [LOCK] NAME — nama adalah kolom terakhir.
    while IFS='|' read -r vmid name status; do
      case "$vmid" in ''|*[!0-9]*) continue ;; esac
      total=$(( total + 1 ))
      if [ "$status" = "running" ]; then
        running=$(( running + 1 ))
      else
        PVE_FAILED="$(printf '%s\n%s (CT %s)|%s|Kontainer LXC %s' "$PVE_FAILED" "${name:-$vmid}" "$vmid" "$status" "$status")"
      fi
    done <<EOF
$($pcli list 2>/dev/null | awk 'NR>1 && $1 ~ /^[0-9]+$/ { printf "%s|%s|%s\n", $1, $NF, $2 }')
EOF
    kinds="${kinds}ct"
  fi

  if [ -n "$qcli" ]; then
    # `qm list` = VMID NAME STATUS MEM(MB) BOOTDISK(GB) PID
    while IFS='|' read -r vmid name status; do
      case "$vmid" in ''|*[!0-9]*) continue ;; esac
      total=$(( total + 1 ))
      if [ "$status" = "running" ]; then
        running=$(( running + 1 ))
      else
        PVE_FAILED="$(printf '%s\n%s (VM %s)|%s|Virtual machine %s' "$PVE_FAILED" "${name:-$vmid}" "$vmid" "$status" "$status")"
      fi
    done <<EOF
$($qcli list 2>/dev/null | awk 'NR>1 && $1 ~ /^[0-9]+$/ { printf "%s|%s|%s\n", $1, $2, $3 }')
EOF
    kinds="${kinds}vm"
  fi

  # Jika pct/qm ada tetapi tidak terbaca sementara daemon PVE terbaca, guest
  # dilewati tanpa jejak. Catat alasannya agar bisa didiagnosis.
  if [ -z "$pcli" ] && [ -z "$qcli" ] && { have pct || have qm; }; then
    PVE_UNAVAILABLE_REASON="$(pve_guest_diag)"
    warn "Proxmox — ${PVE_UNAVAILABLE_REASON}"
  fi

  if have systemctl; then
    local unit
    for unit in pveproxy pvedaemon pvestatd pve-cluster pve-firewall spiceproxy corosync; do
      systemctl cat "${unit}.service" >/dev/null 2>&1 || continue
      total=$(( total + 1 ))
      if systemctl is-active --quiet "${unit}.service" 2>/dev/null; then
        running=$(( running + 1 ))
      else
        PVE_FAILED="$(printf '%s\n%s|inactive|Service Proxmox tidak aktif' "$PVE_FAILED" "${unit}.service")"
      fi
    done
  fi

  case "$kinds" in
    ctvm|vmct) PVE_KIND="both" ;;
    ct)        PVE_KIND="lxc" ;;
    vm)        PVE_KIND="qemu" ;;
    *)         PVE_KIND="pve" ;;
  esac

  PVE_TOTAL="$total"
  PVE_RUNNING="$running"
}

collect_services() {
  SERVICE_SOURCE="$(detect_init)"
  case "$SERVICE_SOURCE" in
    systemd) SERVICES_FAILED="$(collect_failed_systemd | head -n 200)" ;;
    openrc)  SERVICES_FAILED="$(collect_failed_openrc | head -n 200)" ;;
    *)       SERVICES_FAILED="" ;;
  esac
  SERVICES_FAILED_COUNT="$(printf '%s\n' "$SERVICES_FAILED" | awk 'NF' | wc -l | tr -d ' ')"
  SERVICES_FAILED_COUNT="$(num_or_zero "$SERVICES_FAILED_COUNT")"

  collect_docker
  collect_kubernetes
  collect_proxmox
}

# failed_array_json <newline separated "name|state|description">
# Menghasilkan array JSON dari daftar yang dipisah karakter "|".
failed_array_json() {
  local name state desc first=1
  printf '['
  while IFS='|' read -r name state desc; do
    [ -z "$name" ] && continue
    if [ "$first" -eq 0 ]; then printf ','; fi
    first=0
    printf '{"name":"%s","state":"%s","description":"%s"}' \
      "$(json_escape "$name")" \
      "$(json_escape "$state")" \
      "$(json_escape "$(trim "${desc:-}")")"
  done <<EOF
$1
EOF
  printf ']'
}

# platform_json <available> <total> <running> <failed-lines> <extra-json>
platform_json() {
  printf '{"available":%s,"total":%s,"running":%s,"failed":%s%s}' \
    "$1" \
    "$(num_or_zero "$2")" \
    "$(num_or_zero "$3")" \
    "$(failed_array_json "$4")" \
    "$5"
}

# Builds the whole services object: init-system failures plus the container /
# virtualization platform snapshots (Docker, Kubernetes, Proxmox).
build_services_json() {
  printf '{"source":"%s","failed":%s,"docker":%s,"kubernetes":%s,"proxmox":%s}' \
    "$(json_escape "$SERVICE_SOURCE")" \
    "$(failed_array_json "$SERVICES_FAILED")" \
    "$(platform_json "$DOCKER_AVAILABLE" "$DOCKER_TOTAL" "$DOCKER_RUNNING" "$DOCKER_FAILED" "")" \
    "$(platform_json "$KUBE_AVAILABLE" "$KUBE_TOTAL" "$KUBE_RUNNING" "$KUBE_FAILED" "")" \
    "$(platform_json "$PVE_AVAILABLE" "$PVE_TOTAL" "$PVE_RUNNING" "$PVE_FAILED" ",\"kind\":\"$(json_escape "$PVE_KIND")\",\"reason\":\"$(json_escape "$PVE_UNAVAILABLE_REASON")\"")"
}

# ---------------------------------------------------------------------------
# Aggregate everything into the payload
# ---------------------------------------------------------------------------
collect_all() {
  detect_os
  collect_hardware
  CPU_PERCENT="$(collect_cpu_percent)"
  collect_memory
  collect_disk
  collect_load
  collect_uptime
  collect_process_count
  collect_services
}

build_os_json() {
  printf '{"hostname":"%s","distro":"%s","distroVersion":"%s","kernel":"%s","arch":"%s","ipAddress":"%s"}' \
    "$(json_escape "$OS_HOSTNAME")" \
    "$(json_escape "$OS_DISTRO")" \
    "$(json_escape "$OS_DISTRO_VERSION")" \
    "$(json_escape "$OS_KERNEL")" \
    "$(json_escape "$OS_ARCH")" \
    "$(json_escape "$OS_IP")"
}

build_report_json() {
  printf '{"metrics":{"cpuPercent":%s,"memoryPercent":%s,"memoryUsedMb":%s,"memoryTotalMb":%s,"diskPercent":%s,"diskUsedGb":%s,"diskTotalGb":%s,"loadAverage":[%s,%s,%s],"uptimeSeconds":%s,"processCount":%s},"hardware":%s,"osInfo":%s,"services":%s,"message":"%s"}' \
    "$(num_or_zero "$CPU_PERCENT")" \
    "$(num_or_zero "$MEM_PERCENT")" \
    "$(num_or_zero "$MEM_USED_MB")" \
    "$(num_or_zero "$MEM_TOTAL_MB")" \
    "$(num_or_zero "$DISK_PERCENT")" \
    "$(num_or_zero "$DISK_USED_GB")" \
    "$(num_or_zero "$DISK_TOTAL_GB")" \
    "$(num_or_zero "$LOAD_1")" \
    "$(num_or_zero "$LOAD_5")" \
    "$(num_or_zero "$LOAD_15")" \
    "$(num_or_zero "$UPTIME_SECONDS")" \
    "$(num_or_zero "$PROCESS_COUNT")" \
    "$(build_hardware_json)" \
    "$(build_os_json)" \
    "$(build_services_json)" \
    "$(json_escape "${UPTIME_MESSAGE:-}")"
}

# ---------------------------------------------------------------------------
# HTTP transport
# ---------------------------------------------------------------------------
api_base() {
  local url="${UPTIME_SERVER_URL%/}"
  # If the URL already ends with /api, don't duplicate it.
  case "$url" in
    */api) printf '%s' "$url" ;;
    *)     printf '%s/api' "$url" ;;
  esac
}

send_report() {
  local payload="$1"
  if ! have curl; then error "curl tidak ditemukan — tidak dapat mengirim data."; return 1; fi
  if [ -z "$UPTIME_SERVER_URL" ] || [ -z "$UPTIME_AGENT_TOKEN" ]; then
    error "UPTIME_SERVER_URL / UPTIME_AGENT_TOKEN belum diisi."; return 1
  fi

  local resp code
  resp="$(curl -sS -m "$HTTP_TIMEOUT" -w '\n%{http_code}' \
    -X POST "$(api_base)/agents/report" \
    -H "Content-Type: application/json" \
    -H "x-agent-token: ${UPTIME_AGENT_TOKEN}" \
    --data-binary "$payload" 2>&1)" || { error "Gagal menghubungi server: $resp"; return 1; }

  code="$(printf '%s' "$resp" | tail -n1)"
  case "$code" in
    2*) log "Report terkirim (HTTP $code)." ; return 0 ;;
    401|403) error "Token agent ditolak (HTTP $code). Periksa UPTIME_AGENT_TOKEN." ; return 1 ;;
    *) error "Server membalas HTTP $code: $(printf '%s' "$resp" | sed '$d' | tr -d '\n')" ; return 1 ;;
  esac
}

send_log() {
  local level="$1" source="$2" message="$3"
  have curl || return 1
  [ -z "$UPTIME_SERVER_URL" ] || [ -z "$UPTIME_AGENT_TOKEN" ] && return 1

  message="$(printf '%s' "$message" | cut -c1-"$LOG_MAX_BYTES")"
  local payload
  payload="$(printf '{"level":"%s","source":"%s","message":"%s","loggedAt":"%s"}' \
    "$(json_escape "$level")" \
    "$(json_escape "$source")" \
    "$(json_escape "$message")" \
    "$(ts)")"

  curl -sS -m "$HTTP_TIMEOUT" -o /dev/null \
    -X POST "$(api_base)/agents/logs" \
    -H "Content-Type: application/json" \
    -H "x-agent-token: ${UPTIME_AGENT_TOKEN}" \
    --data-binary "$payload" >/dev/null 2>&1
}

# ---------------------------------------------------------------------------
# Modes
# ---------------------------------------------------------------------------
run_once() {
  collect_all
  local payload; payload="$(build_report_json)"
  if send_report "$payload"; then
    if [ "$UPTIME_SEND_LOGS" = "true" ]; then
      send_log "info" "agent" "Laporan metrik terkirim: CPU ${CPU_PERCENT}% | RAM ${MEM_PERCENT}% | Disk ${DISK_PERCENT}% | ${OS_HOSTNAME}"
      # Catat ke log juga ketika ada yang mati, agar bisa ditelusuri langsung
      # dari halaman Log Agent tanpa menunggu insiden.
      report_failure_logs
    fi
    return 0
  fi
  return 1
}

# Susun ringkasan kegagalan (service/container/pod/guest) dan kirim sebagai
# satu baris log agar mudah dilihat di dashboard. Menggunakan variabel global
# FAILURE_PARTS sebagai akumulator.
FAILURE_PARTS=""

# append_failures <label> <newline separated "name|state|desc">
append_failures() {
  local label="$1" list="$2" names
  [ -z "$list" ] && return
  names="$(printf '%s\n' "$list" | awk -F'|' 'NF { printf "%s%s", (n++ ? ", " : ""), $1 }')"
  [ -z "$names" ] && return
  FAILURE_PARTS="${FAILURE_PARTS}${FAILURE_PARTS:+; }${label}: ${names}"
}

report_failure_logs() {
  FAILURE_PARTS=""
  append_failures "Service" "$SERVICES_FAILED"
  append_failures "Docker" "$DOCKER_FAILED"
  append_failures "Kubernetes" "$KUBE_FAILED"
  append_failures "Proxmox" "$PVE_FAILED"
  [ -z "$FAILURE_PARTS" ] && return
  send_log "warn" "services" "Terdeteksi komponen bermasalah — ${FAILURE_PARTS}"
}

run_print() {
  collect_all
  build_report_json
  printf '\n'
}

run_selftest() {
  collect_all
  cat >&2 <<EOF
${SCRIPT_NAME} self-test
  hostname ....... ${OS_HOSTNAME}
  distro ......... ${OS_DISTRO} ${OS_DISTRO_VERSION}
  kernel/arch .... ${OS_KERNEL} / ${OS_ARCH}
  ip address ..... ${OS_IP}
  cpu ............ ${CPU_PERCENT}%
  memory ......... ${MEM_PERCENT}%  (${MEM_USED_MB}/${MEM_TOTAL_MB} MB)
  disk ........... ${DISK_PERCENT}%  (${DISK_USED_GB}/${DISK_TOTAL_GB} GB)
  load (1/5/15) .. ${LOAD_1} ${LOAD_5} ${LOAD_15}
  uptime ......... ${UPTIME_SECONDS}s
  services ....... ${SERVICE_SOURCE} (${SERVICES_FAILED_COUNT} gagal)
  docker ......... ${DOCKER_AVAILABLE} (${DOCKER_RUNNING}/${DOCKER_TOTAL} berjalan)${DOCKER_UNAVAILABLE_REASON:+ — ${DOCKER_UNAVAILABLE_REASON}}
  kubernetes ..... ${KUBE_AVAILABLE} (${KUBE_RUNNING}/${KUBE_TOTAL} pod berjalan)
  proxmox ........ ${PVE_AVAILABLE} (${PVE_RUNNING}/${PVE_TOTAL} guest aktif${PVE_KIND:+, jenis ${PVE_KIND}})${PVE_UNAVAILABLE_REASON:+ — ${PVE_UNAVAILABLE_REASON}}
  server url ..... ${UPTIME_SERVER_URL:-<unset>}
  token .......... ${UPTIME_AGENT_TOKEN:+set}${UPTIME_AGENT_TOKEN:-<unset>}
  interval ....... ${UPTIME_INTERVAL}s
EOF
  if [ "$SERVICES_FAILED_COUNT" -gt 0 ]; then
    printf 'Service yang gagal:\n' >&2
    printf '%s\n' "$SERVICES_FAILED" | awk -F'|' 'NF { printf "  - %s (%s)\n", $1, $2 }' >&2
  fi
  if [ "$DOCKER_AVAILABLE" = "true" ] && [ -n "$DOCKER_FAILED" ]; then
    printf 'Kontainer Docker bermasalah:\n' >&2
    printf '%s\n' "$DOCKER_FAILED" | awk -F'|' 'NF { printf "  - %s (%s)\n", $1, $2 }' >&2
  fi
  if [ "$KUBE_AVAILABLE" = "true" ] && [ -n "$KUBE_FAILED" ]; then
    printf 'Pod Kubernetes bermasalah:\n' >&2
    printf '%s\n' "$KUBE_FAILED" | awk -F'|' 'NF { printf "  - %s (%s)\n", $1, $2 }' >&2
  fi
  if [ "$PVE_AVAILABLE" = "true" ] && [ -n "$PVE_FAILED" ]; then
    printf 'Guest Proxmox bermasalah:\n' >&2
    printf '%s\n' "$PVE_FAILED" | awk -F'|' 'NF { printf "  - %s (%s)\n", $1, $2 }' >&2
  fi
}

# ---------------------------------------------------------------------------
# Uninstall: stop and remove the service, script, config, log, and user.
# ---------------------------------------------------------------------------
readonly INSTALL_BIN="/usr/local/bin/uptime-agent.sh"
readonly SERVICE_UNIT="/etc/systemd/system/uptime-agent.service"
readonly OPENRC_INIT="/etc/init.d/uptime-agent"
readonly CONF_DIR="/etc/uptime-agent"
readonly LOG_FILE="/var/log/uptime-agent.log"
readonly AGENT_USER="uptime-agent"

uninstall_agent() {
  local assume_yes=0
  [ "${1:-}" = "--yes" ] && assume_yes=1

  if [ "$(id -u)" -ne 0 ]; then
    error "Uninstall harus dijalankan sebagai root (gunakan sudo)."
    return 1
  fi

  if [ "$assume_yes" -ne 1 ]; then
    local ans=""
    printf 'Hapus service, skrip, konfigurasi, log, dan user "%s"? [y/N] ' "$AGENT_USER" >&2
    read -r ans </dev/tty 2>/dev/null || ans=""
    case "$ans" in
      y|Y|yes|YES) ;;
      *) log "Uninstall dibatalkan."; return 0 ;;
    esac
  fi

  log "Memulai uninstall ${SCRIPT_NAME}..."

  # 1. systemd service
  if have systemctl; then
    systemctl stop uptime-agent 2>/dev/null || true
    systemctl disable uptime-agent 2>/dev/null || true
    systemctl reset-failed uptime-agent 2>/dev/null || true
  fi
  if [ -f "$SERVICE_UNIT" ]; then
    rm -f "$SERVICE_UNIT"
    log "Unit systemd dihapus."
  fi
  if have systemctl; then
    systemctl daemon-reload 2>/dev/null || true
  fi

  # 2. OpenRC service (if present)
  if [ -f "$OPENRC_INIT" ]; then
    if have rc-service; then rc-service uptime-agent stop >/dev/null 2>&1 || true; fi
    if have rc-update; then rc-update del uptime-agent >/dev/null 2>&1 || true; fi
    rm -f "$OPENRC_INIT"
    log "Init script OpenRC dihapus."
  fi

  # 3. Stop any leftover background process (e.g. started via nohup)
  if have pgrep; then
    local pid
    for pid in $(pgrep -f "$INSTALL_BIN" 2>/dev/null); do
      [ "$pid" = "$$" ] && continue
      kill "$pid" 2>/dev/null || true
    done
  fi

  # 4. Script, config, and log
  rm -f "$INSTALL_BIN"
  rm -rf "$CONF_DIR"
  rm -f "$LOG_FILE"
  log "Skrip, konfigurasi, dan log dihapus."

  # 5. System user and group
  if id "$AGENT_USER" >/dev/null 2>&1; then
    userdel "$AGENT_USER" 2>/dev/null || warn "Gagal menghapus user ${AGENT_USER}."
  fi
  if getent group "$AGENT_USER" >/dev/null 2>&1; then
    groupdel "$AGENT_USER" 2>/dev/null || true
  fi

  log "Uninstall ${SCRIPT_NAME} selesai. Semua komponen telah dibersihkan."
}

# ---------------------------------------------------------------------------
# Self-update: ambil script terbaru dari repository lalu pasang di tempat asal.
# Dipakai oleh `--update` (manual) dan `--check-update` (hanya memeriksa).
# ---------------------------------------------------------------------------
# self_path — resolusi absolut lokasi script yang sedang berjalan.
self_path() {
  local p="$0" resolved=""
  if have readlink; then
    resolved="$(readlink -f "$0" 2>/dev/null)"
  fi
  [ -z "$resolved" ] && resolved="$0"
  case "$resolved" in
    /*) ;;
    ./*) resolved="$PWD/${resolved#./}" ;;
    "")  resolved="$INSTALL_BIN" ;;
    *)   resolved="$PWD/$resolved" ;;
  esac
  printf '%s' "$resolved"
}

# update_target — berkas yang akan diganti oleh --update. Default: script yang
# sedang berjalan (agar update dari folder repo pun tetap di tempat yang sama).
# Bisa dipaksa lewat UPTIME_UPDATE_TARGET.
update_target() {
  if [ -n "${UPTIME_UPDATE_TARGET:-}" ]; then
    printf '%s' "$UPTIME_UPDATE_TARGET"
    return
  fi
  local p; p="$(self_path)"
  case "$p" in
    ""|/dev/fd/*|/proc/*|bash|sh) printf '%s' "$INSTALL_BIN" ;;
    *) printf '%s' "$p" ;;
  esac
}

# fetch_url <url> <dest> — unduh URL ke berkas, memakai curl atau wget.
fetch_url() {
  local url="${1:-}" dest="${2:-}"
  [ -z "$url" ] && return 1
  [ -z "$dest" ] && return 1
  if have curl; then
    curl -fsSL -m "$HTTP_TIMEOUT" -o "$dest" "$url" 2>/dev/null && return 0
  fi
  if have wget; then
    wget -q -T "$HTTP_TIMEOUT" -O "$dest" "$url" 2>/dev/null && return 0
  fi
  return 1
}

# file_hash <path> — hash isi berkas (sha256 → sha1 → cksum → ukuran).
file_hash() {
  local f="${1:-}"
  [ -r "$f" ] || return 1
  if have sha256sum; then
    sha256sum "$f" 2>/dev/null | awk '{print $1}'; return
  fi
  if have sha1sum; then
    sha1sum "$f" 2>/dev/null | awk '{print $1}'; return
  fi
  if have cksum; then
    cksum "$f" 2>/dev/null | awk '{print $1"-"$2}'; return
  fi
  wc -c < "$f" 2>/dev/null | trim
}

# script_version_of <file> — baca SCRIPT_VERSION dari sebuah salinan script.
script_version_of() {
  local f="${1:-}"
  [ -r "$f" ] || return 1
  awk -F'"' '/^readonly SCRIPT_VERSION=/ {print $2; exit}' "$f" 2>/dev/null
}

# version_gt <a> <b> — benar (0) bila versi a lebih baru dari b.
version_gt() {
  local a="${1:-0}" b="${2:-0}"
  [ -z "$a" ] && a=0
  [ -z "$b" ] && b=0
  [ "$a" = "$b" ] && return 1
  awk -v a="$a" -v b="$b" 'BEGIN {
    n = split(a, A, "."); m = split(b, B, ".");
    k = (n > m ? n : m);
    for (i = 1; i <= k; i++) {
      ai = A[i] + 0; bi = B[i] + 0;
      if (ai > bi) exit 0;
      if (ai < bi) exit 1;
    }
    exit 1;
  }'
}

# install_script_file <src> <target> — pasang script baru secara atomik,
# menjaga permission dan menyimpan cadangan .bak untuk rollback.
install_script_file() {
  local src="${1:-}" target="${2:-}"
  [ -r "$src" ] || { error "Berkas sumber tidak ditemukan: ${src}"; return 1; }

  local dir; dir="$(dirname "$target")"
  if [ ! -d "$dir" ]; then
    error "Direktori tujuan tidak ada: ${dir}"
    return 1
  fi
  if [ ! -w "$dir" ] && { [ ! -e "$target" ] || [ ! -w "$target" ]; }; then
    error "Tidak punya izin menulis ke ${target}. Jalankan dengan sudo."
    return 1
  fi

  local mode="755"
  if [ -f "$target" ] && have stat; then
    local m; m="$(stat -c '%a' "$target" 2>/dev/null)"
    [ -n "$m" ] && mode="$m"
  fi

  if [ -f "$target" ]; then
    cp -f "$target" "${target}.bak" 2>/dev/null || warn "Tidak bisa membuat cadangan ${target}.bak."
  fi

  if ! cp -f "$src" "${target}.new" 2>/dev/null; then
    error "Gagal menulis berkas baru (${target}.new)."
    return 1
  fi
  chmod "$mode" "${target}.new" 2>/dev/null || true

  if mv -f "${target}.new" "$target" 2>/dev/null; then
    return 0
  fi
  rm -f "${target}.new" 2>/dev/null || true
  error "Gagal memasang script ke ${target}."
  return 1
}

# restart_agent_service — restart service bila terpasang. Mengembalikan 0 bila
# sebuah service benar-benar direstart.
restart_agent_service() {
  if [ -f "$SERVICE_UNIT" ] && have systemctl; then
    log "Merestart service systemd uptime-agent ..."
    if systemctl restart uptime-agent 2>/dev/null; then
      log "Service systemd direstart."
      return 0
    fi
    warn "Gagal merestart service systemd."
    return 1
  fi
  if [ -f "$OPENRC_INIT" ] && have rc-service; then
    log "Merestart service OpenRC uptime-agent ..."
    if rc-service uptime-agent restart 2>/dev/null; then
      log "Service OpenRC direstart."
      return 0
    fi
    warn "Gagal merestart service OpenRC."
    return 1
  fi
  return 1
}

# update_agent [--yes] — unduh, validasi, dan pasang script terbaru.
# Return: 0 = sudah terbaru, 10 = update berhasil dipasang, 1 = gagal.
update_agent() {
  local assume_yes=0
  [ "${1:-}" = "--yes" ] && assume_yes=1

  if [ -z "${UPTIME_UPDATE_URL:-}" ]; then
    error "UPTIME_UPDATE_URL belum diatur — tidak ada sumber update."
    return 1
  fi

  local target; target="$(update_target)"
  log "Memeriksa update ${SCRIPT_NAME} (versi terpasang ${SCRIPT_VERSION}) dari ${UPTIME_UPDATE_URL} ..."

  local tmp; tmp="$(mktemp "${TMPDIR:-/tmp}/${SCRIPT_NAME}.XXXXXX" 2>/dev/null)"
  if [ -z "$tmp" ]; then
    error "Tidak bisa membuat berkas sementara."
    return 1
  fi

  if ! fetch_url "$UPTIME_UPDATE_URL" "$tmp"; then
    error "Gagal mengunduh script terbaru dari ${UPTIME_UPDATE_URL}."
    rm -f "$tmp"
    return 1
  fi

  # Pastikan berkas yang diunduh benar-benar script agent ini.
  if ! grep -q 'SCRIPT_NAME="uptime-agent"' "$tmp" 2>/dev/null; then
    error "Berkas yang diunduh bukan script ${SCRIPT_NAME} yang sah — update dibatalkan."
    rm -f "$tmp"
    return 1
  fi
  if ! bash -n "$tmp" 2>/dev/null; then
    error "Script terbaru gagal validasi sintaks — update dibatalkan."
    rm -f "$tmp"
    return 1
  fi

  local newver; newver="$(script_version_of "$tmp")"

  # Bandingkan isi untuk memastikan tidak ada perubahan.
  local cur_hash new_hash
  cur_hash="$(file_hash "$target")"
  new_hash="$(file_hash "$tmp")"
  if [ -n "$cur_hash" ] && [ "$cur_hash" = "$new_hash" ]; then
    log "Agent sudah menggunakan versi terbaru (${newver:-$SCRIPT_VERSION}) — tidak ada perubahan."
    rm -f "$tmp"
    return 0
  fi

  if [ "$assume_yes" -ne 1 ] && [ -t 0 ]; then
    local ans=""
    printf 'Pasang %s %s → %s ke %s? [y/N] ' \
      "$SCRIPT_NAME" "$SCRIPT_VERSION" "${newver:-terbaru}" "$target" >&2
    read -r ans </dev/tty 2>/dev/null || ans=""
    case "$ans" in
      y|Y|yes|YES) ;;
      *) log "Update dibatalkan."; rm -f "$tmp"; return 0 ;;
    esac
  fi

  if ! install_script_file "$tmp" "$target"; then
    rm -f "$tmp"
    return 1
  fi
  rm -f "$tmp"

  log "Agent diperbarui: ${SCRIPT_VERSION} → ${newver:-unknown} (${target})."
  if [ "$UPTIME_SEND_LOGS" = "true" ]; then
    send_log "info" "agent" "Agent diperbarui dari ${SCRIPT_VERSION} ke ${newver:-unknown} pada ${OS_HOSTNAME:-host}."
  fi

  if restart_agent_service; then
    return 10
  fi
  warn "Update terpasang. Restart agent (mis. systemctl restart uptime-agent) agar script terbaru dipakai."
  return 10
}

# check_update — periksa ketersediaan versi baru tanpa memasangnya.
# Return: 0 = sudah terbaru, 10 = update tersedia, 1 = gagal memeriksa.
check_update() {
  if [ -z "${UPTIME_UPDATE_URL:-}" ]; then
    error "UPTIME_UPDATE_URL belum diatur — tidak ada sumber update."
    return 1
  fi
  log "Versi terpasang: ${SCRIPT_VERSION}"

  # 1) Cara ringan: unduh berkas .version di samping script (bisa ditimpa
  #    lewat UPTIME_UPDATE_VERSION_URL).
  local ver_url="${UPTIME_UPDATE_VERSION_URL:-${UPTIME_UPDATE_URL}.version}"
  local tmpver; tmpver="$(mktemp "${TMPDIR:-/tmp}/${SCRIPT_NAME}.ver.XXXXXX" 2>/dev/null)"
  if [ -n "$tmpver" ] && fetch_url "$ver_url" "$tmpver"; then
    local rver; rver="$(trim < "$tmpver")"
    if [ -n "$rver" ]; then
      rver="$(printf '%s' "$rver" | cut -d' ' -f1 | cut -d'v' -f2)"
      log "Versi terbaru  : ${rver}"
      rm -f "$tmpver"
      if version_gt "$rver" "$SCRIPT_VERSION"; then
        log "Update tersedia. Jalankan: sudo $(basename "$0") --update"
        return 10
      fi
      log "Agent sudah versi terbaru."
      return 0
    fi
  fi
  rm -f "$tmpver"

  # 2) Fallback: unduh script dan bandingkan hash dengan berkas lokal.
  local tmp; tmp="$(mktemp "${TMPDIR:-/tmp}/${SCRIPT_NAME}.XXXXXX" 2>/dev/null)"
  if [ -z "$tmp" ] || ! fetch_url "$UPTIME_UPDATE_URL" "$tmp"; then
    rm -f "$tmp"
    error "Tidak bisa memeriksa versi terbaru."
    return 1
  fi
  local target; target="$(update_target)"
  local cur_hash new_hash newver
  cur_hash="$(file_hash "$target")"
  new_hash="$(file_hash "$tmp")"
  newver="$(script_version_of "$tmp")"
  rm -f "$tmp"

  if [ -n "$cur_hash" ] && [ "$cur_hash" = "$new_hash" ]; then
    log "Agent sudah versi terbaru (${SCRIPT_VERSION}) — tidak ada perubahan di repository."
    return 0
  fi
  local rev_suffix=""
  [ -n "$newver" ] && rev_suffix=", terbaru ${newver}"
  log "Perubahan terdeteksi di repository (lokal ${SCRIPT_VERSION}${rev_suffix})."
  log "Jalankan: sudo $(basename "$0") --update"
  return 10
}

# auto_update_check — dipakai di dalam loop bila UPTIME_AUTO_UPDATE=true.
# Pemasangan berhasil → keluar agar service (Restart=always) memuat script baru.
auto_update_check() {
  [ -z "${UPTIME_UPDATE_URL:-}" ] && return 0

  local target; target="$(update_target)"
  local dir; dir="$(dirname "$target")"
  if [ ! -w "$dir" ] && { [ ! -e "$target" ] || [ ! -w "$target" ]; }; then
    warn "Auto-update aktif tetapi tidak punya izin menulis ke ${target} — auto-update dimatikan."
    UPTIME_AUTO_UPDATE="false"
    return 0
  fi

  local rc=0
  update_agent --yes >/dev/null 2>&1 || rc=$?
  if [ "$rc" = "10" ]; then
    log "Auto-update berhasil dipasang — keluar agar service memuat script terbaru."
    exit 0
  fi
  return 0
}

run_loop() {
  log "Agent dimulai — interval ${UPTIME_INTERVAL}s, server ${UPTIME_SERVER_URL:-<unset>}."
  if [ "$UPTIME_SEND_LOGS" = "true" ]; then
    send_log "info" "agent" "Agent dimulai pada ${OS_HOSTNAME:-unknown} (${OS_DISTRO:-Linux}) — interval ${UPTIME_INTERVAL}s"
  fi

  local failures=0
  while true; do
    # Auto-update: cek versi terbaru di repository. Jika ada, pasang lalu
    # restart service agar laporan berikutnya memakai script terbaru.
    if [ "$UPTIME_AUTO_UPDATE" = "true" ]; then
      auto_update_check || true
    fi

    if run_once; then
      failures=0
    else
      failures=$(( failures + 1 ))
      # Escalate long-running connectivity problems to the log stream so the
      # dashboard surfaces them (the API/engine already raise disconnect + threshold
      # incidents on the server side).
      if [ "$UPTIME_SEND_LOGS" = "true" ] && [ "$failures" -ge 3 ]; then
        send_log "error" "agent" "Agent gagal mengirim report sebanyak ${failures}x berturut-turut."
      fi
    fi
    sleep "$UPTIME_INTERVAL"
  done
}

usage() {
  cat >&2 <<EOF
${SCRIPT_NAME} ${SCRIPT_VERSION} — Uptime Monitor agent collector

Usage: $(basename "$0") [--once|--print|--selftest|--update [--yes]|--check-update|--version|--uninstall [--yes]|--help]

  --once          collect and send a single report, then exit
  --print         collect and print the JSON payload without sending
  --selftest      gather metrics and print a human-readable summary
  --update        download the newest script from the repository, install it
                  in place and restart the service (run as root when the
                  script lives in /usr/local/bin; add --yes to skip the prompt)
  --check-update  only report whether a newer script is available
  --version       print the installed script version
  --uninstall     stop and remove the service, script, config, log, and the
                  uptime-agent user (run as root; add --yes to skip the prompt)
  --help          show this help

Environment / config ($CONF_FILE):
  UPTIME_SERVER_URL   e.g. https://uptime.example.com
  UPTIME_AGENT_TOKEN  the agt_... token shown when creating the agent
  UPTIME_INTERVAL     seconds between reports (default 60)
  UPTIME_SEND_LOGS    "true" to also push connection-failure logs
  UPTIME_CHECK_DOCKER      "true" to inspect Docker containers (default true).
                           Needs read access to /var/run/docker.sock: add the
                           agent user to the "docker" group (usermod -aG docker
                           uptime-agent), or allow passwordless `sudo -n docker`
                           (the agent falls back to it automatically).
                           UPTIME_DOCKER_CMD overrides the docker command.
  UPTIME_CHECK_KUBERNETES  "true" to inspect Kubernetes pods (default true)
  UPTIME_CHECK_PROXMOX     "true" to inspect Proxmox VE guests (default true)
  UPTIME_UPDATE_URL        source script for --update (default: repository raw URL)
  UPTIME_UPDATE_TARGET     file to replace on update (default: current script path)
  UPTIME_AUTO_UPDATE       "true" to auto-install updates on every loop cycle
EOF
}

main() {
  local rc=0
  case "${1:---loop}" in
    --once)         run_once ;;
    --print)        run_print ;;
    --selftest)     run_selftest ;;
    --update)       update_agent "${2:-}"; rc=$?; [ "$rc" = "10" ] && rc=0; exit "$rc" ;;
    --check-update) check_update; rc=$?; [ "$rc" = "10" ] && rc=0; exit "$rc" ;;
    --version|-v)   printf '%s %s\n' "$SCRIPT_NAME" "$SCRIPT_VERSION" ;;
    --uninstall)    uninstall_agent "${2:-}" ;;
    --loop|"")      run_loop ;;
    --help|-h)      usage ;;
    *) error "Opsi tidak dikenal: $1"; usage; exit 2 ;;
  esac
}

main "$@"